// T2.9 - LIMPA O CONGELAMENTO RESIDUAL DA MASSA DE PROVA (SPEC-2-004).
//
// A 0078 devolveu o run da fixture de `congelado` para `confirmado`, mas deixou
// `frozen_snapshot`, `frozen_at`, `frozen_by`, `freeze_reason` e
// `frozen_version` gravados. Isso e pior do que parece: a leitura passaria a
// devolver `frozen: <documento>` num run que NAO esta congelado, e a tela teria
// de escolher entre confiar no status ou no documento - duas fontes para a mesma
// pergunta, que e exatamente o defeito que esta task corrigiu no guard.
//
// UM RUN QUE NAO ESTA CONGELADO NAO TEM DOCUMENTO CONGELADO. Os campos andam
// juntos: ou todos, ou nenhum.
//
// O filtro pela origem de prova vem primeiro, como na 0078: congelamento real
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
          "opportunity_id = '" + oportunidade.id + "'",
          '',
          20,
          0,
        )
      } catch (_) {
        runs = []
      }
      for (const run of runs) {
        // so mexe em quem NAO esta congelado: um congelado de verdade mantem tudo
        if (run.getString('status') === 'congelado') continue
        let temResiduo = false
        try {
          temResiduo = !!run.getString('frozen_snapshot') || !!run.getString('frozen_at')
        } catch (_) {
          temResiduo = false
        }
        if (!temResiduo) continue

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
    // sem volta: o residuo nao tinha valor de prova.
  },
)
