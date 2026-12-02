// T2.4 - GET /backend/v1/compositions/usable?family=<familia>
//
// Devolve SOMENTE versoes utilizaveis: homologada + da familia pedida + vigente
// hoje (SPEC-2-002, CA-2-01/02/10; UX-F2-002). Rascunho, inativo e vencido nao
// aparecem - e isso e o criterio da task, nao um detalhe de apresentacao.
//
// Vigencia: comparacao de data civil em America/Sao_Paulo, incluindo inicio e
// fim (SPEC-2-002, contrato comum de execucao). Nao usar UTC cru: as 21h de
// Brasilia o UTC ja virou o dia seguinte, e uma versao venceria um dia antes
// para quem esta no Brasil.
//
// NOME DO ARQUIVO: `compositions_usable.js`. Um arquivo = uma rota, zero
// require ("Invalid module" no runtime do Skip, provado em 01/12/2026).
//
// Cada item devolve o que a tela precisa para mostrar versao/fonte/vigencia E o
// resultado do caso de referencia (UX-F2-002): quem monta a solucao na T2.20
// escolhe a versao vendo o que ela produziu na planilha.

routerAdd(
  'GET',
  '/backend/v1/compositions/usable',
  (e) => {
    const query = e.requestInfo().query || {}
    const family = typeof query.family === 'string' ? query.family.trim() : ''

    if (family && family.length > 120) {
      return e.badRequestError('Familia invalida.')
    }

    // Data civil de hoje em America/Sao_Paulo (UTC-3, sem horario de verao desde
    // 2019). Calculada por deslocamento fixo: o JSVM nao garante Intl completo.
    const agora = new Date()
    const brasilia = new Date(agora.getTime() - 3 * 60 * 60 * 1000)
    const hoje =
      brasilia.getUTCFullYear() +
      '-' +
      String(brasilia.getUTCMonth() + 1).padStart(2, '0') +
      '-' +
      String(brasilia.getUTCDate()).padStart(2, '0')

    // Vigencia em data civil: valid_from/valid_until podem vir como
    // "2026-12-01 00:00:00.000Z"; comparar so os 10 primeiros caracteres.
    let filtro = "status = 'homologado'"
    if (family) {
      filtro += " && family = '" + family.replace(/'/g, "''") + "'"
    }

    let registros = []
    try {
      registros = $app.findRecordsByFilter('composition_versions', filtro, '-version', 200, 0)
    } catch (_) {
      registros = []
    }

    const hojeCivil = hoje
    const utilizaveis = []
    const vencidas = []

    for (const r of registros) {
      // Defesa em profundidade: o filtro do banco pode ser afrouxado por um
      // erro de montagem (e ja foi, na T2.18: bind param devolvendo "Invalid
      // module"). A condicao e reafirmada aqui em JS, onde nao ha duvida.
      if (r.getString('status') !== 'homologado') continue
      if (family && r.getString('family') !== family) continue

      const de = String(r.getString('valid_from') || '').slice(0, 10)
      const ate = String(r.getString('valid_until') || '').slice(0, 10)
      const vigente = de && ate && de <= hojeCivil && hojeCivil <= ate

      if (!vigente) {
        // Fora de vigencia nao e utilizavel, mas o motivo precisa ser dito:
        // "vencida" e diagnostico, ausencia silenciosa vira misterio na tela.
        vencidas.push({
          id: r.id,
          code: r.getString('code'),
          version: r.getInt('version'),
          validFrom: de,
          validUntil: ate,
          reason: !de || !ate ? 'vigencia_incompleta' : de > hojeCivil ? 'ainda_nao_vigente' : 'vencida',
        })
        continue
      }

      let insumos = 0
      let recursos = 0
      try {
        const listaInsumos = JSON.parse(r.getString('inputs') || '[]')
        if (Array.isArray(listaInsumos)) insumos = listaInsumos.length
      } catch (_) {
        insumos = 0
      }
      try {
        const listaRecursos = JSON.parse(r.getString('resources') || '[]')
        if (Array.isArray(listaRecursos)) recursos = listaRecursos.length
      } catch (_) {
        recursos = 0
      }

      // Caso de referencia aprovado desta versao exata (exigido para homologar).
      let referencia = null
      try {
        const casos = $app.findRecordsByFilter(
          'budget_reference_cases',
          "model_code = '" +
            r.getString('code').replace(/'/g, "''") +
            "' && model_version = " +
            r.getInt('version'),
          '-last_run_at',
          1,
          0,
        )
        if (casos.length > 0) {
          referencia = {
            id: casos[0].id,
            label: casos[0].getString('label'),
            status: casos[0].getString('status'),
            lastRunAt: casos[0].getString('last_run_at'),
            origem: casos[0].getString('origem'),
          }
        }
      } catch (_) {
        referencia = null
      }

      utilizaveis.push({
        id: r.id,
        code: r.getString('code'),
        family: r.getString('family'),
        version: r.getInt('version'),
        outputUnit: r.getString('output_unit'),
        source: r.getString('source'),
        fixtureRef: r.getString('fixture_ref'),
        validFrom: de,
        validUntil: ate,
        homologatedAt: r.getString('homologated_at'),
        inputsCount: insumos,
        resourcesCount: recursos,
        referenceCase: referencia,
      })
    }

    return e.json(200, {
      today: hoje,
      family: family || null,
      count: utilizaveis.length,
      items: utilizaveis,
      // Diagnostico honesto: existem homologadas desta familia, mas fora de
      // vigencia. Sem isso a tela mostraria "nenhuma disponivel" sem causa.
      outOfWindow: vencidas,
    })
  },
  $apis.requireAuth(),
)
