// T2.20 - POST /backend/v1/dimensioning-solutions
//
// Grava a solucao tecnica da oportunidade como conjunto ORDENADO de itens
// (composicao + versao + justificativa de selecao). SPEC-2-008, CA-2-14.
//
// O QUE ESTA ROTA NAO FAZ (recorte da T2.20):
//   - nao calcula (T2.21/T2.6); nao consolida recursos; nao abre o gate.
//   - nao confirma nem congela (T2.7/T2.9). Grava SEMPRE em `rascunho`.
//
// REGRAS DE SELECAO (o que o servidor decide, nao a tela):
//   - so versao UTILIZAVEL entra: homologada e vigente hoje em data civil de
//     America/Sao_Paulo. Rascunho, inativo e vencido nao se montam.
//   - todos os itens da MESMA familia; familia diferente e 409 com o item.
//   - justificativa de 10 a 1000 caracteres por item, sem ela a escolha nao e
//     rastreavel e o CA-2-14 nao e atendido.
//   - sem repetir a mesma versao duas vezes (uma linha por composicao).
//   - a ordem enviada e a ordem que vale (a proposta segue a sequencia de
//     execucao, nao a ordem de cadastro).
//   - versao inativa/vencida ENTRE a leitura e a gravacao e recusada aqui: a
//     lista que a tela mostra pode estar velha.
//
// NOME DO ARQUIVO: `dimensioning_solution_save.js`. Zero require.

routerAdd(
  'POST',
  '/backend/v1/dimensioning-solutions',
  (e) => {
    const body = e.requestInfo().body || {}

    const auditar = (txApp, action, outcome, details) => {
      const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', action)
      audit.set('resource', 'dimensioning_runs')
      audit.set('outcome', outcome)
      audit.set('details', details)
      audit.set('retention_days', 365)
      txApp.save(audit)
    }

    const recusar = (status, motivo, mensagem, extra) => {
      $app.runInTransaction((txApp) => {
        auditar(txApp, 'dimensioning_save_rejected', 'failure', {
          reason: motivo,
          source: 'server_dimensioning_save',
        })
      })
      const corpo = { error: mensagem, reason: motivo }
      if (extra) {
        for (const chave in extra) corpo[chave] = extra[chave]
      }
      return e.json(status, corpo)
    }

    // ---------- 1) acesso a oportunidade ----------
    const opportunityId =
      typeof body.opportunity_id === 'string' ? body.opportunity_id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(opportunityId)) {
      return recusar(400, 'opportunity_required', 'Informe a oportunidade da solucao.')
    }

    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      return recusar(404, 'opportunity_not_found', 'Oportunidade nao encontrada.')
    }

    const role = e.auth.getString('role')
    const ehTime = role === 'gestao' || role === 'aprovador' || role === 'admin'
    const ehDono = oportunidade.getString('responsible_user_id') === e.auth.id
    if (!ehDono && !ehTime) {
      return recusar(403, 'forbidden', 'Voce nao tem acesso a esta oportunidade.')
    }

    // Quem monta a solucao e a Engenharia (e Admin). Comercial le, nao monta.
    // CA-2-14 fala de Engenharia; ler ja esta coberto pela rota de leitura.
    if (role !== 'engenharia' && role !== 'admin') {
      return recusar(
        403,
        'forbidden_role',
        'Somente Engenharia ou Administrador montam a solucao tecnica.',
      )
    }

    // ---------- 2) forma dos itens ----------
    const itensEntrada = Array.isArray(body.items) ? body.items : null
    if (!itensEntrada || itensEntrada.length === 0) {
      return recusar(400, 'items_required', 'Adicione pelo menos uma composicao a solucao.')
    }
    if (itensEntrada.length > 50) {
      return recusar(400, 'too_many_items', 'A solucao aceita no maximo 50 itens.')
    }

    const familia = typeof body.family === 'string' ? body.family.trim() : ''
    if (!familia) {
      return recusar(400, 'family_required', 'Informe a familia da solucao.')
    }

    // ---------- 3) cada item, contra o servidor ----------
    const hojeBrasilia = (() => {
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

    const vistos = {}
    const itens = []
    const snapshot = {}

    for (let i = 0; i < itensEntrada.length; i++) {
      const bruto = itensEntrada[i]
      const posicao = i + 1

      if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) {
        return recusar(400, 'item_invalid', 'Cada item deve ser um objeto.', {
          field: 'items[' + i + ']',
        })
      }

      const versionId =
        typeof bruto.composition_version_id === 'string'
          ? bruto.composition_version_id.trim()
          : ''
      if (!/^[a-z0-9]{15}$/.test(versionId)) {
        return recusar(
          400,
          'composition_required',
          'Informe a versao da composicao do item ' + posicao + '.',
          { field: 'items[' + i + '].composition_version_id' },
        )
      }

      // repeticao: a mesma versao duas vezes dobraria quantitativo sem aviso
      if (vistos[versionId]) {
        return recusar(
          409,
          'duplicate_composition',
          'A composicao do item ' + posicao + ' ja esta na solucao. Cada versao entra uma vez.',
          { field: 'items[' + i + '].composition_version_id', position: posicao },
        )
      }
      vistos[versionId] = true

      // justificativa de SELECAO, obrigatoria (CA-2-14: "justificadas")
      const justificativa =
        typeof bruto.justification === 'string' ? bruto.justification.trim() : ''
      if (justificativa.length < 10 || justificativa.length > 1000) {
        return recusar(
          400,
          'justification_invalid',
          'A justificativa do item ' +
            posicao +
            ' precisa ter de 10 a 1000 caracteres: por que esta composicao entrou.',
          { field: 'items[' + i + '].justification', position: posicao },
        )
      }

      // a versao precisa existir, estar homologada E vigente AGORA
      let versao = null
      try {
        versao = $app.findRecordById('composition_versions', versionId)
      } catch (_) {
        return recusar(
          404,
          'composition_not_found',
          'A composicao do item ' + posicao + ' nao existe mais.',
          { field: 'items[' + i + '].composition_version_id', position: posicao },
        )
      }

      const statusVersao = versao.getString('status')
      if (statusVersao !== 'homologado') {
        return recusar(
          409,
          'composition_not_usable',
          'A composicao do item ' +
            posicao +
            ' esta ' +
            statusVersao +
            '; so versao homologada entra na solucao.',
          { field: 'items[' + i + '].composition_version_id', position: posicao, status: statusVersao },
        )
      }

      const de = String(versao.getString('valid_from') || '').slice(0, 10)
      const ate = String(versao.getString('valid_until') || '').slice(0, 10)
      if (!(de && ate && de <= hojeBrasilia && hojeBrasilia <= ate)) {
        return recusar(
          409,
          'composition_out_of_window',
          'A composicao do item ' +
            posicao +
            ' esta fora de vigencia (' +
            (de || '?') +
            ' a ' +
            (ate || '?') +
            '); ela nao pode ser montada hoje.',
          {
            field: 'items[' + i + '].composition_version_id',
            position: posicao,
            validFrom: de,
            validUntil: ate,
          },
        )
      }

      const familiaVersao = versao.getString('family')
      if (familiaVersao !== familia) {
        return recusar(
          409,
          'family_mismatch',
          'A composicao do item ' +
            posicao +
            ' e da familia ' +
            familiaVersao +
            ', mas a solucao e de ' +
            familia +
            '.',
          {
            field: 'items[' + i + '].composition_version_id',
            position: posicao,
            expected: familia,
            received: familiaVersao,
          },
        )
      }

      // T2.21: quantidade produzida pelo item. Fica null quando nao informada -
      // ausencia e PENDENCIA na consolidacao, nunca zero (zero inventaria um
      // quantitativo que ninguem mediu).
      const quantidadeBruta =
        typeof bruto.quantity === 'string' ? bruto.quantity.trim() : ''
      let quantidade = null
      if (quantidadeBruta !== '') {
        if (!/^-?\d+([.,]\d{1,12})?$/.test(quantidadeBruta)) {
          return recusar(
            400,
            'quantity_invalid',
            'A quantidade do item ' + posicao + ' nao e numerica.',
            { field: 'items[' + i + '].quantity', position: posicao },
          )
        }
        quantidade = quantidadeBruta.replace(',', '.')
      }

      itens.push({
        order: posicao,
        composition_version_id: versionId,
        code: versao.getString('code'),
        version: versao.getInt('version'),
        family: familiaVersao,
        output_unit: versao.getString('output_unit'),
        justification: justificativa,
        quantity: quantidade,
        quantity_unit: quantidade === null ? null : versao.getString('output_unit'),
      })

      // snapshot do conteudo da versao escolhida: a versao pode ser inativada
      // depois, e a memoria tem de continuar reproduzivel (SPEC-2-003).
      snapshot[versionId] = {
        code: versao.getString('code'),
        version: versao.getInt('version'),
        family: familiaVersao,
        status: statusVersao,
        outputUnit: versao.getString('output_unit'),
        source: versao.getString('source'),
        fixtureRef: versao.getString('fixture_ref'),
        precision: versao.getString('precision'),
        rounding: versao.getString('rounding'),
        tolerance: versao.getString('tolerance'),
        validFrom: de,
        validUntil: ate,
        inputs: versao.getString('inputs'),
        resources: versao.getString('resources'),
        formulaAst: versao.getString('formula_ast'),
        homologatedAt: versao.getString('homologated_at'),
      }
    }

    // ---------- 4) uma solucao em rascunho por oportunidade ----------
    let existentes = []
    try {
      existentes = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + opportunityId + "' && status = 'rascunho'",
        '',
        5,
        0,
      )
    } catch (_) {
      existentes = []
    }

    let idSalvo = ''
    let criadoEm = ''

    if (existentes.length > 0) {
      // Atualiza o rascunho existente: a solucao e uma coisa so, sendo montada.
      const run = existentes[0]
      idSalvo = run.id
      $app.runInTransaction((txApp) => {
        const atual = txApp.findRecordById('dimensioning_runs', idSalvo)
        atual.set('solution_items', JSON.stringify(itens))
        atual.set('composition_snapshot', JSON.stringify(snapshot))
        atual.set('family', familia)
        atual.set('updated_by', e.auth.id)
        txApp.save(atual)
        auditar(txApp, 'dimensioning_solution_saved', 'success', {
          runId: idSalvo,
          opportunityId: opportunityId,
          items: itens.length,
          family: familia,
          mode: 'update',
          source: 'server_dimensioning_save',
        })
      })
    } else {
      $app.runInTransaction((txApp) => {
        const run = new Record(txApp.findCollectionByNameOrId('dimensioning_runs'))
        run.set('opportunity_id', opportunityId)
        run.set('solution_items', JSON.stringify(itens))
        run.set('composition_snapshot', JSON.stringify(snapshot))
        run.set('family', familia)
        run.set('status', 'rascunho')
        run.set('created_by', e.auth.id)
        run.set('updated_by', e.auth.id)
        txApp.save(run)
        idSalvo = run.id
        criadoEm = run.getString('created')
        auditar(txApp, 'dimensioning_solution_saved', 'success', {
          runId: idSalvo,
          opportunityId: opportunityId,
          items: itens.length,
          family: familia,
          mode: 'create',
          source: 'server_dimensioning_save',
        })
      })
    }

    return e.json(existentes.length > 0 ? 200 : 201, {
      id: idSalvo,
      opportunityId: opportunityId,
      family: familia,
      status: 'rascunho',
      itemCount: itens.length,
      items: itens,
      created: criadoEm,
    })
  },
  $apis.requireAuth(),
)
