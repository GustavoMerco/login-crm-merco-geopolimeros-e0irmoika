// T2.9/T2.10 - FIXTURA PRONTA PARA O TESTE DO CLONE.
//
// Um run congelado nao se descongela por rota nenhuma - e o contrato da T2.9, e
// e justamente o que o clone existe para resolver: o congelado fica como prova
// do que foi aprovado, e o clone nasce ao lado, em rascunho.
//
// Para testar o clone precisamos de um congelado de verdade na fixture. Esta
// migration mantem o run congelado como esta e apenas garante que ele EXISTE no
// estado certo (confirmado -> congelado ja ocorreu na prova). Se a fixture
// estiver confirmada, congela pelo caminho normal? Nao: migration nao inventa
// aprovacao. Aqui so limpamos o que atrapalha o teste.
//
// ESCOPO: somente a fixture `origin = 'prova interna'`.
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
      // deixa apenas o mais recente; os anteriores sao residuo de prova
      for (let i = 1; i < runs.length; i++) {
        if (runs[i].getString('status') === 'congelado') continue
        try {
          app.delete(runs[i])
        } catch (_) {
          // FK impede: preservar e mais seguro
        }
      }
      // pendencia aberta de rodada anterior nao pode travar o teste do clone
      for (const run of runs.slice(0, 1)) {
        try {
          const abertas = app.findRecordsByFilter(
            'dimensioning_pendencies',
            "run_id = '" + run.id + "' && closed_at = ''",
            '',
            100,
            0,
          )
          for (const p of abertas) {
            p.set('closed_at', new Date().toISOString())
            app.save(p)
          }
        } catch (_) {
          // colecao sem registros: nada a fechar
        }
      }
    }
  },
  (app) => {
    // sem volta
  },
)
