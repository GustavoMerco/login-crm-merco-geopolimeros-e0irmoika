// T2.22 - RASTREIO DE PENDENCIAS DA SOLUCAO (SPEC-2-008, CA-2-15).
//
// As pendencias NAO sao cadastradas a mao: sao DERIVADAS do estado real a cada
// leitura (run + versoes + parametros + gate). Esta colecao guarda apenas o que
// o estado nao pode dizer sozinho:
//
//   - desde QUANDO a pendencia esta aberta (`opened_at`);
//   - QUEM e o responsavel (`owner`);
//   - quando ela deixou de existir (`closed_at`).
//
// Por que guardar: a tela precisa mostrar "campo X, responsavel Y, aberto em
// Z" (SPEC-2-008, fluxo 3). Sem rastreio, toda leitura diria "aberto agora" e
// o RNF-05 ("pendencia, estado e responsavel sem planilha") nao seria atendido.
//
// Por que derivar em vez de cadastrar: pendencia cadastrada a mao vira fantasma
// - fica aberta para sempre e trava a confirmacao (T2.7/T2.9) sem motivo real.
// Derivando, ela fecha sozinha quando a causa desaparece.
//
// Chave natural: run_id + kind + field. Uma pendencia por (solucao, tipo, campo).
//
// Aditiva: nenhuma colecao existente e alterada. CRUD direto negado; tudo passa
// pela rota /backend/v1/dimensioning-pendencies.
migrate(
  (app) => {
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id
    const runsId = app.findCollectionByNameOrId('dimensioning_runs').id

    const pend = new Collection({
      name: 'dimensioning_pendencies',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    })

    pend.fields.add(
      new RelationField({
        name: 'run_id',
        collectionId: runsId,
        maxSelect: 1,
        cascadeDelete: false,
        required: true,
      }),
    )

    // Tipo da pendencia. Lista fechada: e o que o painel agrupa e o que o guard
    // percorre. Um tipo novo exige migration, nao texto livre.
    pend.fields.add(
      new SelectField({
        name: 'kind',
        values: [
          'parametro_ausente',
          'valor_fora_da_faixa',
          'unidade_divergente',
          'composicao_inativa',
          'composicao_vencida',
          'sem_homologacao',
          'gate_fechado',
          'reconfirmacao_aberta',
        ],
        maxSelect: 1,
        required: true,
      }),
    )

    // Campo afetado: o nome da entrada do parametro, o codigo do recurso, o
    // codigo da composicao. Vazio quando a pendencia e da solucao inteira
    // (ex.: gate fechado).
    pend.fields.add(new TextField({ name: 'field', max: 200 }))

    // Item da solucao a que a pendencia se refere (indice estavel dentro de
    // solution_items). -1 = solucao inteira.
    pend.fields.add(new NumberField({ name: 'item_index' }))

    // Explicacao legivel: o painel mostra isso, nao um codigo.
    pend.fields.add(new TextField({ name: 'message', required: true, max: 500 }))

    // Responsavel por resolver. Nao e o usuario logado: e quem tem o dado.
    pend.fields.add(
      new SelectField({
        name: 'owner',
        values: ['Engenharia', 'Comercial', 'Dados', 'Consultor'],
        maxSelect: 1,
        required: true,
      }),
    )

    pend.fields.add(new DateField({ name: 'opened_at', required: true }))
    pend.fields.add(new DateField({ name: 'closed_at' }))

    // Bloqueia confirmar/congelar. `unidade_divergente` entra como aviso:
    // a T2.21 separa a consolidacao por unidade, entao o dado esta correto -
    // e uma informacao para o engenheiro, nao um impedimento.
    pend.fields.add(new BoolField({ name: 'blocks' }))

    // Para onde o painel leva ao clicar (rota de origem permitida).
    pend.fields.add(new TextField({ name: 'origin_route', max: 300 }))

    pend.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
    pend.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))

    // Chave natural: uma pendencia aberta por (run, tipo, campo).
    pend.addIndex(
      'idx_pend_natural',
      false,
      'run_id, kind, field',
      'CREATE UNIQUE INDEX `idx_pend_natural` ON `dimensioning_pendencies` '
        + '(`run_id`, `kind`, `field`) WHERE `closed_at` IS NULL',
    )
    pend.addIndex('idx_pend_open', false, 'run_id, closed_at', '')

    app.save(pend)
  },
  (app) => {
    // Reversao: apagar a colecao nova nao toca em nada existente.
    try {
      const pend = app.findCollectionByNameOrId('dimensioning_pendencies')
      app.delete(pend)
    } catch (_) {
      // colecao ausente: nada a reverter
    }
  },
)
