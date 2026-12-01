// T2.18 (fatia 2) - compila os blocos visuais do modelo da familia para o AST
// que o motor decimal (lib/decimal_engine.js) executa.
//
// Espelha src/lib/budgetBlocks.ts. Existe em JS porque o JSVM nao carrega TS.
// Nenhum codigo enviado pelo cliente e avaliado: a estrutura e validada campo
// a campo contra a lista fechada de operacoes.

const DECIMAL = /^-?(0|[1-9][0-9]{0,17})(\.[0-9]{1,12})?$/
const OPS = { add: 1, sub: 1, mul: 1, div: 1, max: 1, min: 1 }

function normalizeUnit(raw) {
  return String(raw === undefined || raw === null ? '' : raw)
    .trim()
    .replace(/\u00b2/g, '2')
    .replace(/\u00b3/g, '3')
    .replace(/\s+/g, '')
}

function bad(error) {
  return { ok: false, error: error }
}

function compile(expr, depth) {
  if (depth > 16) return bad('A regra passa de 16 niveis.')
  if (!expr || typeof expr !== 'object' || Array.isArray(expr)) return bad('Bloco vazio.')

  if (expr.kind === 'field') {
    const name = typeof expr.field === 'string' ? expr.field.trim() : ''
    if (!name) return bad('Escolha o campo.')
    return { ok: true, ast: { type: 'input', name: name } }
  }

  if (expr.kind === 'number') {
    const value = String(expr.value === undefined ? '' : expr.value).trim()
    if (!DECIMAL.test(value)) return bad('Numero invalido: ' + value)
    const unit = normalizeUnit(expr.unit || '1')
    if (!unit) return bad('Informe a unidade do numero (use 1 se nao houver).')
    return { ok: true, ast: { type: 'literal', value: value, unit: unit } }
  }

  if (expr.kind === 'op') {
    if (!OPS[expr.op]) return bad('Operacao desconhecida: ' + String(expr.op))
    const left = compile(expr.left, depth + 1)
    if (!left.ok) return left
    const right = compile(expr.right, depth + 1)
    if (!right.ok) return right
    return { ok: true, ast: { type: expr.op, operands: [left.ast, right.ast] } }
  }

  if (expr.kind === 'round') {
    if (expr.op !== 'roundUp' && expr.op !== 'roundDown') {
      return bad('Arredondamento desconhecido.')
    }
    const operand = compile(expr.operand, depth + 1)
    if (!operand.ok) return operand
    const places = String(expr.places === undefined ? '0' : expr.places).trim()
    if (!/^(0|[1-9][0-9]?)$/.test(places)) {
      return bad('As casas decimais devem ser inteiras entre 0 e 12.')
    }
    return {
      ok: true,
      ast: {
        type: expr.op,
        operands: [operand.ast, { type: 'literal', value: places, unit: '1' }],
      },
    }
  }

  if (expr.kind === 'sqrt') {
    const operand = compile(expr.operand, depth + 1)
    if (!operand.ok) return operand
    return {
      ok: true,
      ast: { type: 'sqrt', operands: [operand.ast, { type: 'literal', value: '2', unit: '1' }] },
    }
  }

  if (expr.kind === 'if') {
    const name = typeof expr.field === 'string' ? expr.field.trim() : ''
    if (!name) return bad('Escolha o campo da condicao.')
    const value = String(expr.value === undefined ? '' : expr.value).trim()
    if (!DECIMAL.test(value)) return bad('Valor da condicao invalido.')
    const compare = String(expr.compare || '')
    if (compare !== 'gt' && compare !== 'gte' && compare !== 'lt' && compare !== 'lte') {
      return bad('Comparacao desconhecida.')
    }
    const yes = compile(expr.then, depth + 1)
    if (!yes.ok) return yes
    const no = compile(expr.otherwise, depth + 1)
    if (!no.ok) return no
    return {
      ok: true,
      ast: {
        type: 'if',
        operands: [
          {
            type: compare,
            operands: [
              { type: 'input', name: name },
              { type: 'literal', value: value, unit: normalizeUnit(expr.unit || '1') },
            ],
          },
          yes.ast,
          no.ast,
        ],
      },
    }
  }

  return bad('Tipo de bloco desconhecido.')
}

// Contrato que o motor exige, montado a partir dos campos da familia.
// allow_zero passa a ser verdadeiro: a visita pode registrar zero (ex.: sem
// estacas), e o modelo decide o que fazer com ele pela regra do item.
function contractFor(item, fields) {
  const inputs = []
  for (let i = 0; i < fields.length; i++) {
    inputs.push({ name: fields[i].name, unit: normalizeUnit(fields[i].unit), allow_zero: true })
  }
  return {
    inputs: inputs,
    output_unit: normalizeUnit(item.output_unit),
    precision: item.precision,
    rounding: item.rounding || 'half-up',
  }
}

// Calcula todos os itens do modelo para um conjunto de valores da visita.
// NAO grava nada: e a rota de calculo/simulacao da T2.18.
function calculateModel(ENGINE, model, values) {
  const fields = Array.isArray(model.fields) ? model.fields : []
  const items = Array.isArray(model.items) ? model.items : []
  if (fields.length === 0) return { ok: false, error: 'O modelo nao tem campos definidos.' }
  if (items.length === 0) return { ok: false, error: 'O modelo nao tem itens definidos.' }

  const results = []
  let failures = 0
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const label = String(item.label || 'item ' + (i + 1))
    const compiled = compile(item.rule, 0)
    if (!compiled.ok) {
      failures++
      results.push({ label: label, ok: false, erro: compiled.error, campo: 'formula' })
      continue
    }
    const outcome = ENGINE.calculate(compiled.ast, contractFor(item, fields), values || {})
    if (!outcome.ok) {
      failures++
      results.push({
        label: label,
        ok: false,
        erro: outcome.mensagem,
        codigo: outcome.codigo,
        campo: outcome.campo,
      })
      continue
    }
    results.push({
      label: label,
      ok: true,
      resultado: outcome.resultado,
      bruto: outcome.bruto,
      precisao: outcome.precisao,
      arredondamento: outcome.arredondamento,
      passos: outcome.passos,
    })
  }

  return { ok: true, itens: results, falhas: failures, total: results.length }
}


// ---------- T2.18 fatia 3: negativas com motivo real (RED-P2-007A) ----------

// Lista fechada de dimensoes homologadas (migration 0050). A dimensao da
// unidade e declarada, nao inferida do texto.
const DIMENSOES = [
  'area',
  'massa',
  'comprimento',
  'volume',
  'massa/area',
  'massa/volume',
  'tempo',
  'adimensional',
]

// Decompoe um codigo de unidade (m2, kg/m2, cm) nos expoentes de cada unidade
// base. Mesma convencao do motor: "m2" = m^2, "kg/m2" = kg.m-2.
function decompose(unit) {
  const text = String(unit || '').trim()
  if (!text || text === '1') return {}
  const dims = {}
  const halves = text.split('/')
  for (let h = 0; h < halves.length; h++) {
    const sign = h === 0 ? 1 : -1
    const tokens = halves[h].split('.')
    for (let t = 0; t < tokens.length; t++) {
      const token = tokens[t]
      if (!token) continue
      const m = /^([a-zA-Z]+)([0-9]?)$/.exec(token)
      if (!m) return null
      const power = m[2] === '' ? 1 : parseInt(m[2], 10)
      dims[m[1]] = (dims[m[1]] || 0) + sign * power
    }
  }
  for (const k of Object.keys(dims)) if (dims[k] === 0) delete dims[k]
  return dims
}

// Dimensao canonica de um codigo, no vocabulario da tabela `units` (0050).
const AREA = { m: 2 }
const VOLUME = { m: 3 }
const COMPRIMENTO = { m: 1 }
const MASSA = { kg: 1 }

function mesmaDimensao(a, b) {
  const ka = Object.keys(a).sort()
  const kb = Object.keys(b).sort()
  if (ka.length !== kb.length) return false
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return false
    if (a[ka[i]] !== b[kb[i]]) return false
  }
  return true
}

// Classifica um codigo de unidade na dimensao declarada. Devolve '' quando o
// codigo nao corresponde a nenhuma dimensao conhecida (unidade inventada).
function dimensaoDe(unit) {
  const dims = decompose(unit)
  if (!dims) return ''
  if (Object.keys(dims).length === 0) return 'adimensional'
  if (mesmaDimensao(dims, AREA)) return 'area'
  if (mesmaDimensao(dims, VOLUME)) return 'volume'
  if (mesmaDimensao(dims, COMPRIMENTO)) return 'comprimento'
  if (mesmaDimensao(dims, MASSA)) return 'massa'
  // kg/m2 = massa/area ; kg/m3 = massa/volume
  if (mesmaDimensao(dims, { kg: 1, m: -2 })) return 'massa/area'
  if (mesmaDimensao(dims, { kg: 1, m: -3 })) return 'massa/volume'
  // Contagem (un, und, unid, pc, pç) e adimensional: e uma quantidade de pecas,
  // nao uma grandeza fisica. Sem isso, "ralos em un" nao teria unidade valida.
  if (/^(un|und|unid|unidade|pc|pcs)$/i.test(normalizeUnit(unit))) return 'adimensional'
  // Prefixos SI (cm, mm, dm, km) sao comprimento; t (tonelada) e massa.
  // Tempo: h, dia, min, s. Nao entra na analise dimensional do motor (que nao
  // tem operacao com tempo), mas o cadastro tecnico a distingue.
  if (mesmaDimensao(dims, { h: 1 }) || mesmaDimensao(dims, { dia: 1 })) return 'tempo'
  var bases = Object.keys(dims)
  if (bases.length === 1) {
    var base = bases[0]
    var exp = dims[base]
    // Comprimento e seus multiplos: expoente 2 vira area, 3 vira volume
    // (cm2 = area, mm3 = volume). O expoente vem do codigo, nao do prefixo.
    if (/^(mm|cm|dm|km|hm|dam|m)$/.test(base)) {
      if (exp === 1) return 'comprimento'
      if (exp === 2) return 'area'
      if (exp === 3) return 'volume'
      return ''
    }
    if (/^(g|mg|t)$/.test(base)) return exp === 1 ? 'massa' : ''
    if (/^(ml|l|lt)$/.test(base)) return exp === 1 ? 'volume' : ''
    if (/^(h|hs|hora|horas|dia|dias|d|min|minuto|minutos|s|seg|segundos)$/i.test(base)) {
      return exp === 1 ? 'tempo' : ''
    }
  }
  return ''
}

// Confere os campos e itens do modelo contra a tabela `units`: unidade usada
// precisa existir E estar homologada (regra da T2.16, provada aqui como na T2.17).
// Devolve a lista de problemas com o campo exato (CA-2-12).
function checkUnitsHomologadas(app, fields, items) {
  const problemas = []
  var homologadas = null

  function carregar() {
    if (homologadas) return homologadas
    homologadas = {}
    try {
      var rows = app.findRecordsByFilter('units', 'status = "homologado"', '', 200, 0)
      for (var i = 0; i < rows.length; i++) {
        homologadas[rows[i].getString('code')] = rows[i].getString('dimension')
      }
    } catch (_) {
      homologadas = {}
    }
    return homologadas
  }

  function checar(unit, onde) {
    var codigos = carregar()
    var chaves = Object.keys(codigos)
    // Sem nenhuma unidade homologada cadastrada, nao ha o que conferir: o
    // projeto comeca vazio e bloquear tudo travaria o uso no primeiro dia.
    if (chaves.length === 0) return
    if (!codigos[unit]) {
      problemas.push({
        campo: onde,
        codigo: 'unit_not_homologado',
        mensagem:
          'A unidade ' + unit + ' nao esta homologada no cadastro tecnico de ' + onde + '.',
      })
      return
    }
    var declarada = codigos[unit]
    var derivada = dimensaoDe(unit)
    if (derivada && declarada !== derivada) {
      problemas.push({
        campo: onde,
        codigo: 'unit_dimension_mismatch',
        mensagem:
          'A unidade ' + unit + ' foi cadastrada como ' + declarada +
          ', mas o codigo corresponde a ' + derivada + '.',
      })
    }
  }

  for (var f = 0; f < fields.length; f++) {
    checar(normalizeUnit(fields[f].unit), 'campo ' + fields[f].name)
  }
  for (var it = 0; it < items.length; it++) {
    checar(normalizeUnit(items[it].output_unit), 'item ' + items[it].label)
  }
  return problemas
}

// Confere faixa declarada do campo (min/max) contra o valor informado. Ausencia
// nao e zero; valor fora da faixa e recusado com o campo exato.
function checkRanges(fields, values) {
  var problemas = []
  for (var i = 0; i < fields.length; i++) {
    var f = fields[i]
    var raw = values && Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name] : undefined
    var preenchido = raw !== undefined && raw !== null && String(raw).trim() !== ''
    if (!preenchido) {
      if (f.required === true) {
        problemas.push({
          campo: f.name,
          codigo: 'input_missing',
          mensagem: 'Informe ' + f.name + ' (' + normalizeUnit(f.unit) + '); ausencia nao vira zero.',
        })
      }
      continue
    }
    var n = Number(String(raw).trim())
    if (!isFinite(n)) {
      problemas.push({
        campo: f.name,
        codigo: 'value_invalid',
        mensagem: 'Valor invalido em ' + f.name + ': use ponto como separador decimal.',
      })
      continue
    }
    if (f.min !== undefined && String(f.min).trim() !== '' && n < Number(f.min)) {
      problemas.push({
        campo: f.name,
        codigo: 'value_below_min',
        mensagem: f.name + ' abaixo do minimo (' + f.min + ' ' + normalizeUnit(f.unit) + ').',
      })
    }
    if (f.max !== undefined && String(f.max).trim() !== '' && n > Number(f.max)) {
      problemas.push({
        campo: f.name,
        codigo: 'value_above_max',
        mensagem: f.name + ' acima do maximo (' + f.max + ' ' + normalizeUnit(f.unit) + ').',
      })
    }
  }
  return problemas
}

module.exports = {
  compile: compile,
  normalizeUnit: normalizeUnit,
  contractFor: contractFor,
  calculateModel: calculateModel,
  dimensaoDe: dimensaoDe,
  DIMENSOES: DIMENSOES,
  checkUnitsHomologadas: checkUnitsHomologadas,
  checkRanges: checkRanges,
}
