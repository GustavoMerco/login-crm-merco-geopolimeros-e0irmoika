// T2.18 - GET /backend/v1/budget-models/{id}  (um modelo com campos e itens)
//
// NOME DO ARQUIVO: `budget_read.js` (o prefixo `budget_models_` nao registra
// rota, ver budget_list.js).
//
// TUDO INLINE: zero require de lib local, C14 duplicada.
routerAdd(
  'GET',
  '/backend/v1/budget-models/{id}',
  (e) => {
    const role = e.auth.getString('role')
    let permitido = false
    if (role === 'admin') {
      permitido = true
    } else {
      const linhas = $app.findRecordsByFilter(
        'role_permissions',
        "role = '" + role.replace(/'/g, "''") + "' && module = 'modelos'",
        '',
        1,
        0,
      )
      permitido = linhas.length > 0 && linhas[0].getBool('can_view')
    }
    if (!permitido) {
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
