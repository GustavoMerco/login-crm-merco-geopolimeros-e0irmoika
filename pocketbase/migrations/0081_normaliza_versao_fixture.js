// T2.9 - NORMALIZA A VERSAO DA FIXTURA DE PROVA (SPEC-2-004).
//
// `confirm_version` sobe a cada calculo e a cada confirmacao: e o detector de
// concorrencia da T2.7. Nas minhas rodadas de prova ele chegou a 12 - correto do
// ponto de vista do mecanismo, mas confuso para quem vai testar a acao e le
// "versao 12" numa solucao que a pessoa nunca tocou.
//
// Esta migration NAO reescreve a historia de uma solucao real: atua apenas na
// fixture de prova (`origin = 'prova interna'`) e apenas para BAIXAR o contador
// de runs confirmados, mantendo `confirm_memory` e todos os campos de auditoria.
// O que se perde e so o numero cosmetico; a memoria do calculo continua sendo a
// que a confirmacao cobre.
//
// A VERSAO NAO PODE BAIXAR SOZINHA: um numero menor que o anterior reabriria a
// janela de `stale_solution` para uma tela antiga. Por isso a conta e refeita a
// partir da memoria: confirmado com memoria = versao 2 (o calculo subiu para 1,
// a confirmacao para 2).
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
          "opportunity_id = '" + oportunidade.id + "'",
          '-created',
          10,
          0,
        )
      } catch (_) {
        runs = []
      }
      for (const run of runs) {
        if (run.getString('status') !== 'confirmado') continue
        let temMemoria = false
        try {
          temMemoria = !!run.getString('confirm_memory')
        } catch (_) {
          temMemoria = false
        }
        if (!temMemoria) continue
        if (run.getInt('confirm_version') <= 2) continue
        run.set('confirm_version', 2)
        app.save(run)
      }
    }
  },
  (app) => {
    // sem volta: o numero nao tem valor de prova.
  },
)
