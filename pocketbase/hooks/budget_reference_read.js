// T2.19 - GET /backend/v1/budget-reference-cases/{id}
//
// Um caso com entradas, itens esperados e o ultimo resultado da conferencia.
// NOME DO ARQUIVO: budget_reference_read.js. Uma rota, tudo inline.
routerAdd(
  'GET',
  '/backend/v1/budget-reference-cases/{id}',
  (e) => {
    const role = e.auth.getString('role')

    let podeLer = false
    if (role === 'admin') {
      podeLer = true
    } else {
      try {
        const linhas = $app.findRecordsByFilter(
          'role_permissions',
          "role = '" + role.replace(/'/g, "''") + "' && module = 'modelos'",
          '',
          1,
          0,
        )
        podeLer = linhas.length > 0 && linhas[0].getBool('can_view')
      } catch (_) {
        podeLer = false
      }
    }
    if (!podeLer) {
      return e.forbiddenError(
        'Seu perfil nao tem permissao de leitura em Modelos (matriz de permissoes).',
      )
    }

    const id = e.request.pathValue ? String(e.request.pathValue('id') || '').trim() : ''
    if (!/^[a-z0-9]{15}$/.test(id)) return e.badRequestError('Identificador invalido.')

    let r
    try {
      r = $app.findRecordById('budget_reference_cases', id)
    } catch (_) {
      return e.notFoundError('Caso de referencia nao encontrado.')
    }

    const parse = (raw) => {
      try {
        return JSON.parse(raw || 'null')
      } catch (_) {
        return null
      }
    }

    return e.json(200, {
      id: r.id,
      model_code: r.getString('model_code'),
      model_version: r.getInt('model_version'),
      label: r.getString('label'),
      origem: r.getString('origem'),
      fonte: r.getString('fonte'),
      inputs: parse(r.getString('inputs')) || {},
      expected: parse(r.getString('expected')) || [],
      status: r.getString('status'),
      last_run: parse(r.getString('last_run')),
      last_run_at: r.getString('last_run_at'),
      created: r.getString('created'),
    })
  },
  $apis.requireAuth(),
)
