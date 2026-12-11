// T2.10 - LIMPA O CLONE DO TESTE E DEVOLVE A FIXTURA AO CONGELADO.
//
// O clone criado no teste do Paulo e resultado CORRETO: a versao nova existe em
// rascunho, sem herdar aprovacao. Mas ele deixa a fixture sem o caso que importa
// mostrar numa demonstracao ou num novo teste: UMA solucao congelada, com a acao
// "Criar nova versao" disponivel.
//
// Esta migration remove os runs de RASCUNHO que nasceram de clone na fixture de
// prova. O congelado original (nklj64cdidex5ri) nunca e tocado - ele e o
// documento.
//
// ESCOPO: so fixture `origin = 'prova interna'`, so rascunho com `cloned_from`.
// Nenhum dado real e afetado.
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
        // dependentes primeiro (FK)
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
          // FK impede: preservar e mais seguro que forcar
        }
      }
    }
  },
  (app) => {
    // sem volta: era resultado de teste
  },
)
