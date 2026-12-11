// TEMPORARIO - diagnostico T2.18, remover depois.
// Testa, SEM autenticacao (o 401 acontece antes do callback e esconde o erro):
// 1) require de arquivo em lib/ via __hooks
// 2) require sem __hooks, caminho relativo
// 3) chamada da matriz com filtro interpolado
routerAdd('GET', '/backend/v1/diag-require', (e) => {
  const out = {}
  try {
    const p = require(`${__hooks}/lib/permissions.js`)
    out.hooksLib = typeof p.hasMatrix === 'function' ? 'ok' : 'carregou sem hasMatrix'
  } catch (err) {
    out.hooksLib = 'ERRO: ' + String(err && err.message ? err.message : err)
  }
  try {
    const r = require(`${__hooks}/lib/budget_rule.js`)
    out.rule = typeof r.compile === 'function' ? 'ok' : 'carregou sem compile'
  } catch (err) {
    out.rule = 'ERRO: ' + String(err && err.message ? err.message : err)
  }
  try {
    const d = require(`${__hooks}/lib/decimal_engine.js`)
    out.engine = d && d.ENGINE ? 'ok' : 'carregou sem ENGINE'
  } catch (err) {
    out.engine = 'ERRO: ' + String(err && err.message ? err.message : err)
  }
  try {
    const linhas = $app.findRecordsByFilter(
      'role_permissions',
      "role = 'engenharia' && module = 'modelos'",
      '',
      1,
      0,
    )
    out.filtroInterpolado = 'ok, linhas=' + linhas.length
  } catch (err) {
    out.filtroInterpolado = 'ERRO: ' + String(err && err.message ? err.message : err)
  }
  try {
    const linhas2 = $app.findRecordsByFilter(
      'role_permissions',
      'role = {:role} && module = {:module}',
      '',
      1,
      0,
      { role: 'engenharia', module: 'modelos' },
    )
    out.filtroBindParams = 'ok, linhas=' + linhas2.length
  } catch (err) {
    out.filtroBindParams = 'ERRO: ' + String(err && err.message ? err.message : err)
  }
  try {
    const cols = $app.findRecordsByFilter('budget_models', '', '-created', 100, 0)
    out.colecaoBudgetModels = 'ok, registros=' + cols.length
  } catch (err) {
    out.colecaoBudgetModels = 'ERRO: ' + String(err && err.message ? err.message : err)
  }
  return e.json(200, out)
})
