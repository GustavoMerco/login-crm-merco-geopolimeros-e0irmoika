// T2.20 - solucao tecnica da oportunidade (SPEC-2-008, CA-2-14).
//
// `dimensioning_runs` e a colecao que a SPEC-2-003 ja previa com
// `composition_version_ids` em lista: a montagem multi-item mora aqui. Antes
// desta migration a colecao NAO EXISTIA (confirmado nas 63 aplicadas).
//
// Recorte da T2.20: a solucao e um CONJUNTO ORDENADO DE ITENS
// (composicao + versao + justificativa de selecao). Calculo, consolidacao,
// pendencias e exportacao sao T2.21/T2.22/T2.23 - os campos deles ficam de
// fora de proposito, para nao prometer o que ainda nao existe.
//
// Aditiva: nenhuma colecao existente e alterada. CRUD direto negado: tudo
// passa pelas rotas /backend/v1/dimensioning-solutions*, que conferem o acesso
// a oportunidade e a matriz role_permissions (C14).
migrate(
  (app) => {
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id
    const oportunidadesId = app.findCollectionByNameOrId('opportunities').id

    const runs = new Collection({
      name: 'dimensioning_runs',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    })

    // Dono da solucao: a oportunidade. A autorizacao e resolvida por ela, nao
    // por um papel global - quem nao pode ver a oportunidade nao pode ver a
    // solucao (403 na rota, nao aqui).
    runs.fields.add(
      new RelationField({
        name: 'opportunity_id',
        collectionId: oportunidadesId,
        maxSelect: 1,
        cascadeDelete: false,
        required: true,
      }),
    )

    // Itens ordenados da solucao. Cada item:
    // { composition_version_id, code, version, family, justification, order }
    // A justificativa e de SELECAO (por que esta composicao entrou), de 10 a
    // 1000 caracteres, e e exigida pelo servidor - sem ela a escolha nao e
    // rastreavel, que e o ponto do CA-2-14.
    runs.fields.add(new JSONField({ name: 'solution_items', maxSize: 400000 }))

    // Familia da solucao: todos os itens precisam ser dela. Uma proposta real
    // combina servicos da MESMA familia; misturar familias e outra decisao.
    runs.fields.add(new TextField({ name: 'family', required: true, max: 120 }))

    runs.fields.add(
      new SelectField({
        name: 'status',
        values: ['rascunho', 'confirmado', 'congelado'],
        maxSelect: 1,
        required: true,
      }),
    )

    // Snapshot: o conteudo das versoes escolhidas fica gravado, nao so o id.
    // Versao homologada pode ser inativada depois, e a memoria precisa
    // continuar reproduzivel (SPEC-2-003: "nunca somente hash/referencia").
    runs.fields.add(new JSONField({ name: 'composition_snapshot', maxSize: 400000 }))

    runs.fields.add(
      new RelationField({
        name: 'created_by',
        collectionId: usersId,
        maxSelect: 1,
        cascadeDelete: false,
        required: true,
      }),
    )
    runs.fields.add(
      new RelationField({
        name: 'updated_by',
        collectionId: usersId,
        maxSelect: 1,
        cascadeDelete: false,
      }),
    )

    runs.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
    runs.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))

    // Uma solucao em rascunho por oportunidade: duas abertas ao mesmo tempo
    // deixaria "a solucao da oportunidade" ambigua.
    runs.addIndex('idx_run_opportunity', false, 'opportunity_id', '')
    runs.addIndex('idx_run_family_status', false, 'family, status', '')

    app.save(runs)
  },
  (app) => {
    // Reversao: apagar a colecao nova nao toca em nada existente.
    try {
      const runs = app.findCollectionByNameOrId('dimensioning_runs')
      app.delete(runs)
    } catch (_) {
      // colecao ausente: nada a reverter
    }
  },
)
