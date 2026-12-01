// T2.19 - PROVA NEGATIVA do caso de referencia (01/12/2026).
//
// Cria um caso com esperado propositalmente errado (Injecao 98.50 em vez de
// 100.00) para provar que o servidor REPROVA e mostra a diferenca. Sem esta
// prova, "aprovou" poderia significar "nao conferiu nada".
//
// Resultado observado no preview 0.0.220:
//   aprovado=false | "1 de 2 dentro, 1 fora"
//   Injecao: planilha 98.50, calc 100.00, dif 1.50, fora
//   motivo: "Diferenca 1.50 acima da tolerancia 0."
//
// A 0063 remove este caso depois da prova.
migrate(
  (app) => {
    let modelo = null
    try {
      modelo = app.findFirstRecordByData('budget_models', 'code', 'geotecnia')
    } catch (_) {
      modelo = null
    }
    if (!modelo) return

    const versao = modelo.getInt('version')
    const ROTULO = 'PROVA NEGATIVA - deve reprovar'

    let existentes = []
    try {
      existentes = app.findRecordsByFilter(
        'budget_reference_cases',
        "model_code = 'geotecnia' && model_version = " + versao + " && label = '" + ROTULO + "'",
        '',
        1,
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

    const collection = app.findCollectionByNameOrId('budget_reference_cases')
    const registro = new Record(collection)
    registro.set('model_code', 'geotecnia')
    registro.set('model_version', versao)
    registro.set('label', ROTULO)
    registro.set('origem', 'planilha_teste')
    registro.set('fonte', 'Prova negativa da T2.19: esperado errado de proposito.')
    registro.set('inputs', {
      area: '1000',
      altura_cm: '10',
      num_estacas: '12',
      prof_estaca: '3',
      area_batidas: '1000',
      altura_batidas_cm: '10',
    })
    // Injecao: a planilha diz 100.00 e o modelo calcula 100.00; aqui o esperado
    // vai errado de proposito. Deve cair em "fora" com diferenca 1.50.
    registro.set('expected', [
      { label: 'Injecao', valor: '98.50', unidade: 'm3', tolerancia: '0' },
      { label: 'Furos', valor: '667', unidade: '1', tolerancia: '0' },
    ])
    registro.set('status', 'pendente')
    registro.set('created_by', autor.id)
    app.save(registro)
  },
  (app) => {
    // Sem reversao.
  },
)
