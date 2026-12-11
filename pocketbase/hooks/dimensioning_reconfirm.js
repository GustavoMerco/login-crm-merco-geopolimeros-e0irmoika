// T2.10 - POST /backend/v1/dimensioning/reconfirm (SPEC-2-004; CA-2-08)
//
// Marca UMA reconfirmacao do clone como conferida, com autor, data e FONTE NOVA.
//
// POR QUE FONTE NOVA E OBRIGATORIA
// A SPEC diz: "Reconfirmacao demanda autor/data e fonte nova valida". Nao e
// burocracia. "Eu conferi" nao e informacao: daqui a seis meses ninguem sabe o
// que foi conferido nem contra o que. A fonte e a prova - o documento novo, a
// norma revisada, a data acertada com o cliente.
//
// Se bastasse marcar um checkbox, o clone viraria o mesmo problema do original:
// um estado "conferido" que ninguem consegue auditar.
//
// DUAS COISAS QUE **NAO** SE RECONFIRMAM AQUI:
//
//   1. `custo` - a SPEC e explicita: custo permanece bloqueado ate a fase de
//      preco. Marcar custo como conferido na Fase 2 seria inventar uma avaliacao
//      que nao existe. Ele fica visivel na lista, marcado "fora da Fase 2", e
//      NAO bloqueia o fluxo tecnico - nao se pode bloquear para sempre algo que
//      esta fora do escopo desta fase.
//
//   2. item `stale` - a coisa que precisa mudar (composicao vencida ou nao
//      homologada) nao se "reconfirma": ela se CORRIGE. Aceitar a confirmacao
//      aqui seria transformar "esta errado" em "esta conferido".
//
// NOME DO ARQUIVO: `dimensioning_reconfirm.js` - prefixo que NAO repete o da
// rota (repetir o prefixo da 404 silencioso; achado de 01/12/2026). Zero require.

routerAdd(
  'POST',
  '/backend/v1/dimensioning/reconfirm',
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
      auditar('dimensioning_reconfirm_rejected', 'failure', {
        reason: motivo,
        source: 'server_dimensioning_reconfirm',
      })
      const corpo = { error: mensagem, reason: motivo }
      if (extra) {
        for (const chave in extra) corpo[chave] = extra[chave]
      }
      return e.json(status, corpo)
    }

    const lerReconfirmacoes = (run) => {
      try {
        const bruto = run.getString('reconfirmation_items')
        const lista = bruto ? JSON.parse(bruto) : []
        return Array.isArray(lista) ? lista : []
      } catch (_) {
        return []
      }
    }

    // Quantos itens AINDA bloqueiam. `custo` nao conta: a SPEC o mantem fora da
    // Fase 2, e bloquear para sempre algo fora do escopo desta fase travaria o
    // fluxo tecnico por um item que ninguem pode resolver ainda.
    const contarBloqueantes = (lista) => {
      let n = 0
      const itens = Array.isArray(lista) ? lista : []
      for (let i = 0; i < itens.length; i++) {
        const r = itens[i] || {}
        if (String(r.kind) === 'custo') continue
        if (String(r.status) === 'conferido') continue
        n++
      }
      return n
    }

    // ---------- 2) formato ----------
    const opportunityId = typeof body.opportunity_id === 'string' ? body.opportunity_id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(opportunityId)) {
      return recusar(400, 'opportunity_required', 'Informe a oportunidade da solucao.')
    }

    const campo = typeof body.field === 'string' ? body.field.trim() : ''
    if (!campo) {
      return recusar(400, 'field_required', 'Informe qual reconfirmacao voce esta conferindo.', {
        field: 'field',
      })
    }

    // A FONTE e o que transforma "conferi" em prova. Exigida de verdade.
    const fonte = typeof body.source === 'string' ? body.source.trim() : ''
    if (fonte.length < 10 || fonte.length > 500) {
      return recusar(
        400,
        'source_invalid',
        'Informe a fonte da reconfirmacao (10 a 500 caracteres): o documento, a norma ou a data que comprova. "Conferi" sozinho nao permite auditar depois.',
        { field: 'source' },
      )
    }

    // ---------- 1) acesso ----------
    // Reconfirmar e ato tecnico: Engenharia ou Admin. Comercial pode SOLICITAR o
    // clone, mas quem responde por documento/prazo/premissa e a engenharia.
    const role = e.auth.getString('role')
    if (role !== 'engenharia' && role !== 'admin') {
      return recusar(
        403,
        'forbidden_role',
        'Somente Engenharia ou Administrador reconfirmam os itens desta versao.',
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

    // ---------- a solucao vigente ----------
    // A MAIS RECENTE por `created` - a regra unica que a T2.9 fixou depois do
    // defeito em que cada rota escolhia um run diferente.
    let run = null
    try {
      const runs = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + opportunityId.replace(/'/g, "''") + "'",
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
        'no_solution',
        'Nao ha solucao nesta oportunidade. Monte uma antes de reconfirmar.',
      )
    }

    const reconfirmacoes = lerReconfirmacoes(run)
    if (reconfirmacoes.length === 0) {
      return recusar(
        409,
        'no_reconfirmations',
        'Esta solucao nao tem reconfirmacoes: ela nao nasceu de outra versao.',
        { runId: run.id },
      )
    }

    // ---------- o item ----------
    let indice = -1
    for (let i = 0; i < reconfirmacoes.length; i++) {
      const r = reconfirmacoes[i] || {}
      if (String(r.field) === campo) {
        indice = i
        break
      }
    }
    if (indice === -1) {
      return recusar(404, 'item_not_found', 'Esta reconfirmacao nao existe nesta versao.', {
        field: campo,
      })
    }

    const item = reconfirmacoes[indice]

    // ---------- custo: fora da Fase 2 ----------
    if (String(item.kind) === 'custo') {
      return recusar(
        409,
        'out_of_phase',
        'Custos e preco ficam fora da Fase 2: nao ha o que conferir aqui ainda. Este item continua pendente e visivel ate a fase de preco.',
        { field: campo },
      )
    }

    // ---------- item que precisa ser corrigido, nao reconfirmado ----------
    if (item.stale === true) {
      return recusar(
        409,
        'stale_item',
        'Este item aponta algo desatualizado (composicao vencida, nao homologada ou inexistente). Corrija a origem antes de reconfirmar: marcar como conferido transformaria "esta errado" em "esta ok".',
        { field: campo },
      )
    }

    // ---------- idempotencia ----------
    // Duas tentativas da mesma acao devolvem o mesmo resultado. Regravar por
    // cima trocaria autor e data de quem realmente conferiu.
    if (String(item.status) === 'conferido') {
      auditar('dimensioning_reconfirm_repeated', 'success', {
        runId: run.id,
        opportunityId: opportunityId,
        field: campo,
        source: 'server_dimensioning_reconfirm',
      })
      return e.json(200, {
        reconfirmed: true,
        idempotent: true,
        runId: run.id,
        opportunityId: opportunityId,
        field: campo,
        status: 'conferido',
        confirmedBy: item.confirmedBy || '',
        confirmedAt: item.confirmedAt || '',
        source: item.source || '',
        reconfirmations: reconfirmacoes,
        pendingBlocking: contarBloqueantes(reconfirmacoes),
      })
    }

    // ---------- registra ----------
    const agora = new Date().toISOString()
    reconfirmacoes[indice] = {
      kind: item.kind,
      label: item.label,
      field: item.field,
      status: 'conferido',
      stale: false,
      message: item.message,
      owner: item.owner,
      originRoute: item.originRoute,
      // autor, data e fonte: o que a SPEC exige para a reconfirmacao valer
      confirmedBy: e.auth.id,
      confirmedAt: agora,
      source: fonte,
    }

    $app.runInTransaction((txApp) => {
      const atual = txApp.findRecordById('dimensioning_runs', run.id)
      atual.set('reconfirmation_items', JSON.stringify(reconfirmacoes))
      atual.set('updated_by', e.auth.id)
      txApp.save(atual)

      const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', 'dimensioning_reconfirmation_confirmed')
      audit.set('resource', 'dimensioning_runs')
      audit.set('outcome', 'success')
      audit.set('details', {
        runId: run.id,
        opportunityId: opportunityId,
        field: campo,
        kind: item.kind,
        source: fonte,
        source_: 'server_dimensioning_reconfirm',
      })
      audit.set('retention_days', 365)
      txApp.save(audit)
    })

    return e.json(200, {
      reconfirmed: true,
      idempotent: false,
      runId: run.id,
      opportunityId: opportunityId,
      field: campo,
      status: 'conferido',
      confirmedBy: e.auth.id,
      confirmedAt: agora,
      source: fonte,
      reconfirmations: reconfirmacoes,
      // Quantos AINDA bloqueiam: a tela mostra "2 de 4" sem calcular nada.
      pendingBlocking: contarBloqueantes(reconfirmacoes),
    })
  },
  $apis.requireAuth(),
)
