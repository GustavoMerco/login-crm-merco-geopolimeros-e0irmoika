// T2.18 (fatia 2) - modelos de orcamento pre-carregados como rascunho.
//
// Geotecnia: regras derivadas da planilha de TESTE e provadas pelo caso de
// referencia da SPEC-2-007/T2.19 (1.000 m2 com 10 cm -> 667 furos, 100 m3 de
// injecao, 667 fechamentos, 1.000 m2 de limpeza). Ficam como rascunho: a
// homologacao exige a conferencia da T2.19.
//
// Poliureia: SO os campos da visita que a SPEC-2-007 nomeia (area, juntas em m,
// ralos em un). Nenhuma regra de quantidade e inventada aqui: as regras da
// planilha de poliureia nao estao neste repositorio e ficam pendentes ate a
// planilha ser anexada. Gravar regra inventada seria falsear a paridade.
migrate(
  (app) => {
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id

    let autor = null
    try {
      autor = app.findFirstRecordByData('users', 'role', 'admin')
    } catch (_) {
      autor = null
    }
    if (!autor) {
      const porEmail = app.findRecordsByFilter('users', '', '', 1, 0)
      autor = porEmail.length > 0 ? porEmail[0] : null
    }
    if (!autor) return

    const collection = app.findCollectionByNameOrId('budget_models')

    const CAMPOS_GEO = [
      { name: 'area', unit: 'm2', required: true, min: '', max: '' },
      { name: 'profundidade_concreto', unit: 'm', required: true, min: '', max: '' },
      { name: 'nivel_cm', unit: 'cm', required: false, min: '', max: '' },
      { name: 'vazios_medio', unit: '1', required: false, min: '', max: '' },
      { name: 'num_estacas', unit: '1', required: false, min: '', max: '' },
      { name: 'profundidade_estaca', unit: 'm', required: false, min: '', max: '' },
      { name: 'rota', unit: '1', required: false, min: '', max: '' },
    ]

    const furosRegra = {
      kind: 'round',
      op: 'roundUp',
      places: '0',
      operand: {
        kind: 'op',
        op: 'div',
        left: { kind: 'field', field: 'area' },
        right: { kind: 'number', value: '1.5', unit: 'm2' },
      },
    }

    const ITENS_GEO = [
      { label: 'Furos', output_unit: '1', precision: 0, rounding: 'up', rule: furosRegra },
      {
        label: 'Injecao',
        output_unit: 'm3',
        precision: 2,
        rounding: 'half-up',
        rule: {
          kind: 'op',
          op: 'mul',
          left: { kind: 'field', field: 'area' },
          right: { kind: 'field', field: 'profundidade_concreto' },
        },
      },
      {
        label: 'Fechamentos de furo',
        output_unit: '1',
        precision: 0,
        rounding: 'up',
        rule: furosRegra,
      },
      {
        label: 'Limpeza',
        output_unit: 'm2',
        precision: 2,
        rounding: 'half-up',
        rule: { kind: 'field', field: 'area' },
      },
    ]

    const geo = new Record(collection)
    geo.set('code', 'geotecnia-teste')
    geo.set('family', 'geotecnia')
    geo.set('version', 1)
    geo.set('status', 'rascunho')
    geo.set('source', 'Planilha de teste de geotecnia (caso de referencia da T2.19)')
    geo.set('fields', CAMPOS_GEO)
    geo.set('items', ITENS_GEO)
    geo.set('created_by', autor.id)
    app.save(geo)

    // Poliureia: esqueleto de campos, sem regras inventadas.
    const poli = new Record(collection)
    poli.set('code', 'poliureia-teste')
    poli.set('family', 'poliureia')
    poli.set('version', 1)
    poli.set('status', 'rascunho')
    poli.set('source', 'Planilha de teste de poliureia (regras pendentes de anexo)')
    poli.set('fields', [
      { name: 'area', unit: 'm2', required: true, min: '', max: '' },
      { name: 'juntas', unit: 'm', required: false, min: '', max: '' },
      { name: 'ralos', unit: 'un', required: false, min: '', max: '' },
    ])
    poli.set('items', [])
    poli.set('created_by', autor.id)
    app.save(poli)
  },
  (app) => {
    for (const code of ['geotecnia-teste', 'poliureia-teste']) {
      try {
        const records = app.findRecordsByFilter('budget_models', 'code = {:code}', '', 100, 0, {
          code: code,
        })
        for (const record of records) app.delete(record)
      } catch (_) {}
    }
  },
)
