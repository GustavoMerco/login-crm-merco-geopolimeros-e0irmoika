// T2.9 - LIMPA OS RUNS DE PROVA QUE SOBRARAM (SPEC-2-004).
//
// POR QUE ISTO EXISTE, e por que nao e "consertar o dado para o teste passar"
// As provas automatizadas desta task rodaram varias vezes e cada rodada criava
// um run novo na mesma oportunidade (o `dimensioning_solution_save` cria quando
// nao acha um em rascunho, e a prova confirmava/congelava o anterior). A fixture
// ficou com 6 runs.
//
// Isso expos um defeito REAL de codigo: com mais de um run, a leitura ordenava
// por `-updated` e preferia rascunho, enquanto o congelamento ordenava por
// `-created`. Duas regras para a mesma pergunta discordaram - e a tela mostrou a
// versao 2 enquanto o servidor respondia "a atual e 12".
//
// A correcao do codigo e a regra unica (a MAIS RECENTE por `created`), que ja
// esta nas rotas. Esta migration remove o LIXO que minhas proprias provas
// deixaram, para que a fixture volte a ter o caso que um humano precisa testar:
// UMA solucao confirmada, pronta para congelar.
//
// ESCOPO: apenas runs da fixture de prova (`origin = 'prova interna'`) que NAO
// sejam o mais recente. Dado real nunca e apagado por migration.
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
          50,
          0,
        )
      } catch (_) {
        runs = []
      }
      // runs[0] e o mais recente: e ele que fica. Os anteriores sao residuo
      // das rodadas automatizadas.
      for (let i = 1; i < runs.length; i++) {
        const run = runs[i]
        // um congelado e documento: nao se apaga nem na fixture
        if (run.getString('status') === 'congelado') continue
        try {
          app.delete(run)
        } catch (_) {
          // se algum ajuste/pendencia referencia, a FK impede - e nesse caso
          // deixar o registro e mais seguro do que forcar
        }
      }
    }
  },
  (app) => {
    // sem volta: era residuo de prova.
  },
)
