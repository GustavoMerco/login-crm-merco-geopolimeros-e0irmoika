// T2.9 - DEVOLVE A FIXTURA DE PROVA AO ESTADO TESTAVEL (terceira rodada).
//
// A prova automatizada congela o run; congelado nao se descongela por rota
// nenhuma (e o contrato), e sem isto o teste humano da ACAO fica impossivel.
//
// Os campos andam SEMPRE juntos: status -> 'confirmado' E os cinco campos de
// congelamento limpos. Deixar `frozen_snapshot` num run nao congelado daria a
// leitura duas fontes para a mesma pergunta (`status` confirmado, `frozen`
// congelado) - o mesmo tipo de divergencia que produziu o `stale_solution`.
//
// ESCOPO: so a fixture `origin = 'prova interna'` e so runs congelados.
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
    // sem volta
  },
)
