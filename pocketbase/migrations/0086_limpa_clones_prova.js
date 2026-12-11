// T2.10 - LIMPA CLONES DE PROVA ANTES DO TESTE HUMANO.
//
// As provas automatizadas do clone criam runs em rascunho. Enquanto existe um
// rascunho, o clone recusa com `already_draft` - que esta CORRETO (nao ha o que
// clonar quando ja ha um rascunho editavel), mas impede a proxima rodada de
// prova e o teste do Paulo de exercitarem a ACAO.
//
// Esta migration apaga os runs de RASCUNHO da fixture que vieram de clone, para
// o caso voltar a ser o unico que interessa: UMA solucao congelada, pronta para
// gerar a proxima versao.
//
// ESCOPO: so fixture `origin = 'prova interna'`, so runs em `rascunho` que tem
// `cloned_from` preenchido (ou seja, nasceram de clone). Solucao congelada e
// rascunho montado por humano ficam intactos.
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
        // pendencias e ajustes do clone primeiro (FK)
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
