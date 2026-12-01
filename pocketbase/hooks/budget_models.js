// T2.18 (fatia 2) - modelos de orcamento da familia.
//
// Coleção `budget_models`: um modelo por família (geotecnia, poliureia) guarda
// os campos que a visita técnica preenche e, por item do orçamento, a regra de
// quantidade em blocos visuais. CRUD direto negado: tudo passa por estas rotas.
//
// Rotas (todas conferem a matriz role_permissions - C14):
//   GET  /backend/v1/budget-models          -> lista (modules "modelos", view)
//   GET  /backend/v1/budget-models/{id}     -> um modelo
//   POST /backend/v1/budget-models          -> cria/versiona rascunho (edit)
//   POST /backend/v1/budget-models/calculate-> calcula quantidades SEM gravar

routerAdd(
  'GET',
  '/backend/v1/budget-models',
  (e) => {
    const perms = require(`${__hooks}/lib/permissions.js`)
    const role = e.auth.getString('role')
    if (!perms.hasMatrix($app, role, 'modelos', 'view')) {
      return e.forbiddenError(
        'Seu perfil nao tem permissao de leitura em Modelos (matriz de permissoes).',
      )
    }

    const records = $app.findRecordsByFilter('budget_models', '', '-created', 100, 0)
    const items = []
    for (let i = 0; i < records.length; i++) {
      const r = records[i]
      items.push({
        id: r.id,
        code: r.getString('code'),
        family: r.getString('family'),
        version: r.getInt('version'),
        status: r.getString('status'),
        source: r.getString('source'),
        created: r.getString('created'),
      })
    }
    return e.json(200, { items: items })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/budget-models/{id}',
  (e) => {
    const perms = require(`${__hooks}/lib/permissions.js`)
    const role = e.auth.getString('role')
    if (!perms.hasMatrix($app, role, 'modelos', 'view')) {
      return e.forbiddenError('Seu perfil nao tem permissao de leitura em Modelos.')
    }
    const id = e.request.pathValue ? String(e.request.pathValue('id') || '').trim() : ''
    if (!/^[a-z0-9]{15}$/.test(id)) return e.badRequestError('Identificador invalido.')

    let r
    try {
      r = $app.findRecordById('budget_models', id)
    } catch (_) {
      return e.notFoundError('Modelo nao encontrado.')
    }

    const parse = (raw) => {
      try {
        return JSON.parse(raw || '[]')
      } catch (_) {
        return []
      }
    }

    return e.json(200, {
      id: r.id,
      code: r.getString('code'),
      family: r.getString('family'),
      version: r.getInt('version'),
      status: r.getString('status'),
      source: r.getString('source'),
      fields: parse(r.getString('fields')),
      items: parse(r.getString('items')),
      created: r.getString('created'),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/budget-models',
  (e) => {
    const perms = require(`${__hooks}/lib/permissions.js`)
    const RULE = require(`${__hooks}/lib/budget_rule.js`)
    const role = e.auth.getString('role')
    const denied = perms.denyReason($app, role, 'modelos', 'edit')
    if (denied) return e.forbiddenError(denied)

    const body = e.requestInfo().body || {}

    const code = typeof body.code === 'string' ? body.code.trim() : ''
    if (!code || code.length > 64) return e.badRequestError('Informe o codigo do modelo (ate 64).')

    const family = typeof body.family === 'string' ? body.family.trim() : ''
    if (!family || family.length > 120) return e.badRequestError('Informe a familia do modelo.')

    const source = typeof body.source === 'string' ? body.source.trim() : ''
    if (!source || source.length > 200) {
      return e.badRequestError('Informe a origem do modelo (planilha de referencia).')
    }

    const fields = Array.isArray(body.fields) ? body.fields : []
    if (fields.length === 0) return e.badRequestError('Defina pelo menos um campo da visita.')
    if (fields.length > 40) return e.badRequestError('Envie no maximo 40 campos.')

    const cleanFields = []
    const seen = {}
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i] || {}
      const name = typeof f.name === 'string' ? f.name.trim() : ''
      const unit = RULE.normalizeUnit(f.unit)
      if (!name || name.length > 120) {
        return e.badRequestError('Cada campo precisa de um nome de ate 120 caracteres.')
      }
      if (!unit || unit.length > 40) {
        return e.badRequestError('Informe a unidade do campo ' + name + '.')
      }
      const key = name.toLowerCase()
      if (seen[key]) return e.badRequestError('Campo repetido: ' + name)
      seen[key] = true
      cleanFields.push({
        name: name,
        unit: unit,
        required: f.required === true,
        min: typeof f.min === 'string' ? f.min : '',
        max: typeof f.max === 'string' ? f.max : '',
      })
    }

    const items = Array.isArray(body.items) ? body.items : []
    if (items.length === 0) return e.badRequestError('Defina pelo menos um item do orcamento.')
    if (items.length > 100) return e.badRequestError('Envie no maximo 100 itens.')

    const cleanItems = []
    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {}
      const label = typeof item.label === 'string' ? item.label.trim() : ''
      if (!label || label.length > 120) {
        return e.badRequestError('Cada item precisa de um nome de ate 120 caracteres.')
      }
      const outputUnit = RULE.normalizeUnit(item.output_unit)
      if (!outputUnit) return e.badRequestError('Informe a unidade do item ' + label + '.')
      const precision = typeof item.precision === 'number' ? item.precision : 2
      if (precision < 0 || precision > 12 || Math.floor(precision) !== precision) {
        return e.badRequestError('Precisao do item ' + label + ' deve ser inteira entre 0 e 12.')
      }
      const rounding = item.rounding || 'half-up'
      if (['half-up', 'half-even', 'down', 'up'].indexOf(rounding) === -1) {
        return e.badRequestError('Arredondamento invalido no item ' + label + '.')
      }
      const compiled = RULE.compile(item.rule, 0)
      if (!compiled.ok) return e.badRequestError(label + ': ' + compiled.error)
      cleanItems.push({
        label: label,
        output_unit: outputUnit,
        precision: precision,
        rounding: rounding,
        rule: item.rule,
      })
    }

    // C14/T2.16/T2.17: unidade usada no modelo precisa existir e estar
    // homologada no cadastro tecnico; dimensao do cadastro tem de bater com o
    // codigo (m2 = area, kg/m2 = massa/area). Negativa com o campo exato.
    const problemasUnidade = RULE.checkUnitsHomologadas($app, cleanFields, cleanItems)
    if (problemasUnidade.length > 0) {
      const primeiro = problemasUnidade[0]
      return e.json(400, {
        error: primeiro.mensagem,
        reason: primeiro.codigo,
        field: primeiro.campo,
        problemas: problemasUnidade,
      })
    }

    // Versao nova a cada gravacao do mesmo codigo: o modelo e historico, e a
    // T2.19 precisa apontar a versao exata que foi conferida.
    const previous = $app.findRecordsByFilter(
      'budget_models',
      'code = {:code}',
      '-version',
      1,
      0,
      { code: code },
    )
    const version = previous.length > 0 ? previous[0].getInt('version') + 1 : 1

    const record = new Record($app.findCollectionByNameOrId('budget_models'))
    record.set('code', code)
    record.set('family', family)
    record.set('version', version)
    record.set('status', 'rascunho')
    record.set('source', source)
    record.set('fields', cleanFields)
    record.set('items', cleanItems)
    record.set('created_by', e.auth.id)
    $app.save(record)

    return e.json(200, { id: record.id, version: version, status: 'rascunho' })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/budget-models/calculate',
  (e) => {
    const perms = require(`${__hooks}/lib/permissions.js`)
    const RULE = require(`${__hooks}/lib/budget_rule.js`)
    const ENGINE = require(`${__hooks}/lib/decimal_engine.js`).ENGINE
    const body = e.requestInfo().body || {}

    // Leitura do modelo e calculo: quem ve modelos pode calcular a quantidade.
    const role = e.auth.getString('role')
    if (!perms.hasMatrix($app, role, 'modelos', 'view')) {
      return e.forbiddenError('Seu perfil nao tem permissao de leitura em Modelos.')
    }

    const modelId = typeof body.model_id === 'string' ? body.model_id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(modelId)) return e.badRequestError('Informe o modelo.')

    let r
    try {
      r = $app.findRecordById('budget_models', modelId)
    } catch (_) {
      return e.notFoundError('Modelo nao encontrado.')
    }

    const parse = (raw) => {
      try {
        return JSON.parse(raw || '[]')
      } catch (_) {
        return []
      }
    }

    const values = body.values && typeof body.values === 'object' ? body.values : {}
    const fields = parse(r.getString('fields'))
    const items = parse(r.getString('items'))

    // Negativas do calculo, cada uma com o campo exato (CA-2-12):
    const problemas = []
    const deFaixa = RULE.checkRanges(fields, values)
    for (let i = 0; i < deFaixa.length; i++) problemas.push(deFaixa[i])
    const deUnidade = RULE.checkUnitsHomologadas($app, fields, items)
    for (let j = 0; j < deUnidade.length; j++) problemas.push(deUnidade[j])
    if (problemas.length > 0) {
      return e.json(400, {
        error: problemas[0].mensagem,
        reason: problemas[0].codigo,
        field: problemas[0].campo,
        modo: 'simulacao',
        aprovacao: false,
        problemas: problemas,
      })
    }

    const outcome = RULE.calculateModel(ENGINE, { fields: fields, items: items }, values)
    if (!outcome.ok) return e.badRequestError(outcome.error)

    // Calculo NAO grava: nao cria orcamento, nao abre gate, nao aprova nada.
    return e.json(200, {
      modo: 'simulacao',
      aprovacao: false,
      aviso:
        'Calculo sem gravacao: as quantidades nao foram salvas e nao aprovam nenhuma solucao tecnica.',
      modelo: { id: r.id, code: r.getString('code'), version: r.getInt('version') },
      itens: outcome.itens,
      falhas: outcome.falhas,
      total: outcome.total,
      calculadoEm: new Date().toISOString(),
    })
  },
  $apis.requireAuth(),
)
