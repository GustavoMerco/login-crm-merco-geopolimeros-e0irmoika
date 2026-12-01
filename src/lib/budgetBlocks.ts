// T2.18 (fatia 2) — modelo de orçamento da família: blocos visuais -> AST do motor.
//
// A Engenharia monta a regra de quantidade por blocos (campo, número, + − × ÷,
// arredondar, raiz, máximo/mínimo, condição). Nada de JSON ou código na tela:
// a estrutura abaixo é o que a UI manipula e o servidor compila para o mesmo
// AST que o motor da T2.5 executa (pocketbase/hooks/lib/decimal_engine.js).

export type BudgetValue =
  | { kind: 'field'; field: string }
  | { kind: 'number'; value: string; unit: string }

export type BudgetExpr =
  | BudgetValue
  | {
      kind: 'op'
      op: 'add' | 'sub' | 'mul' | 'div' | 'max' | 'min'
      left: BudgetExpr
      right: BudgetExpr
    }
  | { kind: 'round'; op: 'roundUp' | 'roundDown'; operand: BudgetExpr; places: string }
  | { kind: 'sqrt'; operand: BudgetExpr }
  | {
      kind: 'if'
      field: string
      compare: 'gt' | 'gte' | 'lt' | 'lte'
      value: string
      unit: string
      then: BudgetExpr
      otherwise: BudgetExpr
    }

export type FamilyField = {
  name: string
  unit: string
  required: boolean
  min?: string
  max?: string
}

export type BudgetItem = {
  label: string
  output_unit: string
  precision: number
  rounding: 'half-up' | 'half-even' | 'down' | 'up'
  rule: BudgetExpr
}

export type BudgetModel = {
  code: string
  family: string
  fields: FamilyField[]
  items: BudgetItem[]
}

export const OPERATIONS_LABEL: Record<string, string> = {
  add: 'somar',
  sub: 'subtrair',
  mul: 'multiplicar',
  div: 'dividir',
  max: 'máximo',
  min: 'mínimo',
  roundUp: 'arredondar para cima',
  roundDown: 'arredondar para baixo',
  sqrt: 'raiz quadrada',
  gt: 'maior que',
  gte: 'maior ou igual a',
  lt: 'menor que',
  lte: 'menor ou igual a',
}

const SYMBOL: Record<string, string> = {
  multiply: '×',
  add: '+',
  sub: '−',
  mul: '×',
  div: '÷',
  max: 'máx',
  min: 'mín',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
}

const DECIMAL = /^-?(0|[1-9][0-9]{0,17})(\.[0-9]{1,12})?$/

// C7: a dimensão vem do código (m2, kg/m2). A tela aceita "m²" e normaliza
// antes de gravar, para não bloquear unidade homologada por causa do acento.
export function normalizeUnit(raw: string): string {
  return raw
    .trim()
    .replace(/²/g, '2')
    .replace(/³/g, '3')
    .replace(/\s+/g, '')
    .replace(/[·.]/g, '.')
}

// Rótulo de unidade para a TELA. O motor usa o código ("1", "m2", "m3") e o
// código é o que se grava; mas "1" é o código de adimensional — imprimi-lo cru
// fazia o resultado de contagem aparecer como "17 1", "667 1" e "1 1" (defeito
// visto pelo Paulo em 01/12/2026). Contagem mostra "un" e adimensional em si
// não mostra nada. O que é grandeza continua exatamente como está.
export function unitLabel(raw: string): string {
  const code = normalizeUnit(raw)
  if (!code || code === '1') return ''
  if (/^(un|und|unid|unidade|pc|pcs)$/i.test(code)) return 'un'
  return code
}

export type Compiled = { ok: boolean; ast?: Record<string, unknown>; error?: string }

// Compila um bloco para o AST do motor. O servidor tem a cópia autoritativa
// (pocketbase/hooks/budget_models.js); esta aqui alimenta a prévia e os testes.
export function compileExpr(expr: BudgetExpr, depth = 0): Compiled {
  if (depth > 16) return { ok: false, error: 'A regra passa de 16 níveis.' }
  if (!expr || typeof expr !== 'object') return { ok: false, error: 'Bloco vazio.' }

  if (expr.kind === 'field') {
    if (!expr.field) return { ok: false, error: 'Escolha o campo.' }
    return { ok: true, ast: { type: 'input', name: expr.field } }
  }

  if (expr.kind === 'number') {
    if (!DECIMAL.test(expr.value)) return { ok: false, error: `Número inválido: ${expr.value}` }
    const unit = normalizeUnit(expr.unit || '1')
    if (!unit) return { ok: false, error: 'Informe a unidade do número (use 1 se não houver).' }
    return { ok: true, ast: { type: 'literal', value: expr.value, unit } }
  }

  if (expr.kind === 'op') {
    const left = compileExpr(expr.left, depth + 1)
    if (!left.ok) return left
    const right = compileExpr(expr.right, depth + 1)
    if (!right.ok) return right
    return { ok: true, ast: { type: expr.op, operands: [left.ast, right.ast] } }
  }

  if (expr.kind === 'round') {
    const operand = compileExpr(expr.operand, depth + 1)
    if (!operand.ok) return operand
    const places = String(expr.places ?? '0').trim()
    if (!/^(0|[1-9][0-9]?)$/.test(places)) {
      return { ok: false, error: 'As casas decimais devem ser inteiras entre 0 e 12.' }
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
    const operand = compileExpr(expr.operand, depth + 1)
    if (!operand.ok) return operand
    // O motor exigge aridade 2; o segundo operando é o índice (sempre 2).
    return {
      ok: true,
      ast: { type: 'sqrt', operands: [operand.ast, { type: 'literal', value: '2', unit: '1' }] },
    }
  }

  if (expr.kind === 'if') {
    if (!expr.field) return { ok: false, error: 'Escolha o campo da condição.' }
    if (!DECIMAL.test(expr.value)) return { ok: false, error: 'Valor da condição inválido.' }
    const unit = normalizeUnit(expr.unit || '1')
    const yes = compileExpr(expr.then, depth + 1)
    if (!yes.ok) return yes
    const no = compileExpr(expr.otherwise, depth + 1)
    if (!no.ok) return no
    return {
      ok: true,
      ast: {
        type: 'if',
        operands: [
          {
            type: expr.compare,
            operands: [
              { type: 'input', name: expr.field },
              { type: 'literal', value: expr.value, unit },
            ],
          },
          yes.ast,
          no.ast,
        ],
      },
    }
  }

  return { ok: false, error: 'Tipo de bloco desconhecido.' }
}

// Texto legível da regra, para a tela e para o recibo ("campo Área ÷ 1,5,
// arredondar para cima com 0 casas").
export function describeExpr(expr: BudgetExpr): string {
  if (expr.kind === 'field') return expr.field || '(campo)'
  if (expr.kind === 'number') {
    const unidade = unitLabel(expr.unit || '1')
    return unidade ? `${expr.value} ${unidade}` : expr.value
  }
  if (expr.kind === 'op') {
    return `(${describeExpr(expr.left)} ${SYMBOL[expr.op]} ${describeExpr(expr.right)})`
  }
  if (expr.kind === 'round') {
    return `${OPERATIONS_LABEL[expr.op]} (${describeExpr(expr.operand)}) em ${expr.places} casas`
  }
  if (expr.kind === 'sqrt') return `raiz de (${describeExpr(expr.operand)})`
  const unidadeCond = unitLabel(expr.unit || '1')
  return `se ${expr.field} ${SYMBOL[expr.compare]} ${expr.value}${
    unidadeCond ? ` ${unidadeCond}` : ''
  } então (${describeExpr(expr.then)}) senão (${describeExpr(expr.otherwise)})`
}

// Valida o modelo inteiro antes de gravar. Devolve o primeiro problema com o
// campo exato (CA-2-12: mensagem no campo, não erro genérico).
export function validateBudgetModel(model: BudgetModel): string {
  if (!model.code.trim()) return 'Informe o código do modelo.'
  if (!model.family.trim()) return 'Informe a família.'
  if (model.fields.length === 0) return 'Defina pelo menos um campo da visita.'
  const seen: Record<string, boolean> = {}
  for (const field of model.fields) {
    if (!field.name.trim()) return 'Todo campo precisa de nome.'
    const key = field.name.trim().toLowerCase()
    if (seen[key]) return `Campo repetido: ${field.name}`
    seen[key] = true
    if (!normalizeUnit(field.unit)) return `Informe a unidade do campo ${field.name}.`
  }
  for (const item of model.items) {
    if (!item.label.trim()) return 'Todo item precisa de nome.'
    if (!normalizeUnit(item.output_unit)) return `Informe a unidade do item ${item.label}.`
    const compiled = compileExpr(item.rule)
    if (!compiled.ok) return `${item.label}: ${compiled.error}`
  }
  return ''
}
