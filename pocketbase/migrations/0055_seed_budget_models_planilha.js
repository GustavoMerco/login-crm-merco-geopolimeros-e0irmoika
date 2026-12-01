// T2.18 (fatia 2) - modelos de orcamento pre-carregados como rascunho.
//
// Fonte: a planilha REAL da Mercogeo (NR2026XXX - GEOTECNIA - 2027 CBS), aba
// ORCAMENTARIA. As regras ficam em lib/budget_seeds.js, uma por celula da
// planilha, e sao provadas em src/lib/budgetSeed.test.ts contra os numeros dela.
//
// Ficam como RASCUNHO de proposito: a homologacao exige a conferencia da T2.19
// (caso de referencia esperado x obtido). Gravar como homologado seria atropelar
// o criterio da T2.19.
//
// O seed anterior (0054) trazia geotecnia-teste/poliureia-teste, com a poliureia
// sem regras porque a planilha nao estava no repositorio. Agora que ela chegou,
// as duas familias tem regras reais; os modelos "*-teste" saem.
migrate(
  (app) => {
    const SEEDS = require(`${__hooks}/lib/budget_seeds.js`)
    const collection = app.findCollectionByNameOrId('budget_models')

    // Remove os rascunhos provisorios da 0054.
    for (const code of ['geotecnia-teste', 'poliureia-teste']) {
      try {
        const antigos = app.findRecordsByFilter('budget_models', 'code = {:code}', '', 100, 0, {
          code: code,
        })
        for (const record of antigos) app.delete(record)
      } catch (_) {}
    }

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

    for (const modelo of SEEDS.MODELOS) {
      let existente = null
      try {
        existente = app.findFirstRecordByData('budget_models', 'code', modelo.code)
      } catch (_) {
        existente = null
      }
      if (existente) continue

      const record = new Record(collection)
      record.set('code', modelo.code)
      record.set('family', modelo.family)
      record.set('version', 1)
      record.set('status', 'rascunho')
      record.set('source', modelo.source)
      record.set('fields', modelo.fields)
      record.set('items', modelo.items)
      record.set('created_by', autor.id)
      app.save(record)
    }
  },
  (app) => {
    for (const code of ['geotecnia', 'poliureia']) {
      try {
        const records = app.findRecordsByFilter('budget_models', 'code = {:code}', '', 100, 0, {
          code: code,
        })
        for (const record of records) app.delete(record)
      } catch (_) {}
    }
  },
)
