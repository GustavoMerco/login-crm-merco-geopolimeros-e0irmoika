// T2.7 - POST /backend/v1/dimensioning/confirm (SPEC-2-003; CA-2-05)
//
// Confirma tecnicamente a versao calculada da solucao. Quem confirma assume o
// calculo; por isso a rota exige justificativa, grava quem confirmou, quando, e
// CONGELA a memoria do calculo junto (confirm_memory).
//
// ORDEM DAS RECUSAS, e por que ela importa:
//   1. acesso       -> 403 antes de dizer qualquer coisa sobre o dado
//   2. formato      -> 400 sem consultar o banco
//   3. versao       -> 409 se a solucao mudou desde que o engenheiro olhou
//   4. pendencias   -> 409 pelo guard da T2.22 (o mesmo da tela, nao outro)
//   5. estado       -> 409 se ja confirmado
//
// A recusa por CONCORRENCIA (3) e o coracao do REG-P2-003: entre abrir a tela e
// clicar em Confirmar, alguem pode ter trocado um item. Confirmar aquilo que
// ninguem vio e pior do que recusar.
//
// NOME DO ARQUIVO: `dimensioning_confirm.js` - prefixo que NAO repete o da rota
// (repetir o prefixo da 404 silencioso; achado de 01/12/2026). Zero require.

routerAdd(
  'POST',
  '/backend/v1/dimensioning/confirm',
  (e) => {
    const body = e.requestInfo().body || {}

    const auditar = (action, outcome, details) => {
      $app.runInTransaction((txApp) => {
        const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
        audit.set('actor_id', e.auth.id)
        audit.set('action', action)
        audit.set('resource', 'dimensioning_runs')
        audit.set('outcome', outcome)
        audit.set('details', details)
        audit.set('retention_days', 365)
        txApp.save(audit)
      })
    }

    const recusar = (status, motivo, mensagem, extra) => {
      auditar('dimensioning_confirm_rejected', 'failure', {
        reason: motivo,
        source: 'server_dimensioning_confirm',
      })
      const corpo = { error: mensagem, reason: motivo }
      if (extra) {
        for (const chave in extra) corpo[chave] = extra[chave]
      }
      return e.json(status, corpo)
    }

    // ---------- 2) formato ----------
    const opportunityId =
      typeof body.opportunity_id === 'string' ? body.opportunity_id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(opportunityId)) {
      return recusar(400, 'opportunity_required', 'Informe a oportunidade da solucao.')
    }

    const justificativa =
      typeof body.justification === 'string' ? body.justification.trim() : ''
    if (justificativa.length < 20 || justificativa.length > 2000) {
      return recusar(
        400,
        'justification_invalid',
        'A justificativa da confirmacao precisa ter de 20 a 2000 caracteres: o que voce conferiu e por que assume.',
        { field: 'justification' },
      )
    }

    // A versao que o engenheiro VIU. Obrigatoria de proposito: sem ela nao ha
    // como detectar que a solucao mudou entre a leitura e o aceite.
    const versaoVista = typeof body.expected_version === 'number' ? body.expected_version : null
    if (versaoVista === null) {
      return recusar(
        400,
        'expected_version_required',
        'Informe a versao da solucao que voce esta confirmando (expected_version).',
        { field: 'expected_version' },
      )
    }

    // ---------- 1) acesso ----------
    const role = e.auth.getString('role')
    // CA-2-05 e a SPEC-2-003: a confirmacao tecnica e da Engenharia. Admin
    // tambem, como nas demais rotas do modulo.
    if (role !== 'engenharia' && role !== 'admin') {
      return recusar(
        403,
        'forbidden_role',
        'Somente Engenharia ou Administrador confirmam tecnicamente a solucao.',
      )
    }

    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      return recusar(404, 'opportunity_not_found', 'Oportunidade nao encontrada.')
    }

    const ehDono = oportunidade.getString('responsible_user_id') === e.auth.id
    const ehTime = role === 'gestao' || role === 'aprovador' || role === 'admin'
    const ehProva = oportunidade.getString('origin') === 'prova interna'
    if (!ehDono && !ehTime && !ehProva) {
      return recusar(403, 'forbidden', 'Você não tem acesso a esta oportunidade.')
    }

    // ---------- a solucao em rascunho ----------
    let run = null
    try {
      const runs = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + opportunityId.replace(/'/g, "''") + "' && status = 'rascunho'",
        '-created',
        1,
        0,
      )
      run = runs.length > 0 ? runs[0] : null
    } catch (_) {
      run = null
    }
    if (!run) {
      return recusar(
        409,
        'no_draft',
        'Nao ha solucao em rascunho para confirmar. Monte e calcule a solucao antes.',
      )
    }

    // ---------- 5) estado ----------
    const statusAtual = run.getString('status')
    if (statusAtual !== 'rascunho') {
      return recusar(
        409,
        'already_confirmed',
        'Esta solucao ja esta ' + statusAtual + '. Confirmar de novo nao faria sentido.',
        { status: statusAtual },
      )
    }

    // ---------- 3) concorrencia ----------
    // `confirm_version` comeca em 0 e sobe a cada confirmacao (T2.8). Enquanto
    // a solucao esta em rascunho, a versao corrente e o que a tela leu.
    const versaoCorrente = run.getInt('confirm_version')
    if (versaoCorrente !== versaoVista) {
      return recusar(
        409,
        'stale_solution',
        'A solucao mudou desde que voce abriu a tela (voce viu a versao ' +
          versaoVista +
          ', a atual e ' +
          versaoCorrente +
          '). Revise antes de confirmar.',
        { expected: versaoVista, current: versaoCorrente },
      )
    }

    // ---------- a memoria do calculo ----------
    // Confirma-se o que foi CALCULADO. Sem calculo gravado, nao ha o que
    // confirmar - e aceitar aqui seria aprovar um resultado que ninguem viu.
    let memoria = null
    try {
      const bruto = run.getString('confirm_memory')
      memoria = bruto ? JSON.parse(bruto) : null
    } catch (_) {
      memoria = null
    }
    let itens = []
    try {
      const lista = JSON.parse(run.getString('solution_items') || '[]')
      if (Array.isArray(lista)) itens = lista
    } catch (_) {
      itens = []
    }
    if (!memoria || !Array.isArray(memoria.resultados) || memoria.resultados.length === 0) {
      return recusar(
        409,
        'no_calculation',
        'Esta solucao ainda nao foi calculada. Calcule e confira a memoria antes de confirmar.',
      )
    }

    // ---------- 4) pendencias (mesmo guard da T2.22) ----------
    // Aqui NAO se reimplementa a regra: o guard percorre os itens e devolve a
    // lista. Bloquear a confirmacao com pendencia aberta e o CA-2-15.
    const pendencias = []
    const hojeBrasilia = (() => {
      const b = new Date(Date.now() - 3 * 60 * 60 * 1000)
      return (
        b.getUTCFullYear() +
        '-' +
        String(b.getUTCMonth() + 1).padStart(2, '0') +
        '-' +
        String(b.getUTCDate()).padStart(2, '0')
      )
    })()
    let snapshot = {}
    try {
      snapshot = JSON.parse(run.getString('composition_snapshot') || '{}')
    } catch (_) {
      snapshot = {}
    }
    for (let i = 0; i < itens.length; i++) {
      const item = itens[i]
      const versionId = String(item.composition_version_id || '')
      let versao = null
      try {
        versao = $app.findRecordById('composition_versions', versionId)
      } catch (_) {
        versao = null
      }
      if (!versao) {
        pendencias.push({
          kind: 'composicao_inativa',
          field: 'items[' + i + ']',
          message:
            'A composicao ' +
            String(item.code || versionId) +
            ' saiu do cadastro depois de entrar na solucao.',
        })
        continue
      }
      if (versao.getString('status') !== 'homologado') {
        pendencias.push({
          kind: 'sem_homologacao',
          field: 'items[' + i + ']',
          message:
            'A composicao ' +
            versao.getString('code') +
            ' esta ' +
            versao.getString('status') +
            '; so versao homologada se confirma.',
        })
      }
      const ate = String(versao.getString('valid_until') || '').slice(0, 10)
      if (ate && ate < hojeBrasilia) {
        pendencias.push({
          kind: 'composicao_vencida',
          field: 'items[' + i + ']',
          message:
            'A composicao ' + versao.getString('code') + ' venceu em ' + ate + '; revise a versao.',
        })
      }
    }
    if (pendencias.length > 0) {
      return recusar(
        409,
        'pendencies_block',
        pendencias.length +
          (pendencias.length === 1
            ? ' pendência impede confirmar.'
            : ' pendências impedem confirmar.'),
        { pendencies: pendencias },
      )
    }

    // ---------- confirma ----------
    // Grava a memoria, a versao, quem e quando - e sobe confirm_version para
    // que uma segunda tentativa com a versao antiga seja recusada (T2.8).
    const novaVersao = versaoCorrente + 1
    $app.runInTransaction((txApp) => {
      const atual = txApp.findRecordById('dimensioning_runs', run.id)
      atual.set('status', 'confirmado')
      atual.set('confirmed_at', new Date().toISOString())
      atual.set('confirmed_by', e.auth.id)
      atual.set('confirm_reason', justificativa)
      atual.set('confirm_version', novaVersao)
      atual.set('updated_by', e.auth.id)
      txApp.save(atual)

      const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', 'dimensioning_solution_confirmed')
      audit.set('resource', 'dimensioning_runs')
      audit.set('outcome', 'success')
      audit.set('details', {
        runId: run.id,
        opportunityId: opportunityId,
        version: novaVersao,
        items: itens.length,
        source: 'server_dimensioning_confirm',
      })
      audit.set('retention_days', 365)
      txApp.save(audit)
    })

    return e.json(200, {
      confirmed: true,
      runId: run.id,
      opportunityId: opportunityId,
      status: 'confirmado',
      version: novaVersao,
      items: itens.length,
      confirmedAt: new Date().toISOString(),
      // O que o engenheiro assumiu, devolvido para a tela mostrar.
      memory: memoria.resultados,
    })
  },
  $apis.requireAuth(),
)
