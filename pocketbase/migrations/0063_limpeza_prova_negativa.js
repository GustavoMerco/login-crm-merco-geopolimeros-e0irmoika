// T2.19 - LIMPEZA da prova negativa do caso de referencia (01/12/2026).
//
// A prova negativa (migration 0062) existia para mostrar que o servidor REPROVA
// e exibe a diferenca: com esperado 98.50 contra calculado 100.00, o veredito foi
// aprovado=false, "1 de 2 dentro, 1 fora", diferenca 1.50 acima da tolerancia 0.
// Provado. Agora sai de cena para nao poluir o seletor de casos reais.
//
// Idempotente.
migrate(
  (app) => {
    let registros = []
    try {
      registros = app.findRecordsByFilter(
        'budget_reference_cases',
        "label = 'PROVA NEGATIVA - deve reprovar'",
        '',
        50,
        0,
      )
    } catch (_) {
      registros = []
    }
    for (let i = 0; i < registros.length; i++) {
      app.delete(registros[i])
    }
  },
  (app) => {
    // Sem reversao: era dado de prova.
  },
)
