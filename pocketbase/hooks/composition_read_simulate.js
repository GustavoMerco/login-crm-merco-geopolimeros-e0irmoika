// T2.18 (fatia 1) - leitura individual de composicao e simulacao sem gravar.
//
// - GET  /backend/v1/compositions/{id}   -> D-T2.33: "reabrir composicao".
//   Mesmo recorte de papel da listagem (autenticado; Comercial le).
// - POST /backend/v1/compositions/simulate -> C4: calcula com o motor
//   compartilhado (lib/decimal_engine.js) SEM gravar resultado e com a memoria
//   marcada como "simulacao". Nao abre o gate nem cria dimensioning_runs.
//
// Ambas conferem a matriz role_permissions (C14) alem do papel.
// Toda logica inline no callback (JSVM nao expoe top-level - T1.10).

routerAdd(
  'GET',
  '/backend/v1/compositions/{id}',
  (e) => {
    const perms = require(`${__hooks}/lib/permissions.js`)
    const role = e.auth.getString('role')

    // D-T2.33: mesmo recorte de papel da listagem (qualquer autenticado le),
    // mas a matriz pode negar a visao do modulo biblioteca (C14).
    if (!perms.hasMatrix($app, role, 'biblioteca', 'view')) {
      return e.forbiddenError(
        'Seu perfil nao tem permissao de leitura em Biblioteca (matriz de permissoes).',
      )
    }

    const compositionId = e.request.pathValue
      ? String(e.request.pathValue('id') || '').trim()
      : ''
    if (!/^[a-z0-9]{15}$/.test(compositionId)) {
      return e.badRequestError('Identificador de composicao invalido.')
    }

    let r
    try {
      r = $app.findRecordById('composition_versions', compositionId)
    } catch (_) {
      return e.notFoundError('Composicao nao encontrada.')
    }

    let inputs = []
    let resources = []
    let formulaAst = null
    try {
      inputs = JSON.parse(r.getString('inputs') || '[]')
    } catch (_) {
      inputs = []
    }
    try {
      resources = JSON.parse(r.getString('resources') || '[]')
    } catch (_) {
      resources = []
    }
    try {
      formulaAst = JSON.parse(r.getString('formula_ast') || 'null')
    } catch (_) {
      formulaAst = null
    }

    return e.json(200, {
      id: r.id,
      code: r.getString('code'),
      family: r.getString('family'),
      version: r.getInt('version'),
      status: r.getString('status'),
      outputUnit: r.getString('output_unit'),
      inputs: inputs,
      resources: resources,
      formulaAst: formulaAst,
      source: r.getString('source'),
      validFrom: r.getString('valid_from'),
      validUntil: r.getString('valid_until'),
      ownerId: r.getString('owner_id'),
      fixtureRef: r.getString('fixture_ref'),
      precision: r.getInt('precision'),
      rounding: r.getString('rounding'),
      tolerance: r.getString('tolerance'),
      created: r.getString('created'),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/compositions/simulate',
  (e) => {
    const perms = require(`${__hooks}/lib/permissions.js`)
    const ENGINE = require(`${__hooks}/lib/decimal_engine.js`).ENGINE
    const body = e.requestInfo().body || {}

    const role = e.auth.getString('role')
    const denied = perms.denyReason($app, role, 'biblioteca', 'edit')
    if (denied) {
      return e.forbiddenError(denied)
    }

    // C4: simulacao NAO grava. Aceita a formula e os valores atuais da tela.
    const ast = body.ast
    if (!ast || typeof ast !== 'object') {
      return e.badRequestError('Envie a formula (ast) para simular.')
    }
    const contract = body.contract && typeof body.contract === 'object' ? body.contract : null
    if (!contract) {
      return e.badRequestError('Envie o contrato da composicao (contract) para simular.')
    }
    const values = body.values && typeof body.values === 'object' ? body.values : {}

    const outcome = ENGINE.calculate(ast, contract, values)
    if (!outcome.ok) {
      // Erro de negocio com o motivo real e o campo exato (CA-2-12).
      return e.json(400, {
        error: outcome.mensagem,
        reason: outcome.codigo,
        field: outcome.campo || '',
        modo: 'simulacao',
        aprovacao: false,
      })
    }

    return e.json(200, {
      modo: 'simulacao',
      aprovacao: false,
      aviso:
        'Simulacao sem gravacao: nao cria resultado, nao abre o gate e nao aprova nenhuma solucao tecnica.',
      resultado: outcome.resultado,
      bruto: outcome.bruto,
      precisao: outcome.precisao,
      arredondamento: outcome.arredondamento,
      passos: outcome.passos,
      executadoEm: new Date().toISOString(),
    })
  },
  $apis.requireAuth(),
)
