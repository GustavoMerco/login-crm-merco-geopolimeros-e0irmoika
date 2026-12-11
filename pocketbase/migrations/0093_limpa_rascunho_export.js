// T2.23 - LIMPA O RASCUNHO DE PROVA e devolve a fixture ao congelado.
//
// As provas de exportacao criam um clone para provar que rascunho NAO exporta.
// Sem limpar, a rodada seguinte encontra `already_draft` e o teste humano nao
// consegue repetir o fluxo.
//
// ESCOPO: so fixture `origin = 'prova interna'`, so rascunho com `cloned_from`.
migrate(
  (app) => {
    let oportunidades = []
    try {
      oportunidades = app.findRecordsByFilter(
        'opportunities',
        "origin = 'prova interna'",
        '',
        50,
        0,
      )
    } catch (_) {
      oportunidades = []
    }

    for (const opp of oportunidades) {
      let runs = []
      try {
        runs = app.findRecordsByFilter(
          'dimensioning_runs',
          "opportunity_id = '" + opp.id + "' && status = 'rascunho'",
          '',
          20,
          0,
        )
      } catch (_) {
        runs = []
      }
      for (const run of runs) {
        if (!run.getString('cloned_from')) continue
        try {
          for (const p of app.findRecordsByFilter(
            'dimensioning_pendencies',
            "run_id = '" + run.id + "'",
            '',
            200,
            0,
          ))
            app.delete(p)
        } catch (_) {}
        try {
          for (const a of app.findRecordsByFilter(
            'dimensioning_adjustments',
            "run_id = '" + run.id + "'",
            '',
            200,
            0,
          ))
            app.delete(a)
        } catch (_) {}
        try {
          app.delete(run)
        } catch (_) {}
      }
    }
  },
  (app) => {
    // sem volta
  },
)
