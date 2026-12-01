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

module.exports = {
  compile: compile,
  normalizeUnit: normalizeUnit,
  contractFor: contractFor,
  calculateModel: calculateModel,
}
