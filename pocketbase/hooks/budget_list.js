// T2.18 - GET /backend/v1/budget-models  (lista de modelos de orcamento)
//
// NOME DO ARQUIVO: `budget_list.js`, nao `budget_models_list.js`.
// O nome que repete o prefixo da rota passa no QA (integrations ok) mas o
// runtime NAO registra a rota: GET /backend/v1/budget-models respondia 404
// "File not found" em 01/12/2026 enquanto diag_users.js no mesmo diretorio
// respondia 200. Provado por token real no preview 0.0.211.
//
// TUDO INLINE: o runtime do Skip devolve "Invalid module" em require de arquivo
// local (sonda /diag-require: hooksLib, rule e engine, os tres com "Invalid
// module"). Por isso: uma rota por arquivo, zero require, C14 duplicada inline.

routerAdd(
  'GET',
  '/backend/v1/budget-models',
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
      return e.forbiddenError(
        'Seu perfil nao tem permissao de leitura em Modelos (matriz de permissoes).',
      )
    }

    const registros = $app.findRecordsByFilter('budget_models', '', '-created', 100, 0)
    const items = []
    for (let i = 0; i < registros.length; i++) {
      const r = registros[i]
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
