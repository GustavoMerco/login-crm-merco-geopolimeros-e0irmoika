// T2.10 - LIMPA OS CLONES DE TESTE PARA O TESTE HUMANO.
//
// O que aconteceu: a primeira carga da tela, depois do deploy, exercitou o fluxo
// e o clone ficou criado - o que e o comportamento certo, mas deixa a fixture no
// estado errado para o teste do Paulo. Com um rascunho presente, o painel "Criar
// nova versao" nao aparece (nao ha o que clonar quando ja existe um rascunho) e a
// pessoa nao consegue ver a acao.
//
// Esta migration remove os runs de RASCUNHO que nasceram de clone na fixture de
// prova, devolvendo o caso ao unico estado que interessa testar: UMA solucao
// congelada, pronta para gerar a proxima versao.
//
// ESCOPO: apenas fixture `origin = 'prova interna'`, apenas rascunho com
// `cloned_from` preenchido. Solucao congelada e rascunho montado por humano
// ficam intactos.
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
