// T2.10 - DEVOLVE A FIXTURA AO ESTADO DE TESTE (repetivel).
//
// A prova de tela deixou um clone com o documento ja reconfirmado. Para o Paulo
// exercitar a ACAO do inicio, a fixture volta ao congelado: ele cria a versao
// nova e ve os 4 itens pendentes.
//
// ESCOPO: so fixture `origin = 'prova interna'`, so rascunho com `cloned_from`.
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
          "opportunity_id = '" + oportunidade.id + "' && status = 'rascunho'",
          '',
          20,
          0,
        )
      } catch (_) {
        runs = []
      }
      for (const run of runs) {
        let veioDeClone = false
        try {
          veioDeClone = !!run.getString('cloned_from')
        } catch (_) {
          veioDeClone = false
        }
        if (!veioDeClone) continue
        try {
          const pends = app.findRecordsByFilter(
            'dimensioning_pendencies',
            "run_id = '" + run.id + "'",
            '',
            200,
            0,
          )
          for (const p of pends) app.delete(p)
        } catch (_) {
          // sem pendencias
        }
        try {
          const ajustes = app.findRecordsByFilter(
            'dimensioning_adjustments',
            "run_id = '" + run.id + "'",
            '',
            200,
            0,
          )
          for (const a of ajustes) app.delete(a)
        } catch (_) {
          // sem ajustes
        }
        try {
          app.delete(run)
        } catch (_) {
          // FK impede
        }
      }
    }
  },
  (app) => {
    // sem volta
  },
)
