// T2.18 (C14) - conferencia da matriz de permissoes nas rotas novas.
//
// Regra C14: a partir da T2.18, toda rota nova confere no servidor a matriz
// role_permissions (Admin -> Usuarios e permissoes) ALEM do papel. O papel
// continua sendo o piso: a matriz pode negar mais, nunca conceder o que o papel
// nega. Rotas ja aceitas antes da T2.18 nao mudam.
//
// Carregado no JSVM a partir dos handlers (o JSVM nao expoe top-level - T1.10).

// Corrigido em 01/12/2026: o runtime do Skip recusa filtro com placeholders
// `{:role}`/`{:module}` vindos de bind params e devolve "Invalid module" (erro
// do proprio JSVM ao montar o bind, nao do nome do modulo). Era por isso que
// GET /backend/v1/budget-models respondia "Something went wrong" na tela.
// A interpolacao abaixo usa aspas simples escapadas e valores de lista fechada
// (perfis conhecidos e modulos da migration 0051), nunca texto livre do usuario.
function quote(value) {
  return String(value === undefined || value === null ? '' : value).replace(/'/g, "''")
}

function findRows(app, role, mod) {
  return app.findRecordsByFilter(
    'role_permissions',
    "role = '" + quote(role) + "' && module = '" + quote(mod) + "'",
    '',
    1,
    0,
  )
}

// `admin` sempre passa no piso do papel; a matriz dele tambem e respeitada
// quando existir. Sem linha na matriz, so o admin passa (compatibilidade com
// colecoes criadas antes da migration 0051).
function hasMatrix(app, role, mod, action) {
  if (!role || !mod) return false
  var field = 'can_' + action
  if (
    field !== 'can_view' &&
    field !== 'can_create' &&
    field !== 'can_edit' &&
    field !== 'can_delete'
  ) {
    return false
  }
  var rows = findRows(app, role, mod)
  if (rows.length === 0) {
    return role === 'admin'
  }
  return rows[0].getBool(field)
}

// Perfis de escrita do dominio tecnico (piso do papel, anterior a T2.18).
function isEngineering(role) {
  return role === 'engenharia' || role === 'admin'
}

// Autorizacao completa de uma rota nova: papel + matriz.
// Devolve '' quando liberado, ou a mensagem de negacao para o chamador.
function denyReason(app, role, mod, action) {
  if (!isEngineering(role)) {
    return 'Somente Engenharia ou Administrador podem executar esta acao.'
  }
  if (!hasMatrix(app, role, mod, action)) {
    return 'Seu perfil nao tem permissao de ' + action + ' em ' + mod + ' (matriz de permissoes).'
  }
  return ''
}

module.exports = {
  hasMatrix: hasMatrix,
  isEngineering: isEngineering,
  denyReason: denyReason,
}
