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
// Este seed nao usa require nem __hooks (nenhum dos dois existe aqui).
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

    registro.set('created_by', autor.id)
  },
  (app) => {
    // Sem reversao.
  },
)
