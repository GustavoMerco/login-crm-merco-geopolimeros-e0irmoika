// T2.10 - LIMPA OS CLONES DE PROVA (repetivel, para o teste do Paulo).
//
// Cada rodada de prova cria um clone. Enquanto existe um rascunho, o clone
// recusa com `already_draft` - correto, mas impede a proxima rodada e o teste
// humano de exercitarem a acao.
//
// Esta migration remove os runs de RASCUNHO que nasceram de clone na fixture de
// prova, devolvendo o caso ao unico estado que interessa: UMA solucao congelada.
//
// ESCOPO: so fixture `origin = 'prova interna'`, so rascunho com `cloned_from`.
// Dado real nunca e tocado; o congelado original nunca e tocado.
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
          // FK impede: preservar e mais seguro
        }
      }
    }
  },
  (app) => {
    // sem volta
  },
)
