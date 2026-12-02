// T2.22 - LIMPEZA DA MASSA SINTETICA DA 0066 (SPEC-2-008).
//
// A massa criada pela 0066 provou o caso vermelho na tela. Ela NAO pode
// sobreviver ao aceite: familia `sintetica-t222` e dado de teste, e deixar
// fixture no catalogo polui a Biblioteca e a busca da Engenharia.
//
// Remove, nesta ordem (a ordem importa: a composicao aponta para o item):
//   1. as composicoes SINT-T222-*
//   2. os itens de catalogo que so existiam para elas
//   3. a solucao da oportunidade de teste volta para a composicao original
//
// Idempotente: se ja foi limpo, nao faz nada e nao quebra.
migrate(
  (app) => {
    // 1) composicoes sinteticas
    const codigos = ['SINT-T222-VENCIDA', 'SINT-T222-SEM-PARAM']
    for (let i = 0; i < codigos.length; i++) {
      try {
        const registro = app.findFirstRecordByData('composition_versions', 'code', codigos[i])
        app.delete(registro)
      } catch (_) {
        // ja removida
      }
    }

    // 2) itens de catalogo que existiam so para elas
    const nomes = [
      'SINT-T222 item da composicao vencida',
      'SINT-T222 item da composicao com parametro obrigatorio',
    ]
    for (let i = 0; i < nomes.length; i++) {
      try {
        const registro = app.findFirstRecordByData('catalog_items', 'name', nomes[i])
        app.delete(registro)
      } catch (_) {
        // ja removido
      }
    }

    // 3) devolve a solucao da oportunidade de teste ao estado anterior.
    //    A T2.22 trocou a familia para montar o caso vermelho; sem isso a
    //    oportunidade fica apontando para uma familia que nao existe mais.
    let run = null
    try {
      const runs = app.findRecordsByFilter('dimensioning_runs', "family = 'sintetica-t222'", '', 20, 0)
      if (runs.length > 0) run = runs[0]
    } catch (_) {
      run = null
    }
    if (run) {
      // volta para a composicao real que a oportunidade usava
      let original = null
      try {
        original = app.findFirstRecordByData('composition_versions', 'code', 'COMP-TESTE-01')
      } catch (_) {
        original = null
      }
      if (original) {
        const itens = [
          {
            order: 1,
            composition_version_id: original.id,
            code: original.getString('code'),
            version: original.getInt('version'),
            family: original.getString('family'),
            output_unit: original.getString('output_unit'),
            justification: 'Preparo de superficie antes da resina',
            quantity: '1000',
            quantity_unit: original.getString('output_unit'),
          },
        ]
        run.set('family', original.getString('family'))
        run.set('solution_items', JSON.stringify(itens))
        const snap = {}
        snap[original.id] = {
          code: original.getString('code'),
          version: original.getInt('version'),
          family: original.getString('family'),
          status: original.getString('status'),
          outputUnit: original.getString('output_unit'),
          source: original.getString('source'),
          fixtureRef: original.getString('fixture_ref'),
          precision: original.getString('precision'),
          rounding: original.getString('rounding'),
          tolerance: original.getString('tolerance'),
          validFrom: original.getString('valid_from'),
          validUntil: original.getString('valid_until'),
          inputs: original.getString('inputs'),
          resources: original.getString('resources'),
          formulaAst: original.getString('formula_ast'),
          homologatedAt: original.getString('homologated_at'),
        }
        run.set('composition_snapshot', JSON.stringify(snap))
        app.save(run)
      } else {
        // sem a original: deixa a solucao vazia, que e honesto (pendencia
        // de "solucao sem composicao" aparece para a Engenharia)
        run.set('solution_items', '[]')
        run.set('composition_snapshot', '{}')
        app.save(run)
      }
    }

    // 4) fecha o rastreio das pendencias da massa (nao apaga: o historico de
    //    abertura/fechamento e evidencia do CA-2-15 e vale preservar).
    try {
      const abertas = app.findRecordsByFilter(
        'dimensioning_pendencies',
        "closed_at = '' && (field = 'area' || field = 'profundidade')",
        '',
        100,
        0,
      )
      for (let i = 0; i < abertas.length; i++) {
        abertas[i].set('closed_at', new Date().toISOString())
        app.save(abertas[i])
      }
    } catch (_) {
      // colecao ausente: nada a fechar
    }
  },
  (app) => {
    // Reversao: nao recria a massa (dado de teste nao volta sozinho). A 0066
    // e' quem a cria, se alguem quiser repetir a prova.
    void app
  },
)
