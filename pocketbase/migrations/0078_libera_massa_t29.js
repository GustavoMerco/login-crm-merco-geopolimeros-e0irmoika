// T2.9 - DEVOLVE A MASSA DE PROVA AO ESTADO TESTAVEL (SPEC-2-004).
//
// Por que existe: a prova automatizada do congelamento deixa o run da fixture
// `prova interna` CONGELADO - que e exatamente o resultado certo. Mas congelado
// nao se descongela por rota nenhuma (e o contrato: mudar exige versao nova), e
// assim o teste humano da ACAO ficaria impossivel sem montar tudo de novo.
//
// Esta migration atua SOMENTE sobre a fixture de prova (`origin =
// 'prova interna'`) e SOMENTE sobre runs que ficaram congelados. Ela nao toca
// dado real: um congelamento de verdade tem de durar para sempre, e e por isso
// que o filtro pela origem vem antes de qualquer escrita.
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
          20,
          0,
        )
      } catch (_) {
        runs = []
      }
      for (const run of runs) {
        // volta ao estado imediatamente anterior ao congelamento: confirmado.
        // confirm_version e confirm_memory ficam intactos - a assinatura que a
        // T2.7 gravou continua valendo, e a tela mostra a versao certa.
        run.set('status', 'confirmado')
        app.save(run)
      }
    }
  },
  (app) => {
    // sem volta: reverter aqui re-congelaria algo que o usuario pode ter
    // congelado de novo durante o teste.
  },
)
