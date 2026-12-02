// T2.20 - GET /backend/v1/dimensioning-solutions?opportunity=<id>
//
// Le a solucao em rascunho da oportunidade (ou a ultima, se so houver
// confirmada/congelada). SPEC-2-008, CA-2-14.
//
// NOME DO ARQUIVO: `dimensioning_solution_read.js` - nome que repete o prefixo
// da rota nao registra rota (404 silencioso, 01/12/2026). Zero require.

routerAdd(
  'GET',
  '/backend/v1/dimensioning-solutions',
  (e) => {
    const query = e.requestInfo().query || {}
    const opportunityId =
      typeof query.opportunity === 'string' ? query.opportunity.trim() : ''

    if (!/^[a-z0-9]{15}$/.test(opportunityId)) {
      return e.badRequestError('Informe a oportunidade.')
    }

    const role = e.auth.getString('role')
    const ehTime = role === 'gestao' || role === 'aprovador' || role === 'admin'

    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      return e.notFoundError('Oportunidade nao encontrada.')
    }

    // Acesso pela oportunidade: dono ou Gestao/Aprovador/Admin. Mesma regra da
    // migration 0052, reafirmada aqui porque a rota nova e um caminho de leitura
    // a mais - um atalho aberto seria vazamento.
    const ehDono = oportunidade.getString('responsible_user_id') === e.auth.id
    if (!ehDono && !ehTime) {
      return e.forbiddenError('Voce nao tem acesso a esta oportunidade.')
    }

    let runs = []
    try {
      runs = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + opportunityId + "'",
        '-updated',
        20,
        0,
      )
    } catch (_) {
      runs = []
    }

    if (runs.length === 0) {
      return e.json(200, { opportunityId: opportunityId, solution: null, items: [] })
    }

    // Preferir o rascunho: e o que a pessoa esta montando. Sem rascunho, a mais
    // recente serve de leitura historica.
    let escolhida = runs[0]
    for (const r of runs) {
      if (r.getString('status') === 'rascunho') {
        escolhida = r
        break
      }
    }

    let itens = []
    try {
      const lista = JSON.parse(escolhida.getString('solution_items') || '[]')
      if (Array.isArray(lista)) itens = lista
    } catch (_) {
      itens = []
    }

    let snapshot = {}
    try {
      snapshot = JSON.parse(escolhida.getString('composition_snapshot') || '{}')
    } catch (_) {
      snapshot = {}
    }

    return e.json(200, {
      opportunityId: opportunityId,
      solution: {
        id: escolhida.id,
        family: escolhida.getString('family'),
        status: escolhida.getString('status'),
        items: itens,
        itemCount: itens.length,
        snapshot: snapshot,
        createdBy: escolhida.getString('created_by'),
        updatedBy: escolhida.getString('updated_by'),
        updated: escolhida.getString('updated'),
      },
      // Quantas solucoes existem na oportunidade: se houver mais de uma em
      // aberto, a tela precisa saber (o servidor impede criar outra).
      runCount: runs.length,
    })
  },
  $apis.requireAuth(),
)
