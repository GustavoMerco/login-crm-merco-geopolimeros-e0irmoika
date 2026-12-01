// T2.19 - CASO DE REFERENCIA INICIAL OBRIGATORIO (SPEC-2-007, T2.19).
//
// A spec nomeia um caso que precisa existir desde o comeco:
//   planilha de teste de geotecnia, 1.000 m2 com 10 cm
//   -> 667 furos, 100 m3 de injecao, 667 fechamentos de furo, 1.000 m2 de limpeza
//
// Sem ele nao ha como homologar o modelo `geotecnia` que a T2.18 deixou em
// rascunho. Tolerancia zero: a T2.18 provou paridade exata contra duas propostas
// reais sem ajuste manual, entao o caso de teste nao precisa de folga.
//
// Este seed nao usa require nem __hooks (nenhum dos dois existe em migrations).
migrate(
  (app) => {
    let modelo = null
    try {
      modelo = app.findFirstRecordByData('budget_models', 'code', 'geotecnia')
    } catch (_) {
      modelo = null
    }
    if (!modelo) return
    if (modelo.getString('status') !== 'rascunho') return

    const versao = modelo.getInt('version')
    if (!versao || versao < 1) return

    const ROTULO = 'Planilha de teste - 1.000 m2 com 10 cm'

    // Idempotente: se o caso ja existe nesta versao, nao duplica.
    let existentes = []
    try {
      existentes = app.findRecordsByFilter(
        'budget_reference_cases',
        "model_code = 'geotecnia' && model_version = " + versao,
        '',
        5,
        0,
      )
    } catch (_) {
      existentes = []
    }
    if (existentes.length > 0) return

    let autor = null
    try {
      autor = app.findFirstRecordByData('users', 'role', 'admin')
    } catch (_) {
      autor = null
    }
    if (!autor) {
      const qualquer = app.findRecordsByFilter('users', '', '', 1, 0)
      autor = qualquer.length > 0 ? qualquer[0] : null
    }
    if (!autor) return

    // Entradas da visita do caso de referencia da T2.18, com os campos
    // opcionais informados para que os 8 itens calculem.
    const INPUTS = {
      area: '1000',
      altura_cm: '10',
      num_estacas: '12',
      prof_estaca: '3',
      area_batidas: '1000',
      altura_batidas_cm: '10',
    }

    // Os 4 itens que a spec nomeia + os 4 da paridade da T2.18. Tolerancia zero
    // em todos: a paridade foi exata, sem ajuste manual.
    const EXPECTED = [
      { label: 'Furos', valor: '667', unidade: '1', tolerancia: '0' },
      { label: 'Injecao', valor: '100.00', unidade: 'm3', tolerancia: '0' },
      { label: 'Fechamentos de furo', valor: '667', unidade: '1', tolerancia: '0' },
      { label: 'Limpeza', valor: '1000.00', unidade: 'm2', tolerancia: '0' },
      { label: 'Kits de nivelamento', valor: '17', unidade: '1', tolerancia: '0' },
      { label: 'Kits de estaca', valor: '1', unidade: '1', tolerancia: '0' },
      { label: 'Batidas', valor: '441', unidade: '1', tolerancia: '0' },
      { label: 'Kits de solucao', valor: '5', unidade: '1', tolerancia: '0' },
    ]

    const collection = app.findCollectionByNameOrId('budget_reference_cases')
    const registro = new Record(collection)
    registro.set('model_code', 'geotecnia')
    registro.set('model_version', versao)
    registro.set('label', ROTULO)
    registro.set('origem', 'planilha_teste')
    registro.set(
      'fonte',
      'Planilha de teste de geotecnia (SPEC-2-007, T2.19): 1.000 m2 com 10 cm de altura.',
    )
    registro.set('inputs', INPUTS)
    registro.set('expected', EXPECTED)
    registro.set('status', 'pendente')
    registro.set('created_by', autor.id)
    app.save(registro)
  },
  (app) => {
    // Sem reversao: apagar caso de referencia apagaria prova de homologacao.
  },
)
