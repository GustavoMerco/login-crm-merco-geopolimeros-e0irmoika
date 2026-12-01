// T2.19 - GET /backend/v1/budget-reference-cases  (lista por modelo/versao)
//
// A tela seleciona por ROTULO (UX-F2-007), dentro da versao exata do modelo.
// NOME DO ARQUIVO: budget_reference_list.js (prefixo repetido nao registra rota
// - 404 provado em 01/12/2026). Uma rota, tudo inline, zero require.
routerAdd(
  'GET',
  '/backend/v1/budget-reference-cases',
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

    const query = e.request.url ? String(e.request.url.query().get('code') || '') : ''
    const queryVersion = e.request.url ? String(e.request.url.query().get('version') || '') : ''

    let filtro = ''
    if (query) {
      filtro = "model_code = '" + query.replace(/'/g, "''") + "'"
      if (/^\d+$/.test(queryVersion)) filtro = filtro + ' && model_version = ' + queryVersion
    }

    const registros = $app.findRecordsByFilter('budget_reference_cases', filtro, '-created', 100, 0)
    const items = []
    for (let i = 0; i < registros.length; i++) {
      const r = registros[i]
      items.push({
        id: r.id,
        model_code: r.getString('model_code'),
        model_version: r.getInt('model_version'),
        label: r.getString('label'),
        origem: r.getString('origem'),
        status: r.getString('status'),
        last_run_at: r.getString('last_run_at'),
      })
    }
    return e.json(200, { items: items })
  },
  $apis.requireAuth(),
)
