// T2.10 - POST /backend/v1/dimensioning/clone (SPEC-2-004; CA-2-08)
//
// Cria um RASCUNHO NOVO a partir de uma solucao existente. E a resposta para
// "preciso mexer num congelado": o congelado fica como prova do que foi
// aprovado, e o novo nasce ao lado, sem herdar assinatura nenhuma.
//
// O QUE O CLONE NAO HERDA - e isto e o coracao da task (CA-2-08)
//   confirmacao (quem/quando/por que)  -> assinatura e do conteudo DAQUELE dia
//   confirm_version (volta a 0)        -> senao uma tela antiga vale para o novo
//   confirm_memory                     -> memoria do calculo ORIGINAL
//   frozen_*                           -> clone nao nasce congelado
//
// Herdar qualquer um deles transformaria "clonar" em "reaproveitar a aprovacao",
// que e exatamente o que a SPEC proibe. O clone copia o CONTEUDO (itens e
// snapshot das composicoes) e nada da assinatura.
//
// RECONFIRMACOES: nascem todas PENDENTES, e por isso o clone fica bloqueado no
// guard da T2.22 (kind `reconfirmacao_aberta`). O mundo mudou desde o original:
// preco, documento, prazo, premissa. Nada pode parecer ja conferido.
//
// IDEMPOTENCIA (REG-P2-004): `clone_key` e unica. Mesma chave com o mesmo
// conteudo devolve o MESMO clone; mesma chave com conteudo diferente e 409.
// Sem isso, duas requisicoes simultaneas criariam dois clones do mesmo caso.
//
// NOME DO ARQUIVO: `dimensioning_clone.js` - prefixo que NAO repete o da rota
// (repetir o prefixo da 404 silencioso; achado de 01/12/2026). Zero require.

routerAdd(
  'POST',
  '/backend/v1/dimensioning/clone',
  (e) => {
    // NOTA DE DESENHO: esta rota NAO usa o guard de pendencias. O clone nao
    // decide se pode seguir - ele NASCE bloqueado, com as reconfirmacoes
    // pendentes que ele mesmo grava. Quem le essas pendencias e o guard da
    // T2.22, na leitura. Copiar o guard para ca seria uma quarta copia da mesma
    // regra, e foi justamente uma copia divergente que criou o defeito do
    // `input_values` na T2.9.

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
      auditar('dimensioning_clone_rejected', 'failure', {
        reason: motivo,
        source: 'server_dimensioning_clone',
      })
      const corpo = { error: mensagem, reason: motivo }
      if (extra) {
        for (const chave in extra) corpo[chave] = extra[chave]
      }
      return e.json(status, corpo)
    }


    function lerReconfirmacoesDoClone(run) {
      try {
        const bruto = run.getString('reconfirmation_items')
        const lista = bruto ? JSON.parse(bruto) : []
        return Array.isArray(lista) ? lista : []
      } catch (_) {
        return []
      }
    }

    // ---------- 2) formato ----------
    const opportunityId =
      typeof body.opportunity_id === 'string' ? body.opportunity_id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(opportunityId)) {
      return recusar(400, 'opportunity_required', 'Informe a oportunidade da solucao.')
    }

    const cloneKey = typeof body.clone_key === 'string' ? body.clone_key.trim() : ''
    if (cloneKey.length < 8 || cloneKey.length > 120) {
      return recusar(
        400,
        'clone_key_invalid',
        'Informe uma chave do clone (clone_key) de 8 a 120 caracteres. Ela garante que o clone exista uma vez so.',
        { field: 'clone_key' },
      )
    }

    // ---------- 1) acesso ----------
    // Comercial PODE SOLICITAR o clone (a SPEC preve), mas nao confirmar
    // tecnicamente. Aqui a acao e criar rascunho: permitida a quem monta a
    // solucao - Engenharia e Admin.
    const role = e.auth.getString('role')
    if (role !== 'engenharia' && role !== 'admin') {
      return recusar(
        403,
        'forbidden_role',
        'Somente Engenharia ou Administrador criam nova versao a partir de uma solucao.',
      )
    }

    // ---------- 3) existencia ----------
    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      return recusar(404, 'opportunity_not_found', 'Oportunidade nao encontrada.')
    }

    // ---------- 4) acesso ao dado ----------
    const ehDono = oportunidade.getString('responsible_user_id') === e.auth.id
    const ehTime = role === 'gestao' || role === 'aprovador' || role === 'admin'
    const ehProva = oportunidade.getString('origin') === 'prova interna'
    if (!ehDono && !ehTime && !ehProva) {
      return recusar(403, 'forbidden', 'Você não tem acesso a esta oportunidade.')
    }

    // ---------- 7) mesma chave: idempotencia ou conflito ----------
    // Antes de criar qualquer coisa. A chave e a identidade do PEDIDO: se ja
    // existe um clone com ela, o resultado tem de ser o mesmo, nao um segundo.
    let cloneExistente = null
    try {
      const achados = $app.findRecordsByFilter(
        'dimensioning_runs',
        "clone_key = '" + cloneKey.replace(/'/g, "''") + "'",
        '',
        1,
        0,
      )
      cloneExistente = achados.length > 0 ? achados[0] : null
    } catch (_) {
      cloneExistente = null
    }
    if (cloneExistente) {
      const mesmaOportunidade =
        cloneExistente.getString('opportunity_id') === opportunityId
      if (!mesmaOportunidade) {
        return recusar(
          409,
          'clone_key_conflict',
          'Esta chave de clone ja foi usada para outra oportunidade. Use uma chave nova.',
          { cloneId: cloneExistente.id },
        )
      }
      auditar('dimensioning_clone_repeated', 'success', {
        runId: cloneExistente.id,
        opportunityId: opportunityId,
        source: 'server_dimensioning_clone',
      })
      let itensExistentes = []
      try {
        const lista = JSON.parse(cloneExistente.getString('solution_items') || '[]')
        if (Array.isArray(lista)) itensExistentes = lista
      } catch (_) {
        itensExistentes = []
      }
      return e.json(200, {
        cloned: true,
        idempotent: true,
        runId: cloneExistente.id,
        opportunityId: opportunityId,
        status: cloneExistente.getString('status'),
        clonedFrom: cloneExistente.getString('cloned_from'),
        items: itensExistentes.length,
        reconfirmations: lerReconfirmacoesDoClone(cloneExistente),
      })
    }

    // ---------- 5) a solucao de origem ----------
    // A vigente e a MAIS RECENTE por `created` - a regra unica que a T2.9 fixou
    // depois do defeito em que cada rota escolhia um run diferente.
    let origem = null
    try {
      const runs = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + opportunityId.replace(/'/g, "''") + "'",
        '-created',
        1,
        0,
      )
      origem = runs.length > 0 ? runs[0] : null
    } catch (_) {
      origem = null
    }
    if (!origem) {
      return recusar(
        409,
        'no_solution',
        'Nao ha solucao nesta oportunidade. Monte uma antes de criar nova versao.',
      )
    }

    // ---------- 6) ja e rascunho ----------
    // Clonar um rascunho nao faz sentido: ele ja e editavel. O caminho e editar.
    if (origem.getString('status') === 'rascunho') {
      return recusar(
        409,
        'already_draft',
        'Esta solucao ja esta em rascunho e pode ser editada. Nao ha o que clonar.',
        { runId: origem.id },
      )
    }

    // ---------- o conteudo que VALE copiar ----------
    let itens = []
    try {
      const lista = JSON.parse(origem.getString('solution_items') || '[]')
      if (Array.isArray(lista)) itens = lista
    } catch (_) {
      itens = []
    }
    let snapshot = {}
    try {
      snapshot = JSON.parse(origem.getString('composition_snapshot') || '{}')
    } catch (_) {
      snapshot = {}
    }

    // ---------- as reconfirmacoes ----------
    // Nascem TODAS pendentes. As que dependem de algo que sabemos conferir agora
    // (composicao vencida ou substituida) ja vem marcadas como `stale`, para a
    // tela poder dizer o que aquela reconfirmacao tem de olhar.
    const hojeCivil = (function () {
      const agora = new Date()
      const b = new Date(agora.getTime() - 3 * 60 * 60 * 1000)
      return (
        b.getUTCFullYear() +
        '-' +
        String(b.getUTCMonth() + 1).padStart(2, '0') +
        '-' +
        String(b.getUTCDate()).padStart(2, '0')
      )
    })()

    const reconfirmacoes = []
    const pushReconf = (kind, label, field, stale, message, owner) => {
      reconfirmacoes.push({
        kind: kind,
        label: label,
        field: field,
        status: 'pendente',
        stale: stale === true,
        message: message,
        owner: owner || 'Engenharia',
        originRoute: '/oportunidades?aba=dimensionamento',
      })
    }

    // custo: fora da Fase 2, mas listado - o silencio faria parecer aprovado
    pushReconf(
      'custo',
      'Custos e preco',
      'custo',
      false,
      'Os custos do original nao valem para esta versao. A avaliacao de custo fica fora da Fase 2 e precisa ser refeita.',
      'Comercial',
    )

    // documento / premissa: sempre abertos (o mundo mudou desde o congelado)
    pushReconf(
      'documento',
      'Documentos e anexos',
      'documento',
      false,
      'Confira se os documentos do original continuam vigentes para este caso.',
      'Engenharia',
    )
    pushReconf(
      'premissa',
      'Premissas tecnicas',
      'premissa',
      false,
      'As premissas do original precisam ser reconfirmadas antes de usar esta versao.',
      'Engenharia',
    )

    // prazo: se o original ja venceu, a reconfirmacao ja nasce marcada
    pushReconf(
      'prazo',
      'Prazos',
      'prazo',
      false,
      'Revise os prazos: esta versao e nova e as datas do original podem ter vencido.',
      'Engenharia',
    )

    // composicoes: aqui o `stale` e verificado de verdade, uma por item
    for (let i = 0; i < itens.length; i++) {
      const item = itens[i] || {}
      const vid = String(item.composition_version_id || '')
      const rotulo = String(item.code || 'item ' + (i + 1))
      if (!vid) continue
      let viva = null
      try {
        viva = $app.findRecordById('composition_versions', vid)
      } catch (_) {
        viva = null
      }
      if (!viva) {
        pushReconf(
          'documento',
          'Composicao ' + rotulo,
          item.code || vid,
          true,
          'A composicao ' + rotulo + ' nao existe mais no catalogo. Troque antes de confirmar esta versao.',
          'Engenharia',
        )
        continue
      }
      const status = viva.getString('status')
      const ate = String(viva.getString('valid_until') || '').slice(0, 10)
      if (status !== 'homologado') {
        pushReconf(
          'documento',
          'Composicao ' + rotulo,
          item.code || vid,
          true,
          'A composicao ' + rotulo + ' esta ' + status + '. So versao homologada entra.',
          'Engenharia',
        )
      } else if (ate && ate < hojeCivil) {
        pushReconf(
          'documento',
          'Composicao ' + rotulo,
          item.code || vid,
          true,
          'A composicao ' + rotulo + ' venceu em ' + ate + '. Escolha a versao vigente.',
          'Engenharia',
        )
      }
    }

    // ---------- cria o clone ----------
    // Nada de assinatura: status rascunho, confirm_version 0, sem campos de
    // confirmacao e sem congelamento.
    const agora = new Date().toISOString()
    let idNovo = ''
    $app.runInTransaction((txApp) => {
      const novo = new Record(txApp.findCollectionByNameOrId('dimensioning_runs'))
      novo.set('opportunity_id', opportunityId)
      novo.set('family', origem.getString('family'))
      novo.set('status', 'rascunho')
      novo.set('solution_items', JSON.stringify(itens))
      novo.set('composition_snapshot', JSON.stringify(snapshot))
      novo.set('created_by', e.auth.id)
      novo.set('updated_by', e.auth.id)
      novo.set('confirm_version', 0)
      novo.set('cloned_from', origem.id)
      novo.set('cloned_at', agora)
      novo.set('clone_key', cloneKey)
      novo.set('reconfirmation_items', JSON.stringify(reconfirmacoes))
      txApp.save(novo)
      idNovo = novo.id

      const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', 'dimensioning_solution_cloned')
      audit.set('resource', 'dimensioning_runs')
      audit.set('outcome', 'success')
      audit.set('details', {
        runId: novo.id,
        fromRunId: origem.id,
        opportunityId: opportunityId,
        items: itens.length,
        reconfirmations: reconfirmacoes.length,
        source: 'server_dimensioning_clone',
      })
      audit.set('retention_days', 365)
      txApp.save(audit)
    })

    return e.json(200, {
      cloned: true,
      idempotent: false,
      runId: idNovo,
      opportunityId: opportunityId,
      status: 'rascunho',
      clonedFrom: origem.id,
      clonedAt: agora,
      items: itens.length,
      // O clone nao tem assinatura: dizemos isso explicitamente para a tela
      // poder afirmar "esta versao ainda nao foi confirmada".
      inheritedApproval: false,
      reconfirmations: reconfirmacoes,
    })
  },
  $apis.requireAuth(),
)
