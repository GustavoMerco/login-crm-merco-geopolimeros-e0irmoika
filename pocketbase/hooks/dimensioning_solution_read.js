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
    // Fixture de prova liberada a qualquer autenticado (migration 0072).
    const ehProva = oportunidade.getString('origin') === 'prova interna'
    if (!ehDono && !ehTime && !ehProva) {
      return e.forbiddenError('Você não tem acesso a esta oportunidade.')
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

    // T2.9 - um run CONGELADO ganha de todos: e o documento aprovado. Se
    // houvesse rascunho novo na mesma oportunidade, mostrar o rascunho
    // esconderia o congelado - e a pessoa acharia que nada foi congelado.
    let escolhida = runs[0]
    for (const r of runs) {
      if (r.getString('status') === 'congelado') {
        escolhida = r
        break
      }
    }
    if (escolhida.getString('status') !== 'congelado') {
      // sem congelado: o rascunho e o que a pessoa esta montando
      for (const r of runs) {
        if (r.getString('status') === 'rascunho') {
          escolhida = r
          break
        }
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

    // T2.8 - os ajustes acompanham a leitura. A tela precisa mostrar, para o
    // mesmo numero, o que a FORMULA produziu e o que o engenheiro ajustou, com
    // motivo, autor e data (CA-2-06: original/novo/motivo/autor/data).
    // Lidos aqui e nunca calculados no cliente: a comparacao e a mesma que o
    // servidor registrou.
    let ajustes = []
    try {
      const registros = $app.findRecordsByFilter(
        'dimensioning_adjustments',
        "run_id = '" + escolhida.id + "'",
        'created',
        200,
        0,
      )
      for (const a of registros) {
        ajustes.push({
          id: a.id,
          path: a.getString('result_path'),
          // O valor VIGENTE e o novo; o original fica ao lado para comparacao.
          original: a.getString('original_value'),
          novo: a.getString('new_value'),
          unit: a.getString('unit'),
          reason: a.getString('reason'),
          contentVersion: a.getInt('content_version'),
          author: a.getString('created_by'),
          created: a.getString('created'),
        })
      }
    } catch (_) {
      ajustes = []
    }

    // T2.9 - o congelamento gravado, quando existe.
    // Copia, nunca referencia: e o documento que foi aprovado.
    let congelado = null
    try {
      const brutoCongelado = escolhida.getString('frozen_snapshot')
      congelado = brutoCongelado ? JSON.parse(brutoCongelado) : null
    } catch (_) {
      congelado = null
    }

    return e.json(200, {
      opportunityId: opportunityId,
      solution: {
        id: escolhida.id,
        family: escolhida.getString('family'),
        status: escolhida.getString('status'),
        confirmVersion: escolhida.getInt('confirm_version'),
        adjustments: ajustes,
        // T2.9 - o congelado viaja junto da leitura. A tela NAO recalcula nada
        // a partir do catalogo atual: mostra o que ficou gravado no momento do
        // congelamento (CA-2-07). Se a composicao foi homologada de novo
        // depois, o documento continua contando a versao que foi aprovada.
        frozen: congelado,
        // Quem decide se a tela e somente leitura e o SERVIDOR.
        readOnly: escolhida.getString('status') === 'congelado',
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
