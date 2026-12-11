// T2.9 - DEVOLVE A FIXTURA DE PROVA AO ESTADO TESTAVEL, E LIMPA O RESIDUO.
//
// A prova automatizada congelou o run da fixture (resultado certo). Congelado,
// porem, nao se descongela por rota nenhuma - e o contrato. Para o teste humano
// da ACAO ser possivel, a fixture volta a `confirmado`.
//
// O QUE ESTA MIGRATION FAZ, e por que os campos andam juntos:
//   status -> 'confirmado'
//   frozen_at/by/reason/version/frozen_snapshot -> limpos
//
// Limpar o `frozen_snapshot` NAO e detalhe: deixar o documento gravado num run
// que nao esta congelado daria a leitura duas fontes para a mesma pergunta
// (`status` diz confirmado, `frozen` diz congelado) - exatamente o tipo de
// divergencia que causou o defeito `stale_solution` de hoje.
//
// ESCOPO: so a fixture `origin = 'prova interna'`. Congelamento de verdade
// nunca e apagado por migration.
migrate(
  (app) => {
    let oportunidadesDeProva = []
    try {
      oportunidadesDeProva = app.findRecordsByFilter(
        'opportunities',
        "origin = 'prova interna'",
        '',
        50,
        0,
      )
    } catch (_) {
      oportunidadesDeProva = []
    }

    for (const oportunidade of oportunidadesDeProva) {
      let runs = []
      try {
        runs = app.findRecordsByFilter(
          'dimensioning_runs',
          "opportunity_id = '" + oportunidade.id + "' && status = 'congelado'",
          '',
          10,
          0,
        )
      } catch (_) {
        runs = []
      }
      for (const run of runs) {
        run.set('status', 'confirmado')
        run.set('frozen_at', '')
        run.set('frozen_by', null)
        run.set('freeze_reason', '')
        run.set('frozen_version', 0)
        run.set('frozen_snapshot', null)
        app.save(run)
      }
    }
  },
  (app) => {
    // sem volta: o estado anterior era resultado de prova automatizada.
  },
)
