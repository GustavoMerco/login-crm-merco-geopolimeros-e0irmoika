// T2.18 - LIMPEZA dos modelos de teste da prova de gravacao (01/12/2026).
//
// A prova autenticada no preview criou `teste-lab` v1 e v2 para demonstrar o
// versionamento (segunda gravacao vira v2, a v1 fica no historico). Sao dados de
// teste: esta migration os remove, por codigo, sem tocar em `geotecnia` nem
// `poliureia` (os modelos reais da planilha).
//
// Idempotente: rodar de novo nao faz nada.
migrate(
  (app) => {
    const alvos = ['teste-lab']
    for (let i = 0; i < alvos.length; i++) {
      let registros = []
      try {
        registros = app.findRecordsByFilter(
          'budget_models',
          "code = '" + alvos[i].replace(/'/g, "''") + "'",
          '',
          100,
          0,
        )
      } catch (_) {
        registros = []
      }
      for (let r = 0; r < registros.length; r++) {
        if (registros[r].getString('status') === 'rascunho') {
          app.delete(registros[r])
        }
      }
    }
  },
  (app) => {
    // Sem reversao: eram dados de teste.
  },
)
