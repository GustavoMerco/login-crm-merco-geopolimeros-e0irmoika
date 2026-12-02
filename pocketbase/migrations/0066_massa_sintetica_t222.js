// T2.22 - MASSA SINTETICA PARA PROVAR O CASO VERMELHO NA TELA (SPEC-2-008).
//
// Por que existe: o ambiente tem UMA composicao homologada (COMP-TESTE-01) e ela
// esta vigente, de modo que o painel de pendencias abre sempre verde. Um painel
// que so sabe dizer "esta tudo bem" nao prova o CA-2-15 - o que importa e ele
// RECUSAR com o motivo certo. Os testes provam o guard em isolamento; esta
// migration permite ver a recusa na tela, com dado de verdade.
//
// MASSA SINTETICA IDENTIFICADA, nunca dado real:
//   - familia propria: `sintetica-t222`
//   - codigos com prefixo `SINT-T222-`
//   - fixture_ref `FIXTURE-SINTETICA-T2.22`
//   - source diz que e sintetica
//
// Duas composicoes, cada uma abre um tipo de pendencia diferente:
//
//   1) SINT-T222-VENCIDA  - homologada, porem VENCE EM 3 DIAS.
//      -> pendencia `composicao_vencida` quando a data passar. Enquanto nao
//         passar, ela e a segunda composicao valida da familia (permite a
//         solucao com 2 itens e o recurso repetido).
//
//   2) SINT-T222-SEM-PARAM - homologada e vigente, mas tem uma entrada
//      OBRIGATORIA (`profundidade`). Enquanto ninguem informar o valor,
//      -> pendencia `parametro_ausente`.
//
// A limpeza acontece na 0067: massa sintetica nao pode sobreviver ao aceite.
//
// Nao usa require nem __hooks (nenhum dos dois existe em migrations).
migrate(
  (app) => {
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id

    // O ambiente de QA tem UM usuario (engenharia). Procurar 'admin' primeiro
    // e cair para o primeiro usuario existente; sem usuario nao da' para gravar
    // porque created_by/owner_id sao obrigatorios.
    let autor = null
    const candidatos = ['admin', 'engenharia', 'gestao', 'comercial']
    for (let i = 0; i < candidatos.length && !autor; i++) {
      try {
        autor = app.findFirstRecordByData('users', 'role', candidatos[i])
      } catch (_) {
        autor = null
      }
    }
    if (!autor) {
      const qualquer = app.findRecordsByFilter('users', '', 'created', 1, 0)
      autor = qualquer.length > 0 ? qualquer[0] : null
    }
    if (!autor) return // sem usuario nao da para gravar (campos obrigatorios)

    // Um item de catalogo para cada composicao: a relacao e obrigatoria e o
    // indice unico (catalog_item_id, version) exige item proprio.
    const acharOuCriarItem = (codigo, nome) => {
      let item = null
      try {
        item = app.findFirstRecordByData('catalog_items', 'name', nome)
      } catch (_) {
        item = null
      }
      if (item) return item

      const catalogo = app.findCollectionByNameOrId('catalog_items')
      const novo = new Record(catalogo)
      novo.set('name', nome)
      novo.set('family', 'sintetica-t222')
      novo.set('description', 'Massas sintetica da T2.22 - removida pela migration 0067.')
      novo.set('item_type', 'servico')
      novo.set('unit', 'm2')
      novo.set('status', 'homologado')
      novo.set('source', 'FIXTURE-SINTETICA-T2.22')
      novo.set('valid_from', '2026-01-01 00:00:00.000Z')
      novo.set('valid_until', '2027-12-31 00:00:00.000Z')
      // catalog_items tambem exige created_by (0016) - sem ele o save recusa
      // com "created_by: cannot be blank" e a migration inteira falha.
      novo.set('created_by', autor.id)
      app.save(novo)
      return novo
    }

    const criarComposicao = (dados) => {
      let existente = null
      try {
        existente = app.findFirstRecordByData('composition_versions', 'code', dados.code)
      } catch (_) {
        existente = null
      }
      if (existente) return existente

      const colecao = app.findCollectionByNameOrId('composition_versions')
      const nova = new Record(colecao)
      nova.set('catalog_item_id', dados.catalogItem.id)
      nova.set('code', dados.code)
      nova.set('family', dados.family)
      nova.set('version', 1)
      nova.set('status', 'homologado')
      nova.set('output_unit', 'm2')
      nova.set('inputs', JSON.stringify(dados.inputs))
      nova.set('resources', JSON.stringify(dados.resources))
      nova.set('formula_ast', JSON.stringify({ kind: 'input', name: dados.inputs[0].name }))
      nova.set('source', dados.source)
      nova.set('valid_from', dados.validFrom)
      nova.set('valid_until', dados.validUntil)
      nova.set('owner_id', autor.id)
      nova.set('fixture_ref', 'FIXTURE-SINTETICA-T2.22')
      nova.set('precision', '2')
      nova.set('rounding', 'half-up')
      nova.set('tolerance', '0')
      nova.set('created_by', autor.id)
      nova.set('homologated_by', autor.id)
      nova.set('homologated_at', new Date().toISOString())
      app.save(nova)
      return nova
    }

    const itemVencida = acharOuCriarItem('SINT-T222-VENCIDA', 'SINT-T222 item da composicao vencida')
    const itemSemParam = acharOuCriarItem(
      'SINT-T222-SEM-PARAM',
      'SINT-T222 item da composicao com parametro obrigatorio',
    )

    // 1) vence em 3 dias: da' tempo de a Engenharia ver a solucao valida e,
    //    depois da data, a pendencia `composicao_vencida` abrir sozinha.
    const limite = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
    const validUntil = limite.toISOString().replace('T', ' ')

    criarComposicao({
      catalogItem: itemVencida,
      code: 'SINT-T222-VENCIDA',
      family: 'sintetica-t222',
      inputs: [{ name: 'area', unit: 'm2', required: true, min: '', max: '' }],
      resources: [{ id: 'R-AREIA', unit: 'kg', coefficient: '1.5', source: 'sintetica' }],
      source: 'FIXTURE-SINTETICA-T2.22 - massa da T2.22, removida pela 0067',
      validFrom: '2026-01-01 00:00:00.000Z',
      validUntil: validUntil,
    })

    // 2) parametro obrigatorio sem valor -> `parametro_ausente`.
    //    O recurso R-AREIA aparece de novo, na MESMA unidade: e o caso de
    //    recurso repetido que a T2.21 soma (500 + 500 = 1000 kg).
    criarComposicao({
      catalogItem: itemSemParam,
      code: 'SINT-T222-SEM-PARAM',
      family: 'sintetica-t222',
      inputs: [
        { name: 'area', unit: 'm2', required: true, min: '', max: '' },
        { name: 'profundidade', unit: 'cm', required: true, min: '5', max: '40' },
      ],
      resources: [{ id: 'R-AREIA', unit: 'kg', coefficient: '1.5', source: 'sintetica' }],
      source: 'FIXTURE-SINTETICA-T2.22 - massa da T2.22, removida pela 0067',
      validFrom: '2026-01-01 00:00:00.000Z',
      validUntil: '2027-12-31 00:00:00.000Z',
    })

    // Silencia o aviso de campo nao usado em versoes antigas do runtime.
    void usersId
  },
  (app) => {
    // Reversao: apaga SO a massa sintetica, identificada pelo codigo.
    const alvos = ['SINT-T222-VENCIDA', 'SINT-T222-SEM-PARAM']
    for (let i = 0; i < alvos.length; i++) {
      try {
        const registro = app.findFirstRecordByData('composition_versions', 'code', alvos[i])
        app.delete(registro)
      } catch (_) {
        // ausente: nada a reverter
      }
    }
    const itens = ['SINT-T222 item da composicao vencida', 'SINT-T222 item da composicao com parametro obrigatorio']
    for (let i = 0; i < itens.length; i++) {
      try {
        const registro = app.findFirstRecordByData('catalog_items', 'name', itens[i])
        app.delete(registro)
      } catch (_) {
        // ausente: nada a reverter
      }
    }
  },
)
