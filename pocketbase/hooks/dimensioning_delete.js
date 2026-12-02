// T2.20 - solucao tecnica multi-item da oportunidade (SPEC-2-008, CA-2-14).
//
// DELETE: apaga uma solucao EM RASCUNHO da oportunidade.
// Confirmado/congelado nao se apaga - seria perder memoria (T2.7/T2.9).
//
// NOME DO ARQUIVO: `dimensioning_delete.js` (nome que repete o prefixo da rota
// nao registra rota - 404 silencioso, provado em 01/12/2026). Um arquivo = uma
// rota, zero require ("Invalid module" no runtime, provado em 01/12/2026).

routerAdd(
  'DELETE',
  '/backend/v1/dimensioning-solutions/{id}',
  (e) => {
    const auditLogs = $app.findCollectionByNameOrId('audit_logs')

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

    const id = e.request.pathValue ? String(e.request.pathValue('id') || '').trim() : ''
    if (!/^[a-z0-9]{15}$/.test(id)) {
      return e.badRequestError('Informe a solucao a excluir.')
    }

    let run
    try {
      run = $app.findRecordById('dimensioning_runs', id)
    } catch (_) {
      return e.notFoundError('Solucao nao encontrada.')
    }

    const opportunityId = run.getString('opportunity_id')

    // Acesso pela OPORTUNIDADE: dono ou Gestao/Aprovador/Admin.
    const role = e.auth.getString('role')
    const ehTime = role === 'gestao' || role === 'aprovador' || role === 'admin'
    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      oportunidade = null
    }
    const ehDono = oportunidade && oportunidade.getString('responsible_user_id') === e.auth.id
    if (!ehDono && !ehTime) {
      $app.runInTransaction((txApp) => {
        auditar(txApp, 'dimensioning_delete_rejected', 'failure', {
          reason: 'forbidden',
          runId: id,
          source: 'server_dimensioning_delete',
        })
      })
      return e.forbiddenError('Voce nao tem acesso a esta oportunidade.')
    }

    const status = run.getString('status')
    if (status !== 'rascunho') {
      $app.runInTransaction((txApp) => {
        auditar(txApp, 'dimensioning_delete_rejected', 'failure', {
          reason: 'not_draft',
          runId: id,
          status: status,
          source: 'server_dimensioning_delete',
        })
      })
      return e.json(409, {
        error: 'Somente solucao em rascunho pode ser excluida. Confirmada ou congelada e memoria.',
        reason: 'not_draft',
        status: status,
      })
    }

    $app.runInTransaction((txApp) => {
      const alvo = txApp.findRecordById('dimensioning_runs', id)
      txApp.delete(alvo)
      auditar(txApp, 'dimensioning_solution_deleted', 'success', {
        runId: id,
        opportunityId: opportunityId,
        source: 'server_dimensioning_delete',
      })
    })

    return e.json(200, { deleted: true, id: id })
  },
  $apis.requireAuth(),
)
