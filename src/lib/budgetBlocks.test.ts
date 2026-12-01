import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  compileExpr,
  describeExpr,
  normalizeUnit,
  validateBudgetModel,
  type BudgetItem,
  type BudgetModel,
  type FamilyField,
} from './budgetBlocks'

// T2.18 (fatia 2) — RED/GREEN-P2-007A/UX-007-FORM.
// Prova que o bloco visual compila para o AST do motor e que as quantidades do
// caso de referência de geotecnia (planilha de teste, 1.000 m² com 10 cm)
// são reproduzidas: 667 furos, 100 m³ de injeção, 667 fechamentos, 1.000 m².
const ENGINE_PATH = path.resolve(__dirname, '../../pocketbase/hooks/lib/decimal_engine.js')
const SOURCE = readFileSync(ENGINE_PATH, 'utf8').replace(/module\.exports\s*=\s*\{[^}]*\}\s*$/, '')

type Outcome = {
  ok: boolean
  codigo?: string
  campo?: string
  resultado?: { valor: string; unidade: string }
  passos?: Array<{ operacao: string; resultado: { valor: string; unidade: string } }>
}
type Engine = {
  calculate: (ast: unknown, contract: unknown, values: unknown) => Outcome
}
const ENGINE = new Function(`${SOURCE}; return ENGINE;`)() as Engine

const FIELDS: FamilyField[] = [
  { name: 'area', unit: 'm2', required: true },
  { name: 'profundidade_concreto', unit: 'm', required: true },
  { name: 'nivel_cm', unit: 'cm', required: false },
  { name: 'vazios_medio', unit: '1', required: false },
  { name: 'num_estacas', unit: '1', required: false },
  { name: 'profundidade_estaca', unit: 'm', required: false },
  { name: 'rota', unit: '1', required: false },
]

const VALUES = {
  area: '1000',
  profundidade_concreto: '0.1',
  nivel_cm: '0',
  vazios_medio: '0',
  num_estacas: '0',
  profundidade_estaca: '0',
  rota: '0',
}

function run(item: BudgetItem): Outcome {
  const compiled = compileExpr(item.rule)
  if (!compiled.ok) throw new Error(compiled.error)
  const contract = {
    inputs: FIELDS.filter((f) => f.name !== item.label).map((f) => ({
      name: f.name,
      unit: f.unit,
      allow_zero: true,
    })),
    output_unit: normalizeUnit(item.output_unit),
    precision: item.precision,
    rounding: item.rounding,
  }
  return ENGINE.calculate(compiled.ast, contract, VALUES)
}

const furos: BudgetItem = {
  label: 'Furos',
  output_unit: '1',
  precision: 0,
  rounding: 'up',
  rule: {
    kind: 'round',
    op: 'roundUp',
    places: '0',
    operand: {
      kind: 'op',
      op: 'div',
      left: { kind: 'field', field: 'area' },
      right: { kind: 'number', value: '1.5', unit: 'm2' },
    },
  },
}

const injecao: BudgetItem = {
  label: 'Injeção',
  output_unit: 'm3',
  precision: 2,
  rounding: 'half-up',
  rule: {
    kind: 'op',
    op: 'mul',
    left: { kind: 'field', field: 'area' },
    right: { kind: 'field', field: 'profundidade_concreto' },
  },
}

const limpeza: BudgetItem = {
  label: 'Limpeza',
  output_unit: 'm2',
  precision: 2,
  rounding: 'half-up',
  rule: { kind: 'field', field: 'area' },
}

describe('blocos -> AST do motor', () => {
  it('compila campo, número e divisão', () => {
    const out = compileExpr(furos.rule)
    expect(out.ok).toBe(true)
    if (out.ok) expect(out.ast).toMatchObject({ type: 'roundUp' })
  })

  it('normaliza m² e m³ para o código da unidade (C7)', () => {
    expect(normalizeUnit('m²')).toBe('m2')
    expect(normalizeUnit('m³')).toBe('m3')
    expect(normalizeUnit(' kg/m² ')).toBe('kg/m2')
  })

  it('descreve a regra sem JSON nem código', () => {
    expect(describeExpr(furos.rule)).toBe('arredondar para cima ((area ÷ 1.5 m2)) em 0 casas')
  })

  it('recusa número inválido e campo vazio', () => {
    expect(compileExpr({ kind: 'number', value: '1,5', unit: 'm2' }).ok).toBe(false)
    expect(compileExpr({ kind: 'field', field: '' }).ok).toBe(false)
  })
})

describe('caso de referência de geotecnia (planilha de teste)', () => {
  it('1.000 m² com 10 cm -> 667 furos', () => {
    const out = run(furos)
    expect(out.ok).toBe(true)
    expect(Number(out.resultado?.valor)).toBe(667)
    expect(out.resultado?.unidade).toBe('1')
  })

  it('1.000 m² com 10 cm -> 100 m³ de injeção', () => {
    const out = run(injecao)
    expect(out.ok).toBe(true)
    expect(Number(out.resultado?.valor)).toBe(100)
    expect(out.resultado?.unidade).toBe('m3')
  })

  it('667 fechamentos de furo usam a mesma regra dos furos', () => {
    const out = run({ ...furos, label: 'Fechamentos' })
    expect(Number(out.resultado?.valor)).toBe(667)
  })

  it('1.000 m² de limpeza', () => {
    const out = run(limpeza)
    expect(Number(out.resultado?.valor)).toBe(1000)
  })

  it('mostra a origem de cada número (memória do cálculo)', () => {
    const out = run(injecao)
    expect(out.passos?.length).toBe(1)
    expect(out.passos?.[0].resultado).toEqual({ valor: '100', unidade: 'm3' })
  })
})

describe('modelo da família', () => {
  it('aceita o modelo de geotecnia completo', () => {
    const model: BudgetModel = {
      code: 'geo-teste',
      family: 'geotecnia',
      fields: FIELDS,
      items: [furos, injecao, { ...furos, label: 'Fechamentos' }, limpeza],
    }
    expect(validateBudgetModel(model)).toBe('')
  })

  it('recusa campo repetido e item sem unidade', () => {
    const model: BudgetModel = {
      code: 'x',
      family: 'geotecnia',
      fields: [FIELDS[0], { ...FIELDS[0], name: 'AREA' }],
      items: [],
    }
    expect(validateBudgetModel(model)).toContain('repetido')
    const semUnidade: BudgetModel = { ...model, fields: [FIELDS[0]], items: [{ ...limpeza, output_unit: '' }] }
    expect(validateBudgetModel(semUnidade)).toContain('unidade do item')
  })

  it('recusa condição com campo vazio', () => {
    const bad: BudgetItem = {
      ...limpeza,
      rule: {
        kind: 'if',
        field: '',
        compare: 'gt',
        value: '10',
        unit: 'cm',
        then: limpeza.rule,
        otherwise: limpeza.rule,
      },
    }
    const model: BudgetModel = {
      code: 'x',
      family: 'geotecnia',
      fields: FIELDS,
      items: [bad],
    }
    expect(validateBudgetModel(model)).toContain('condição')
  })
})
