import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 (fatia 2) - RED/GREEN-P2-007A: prova o compilador que roda no SERVIDOR
// (pocketbase/hooks/lib/budget_rule.js), nao so o do cliente. O caso de
// referencia de geotecnia e o mesmo da planilha de teste.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const RULE_SOURCE = readFileSync(path.join(HOOKS, 'lib/budget_rule.js'), 'utf8')
const ENGINE_SOURCE = readFileSync(path.join(HOOKS, 'lib/decimal_engine.js'), 'utf8')

const mod = { exports: {} as Record<string, unknown> }
const ENGINE = new Function(
  `${ENGINE_SOURCE.replace(/module\.exports\s*=\s*\{[^}]*\}\s*$/, '')}; return ENGINE;`,
)()

type RULE = {
  compile: (expr: unknown, depth?: number) => { ok: boolean; ast?: unknown; error?: string }
  normalizeUnit: (raw: unknown) => string
  calculateModel: (
    engine: unknown,
    model: { fields: unknown[]; items: unknown[] },
    values: Record<string, string>,
  ) => {
    ok: boolean
    error?: string
    falhas?: number
    total?: number
    itens?: Array<{
      label: string
      ok: boolean
      erro?: string
      resultado?: { valor: string; unidade: string }
      passos?: Array<{ resultado: { valor: string; unidade: string } }>
    }>
  }
}
new Function('module', 'exports', RULE_SOURCE)(mod, mod.exports)
const RULE = mod.exports as unknown as RULE

const FIELDS = [
  { name: 'area', unit: 'm2', required: true },
  { name: 'profundidade_concreto', unit: 'm', required: true },
]

const ITEMS = [
  {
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
  },
  {
    label: 'Injecao',
    output_unit: 'm3',
    precision: 2,
    rounding: 'half-up',
    rule: {
      kind: 'op',
      op: 'mul',
      left: { kind: 'field', field: 'area' },
      right: { kind: 'field', field: 'profundidade_concreto' },
    },
  },
  {
    label: 'Limpeza',
    output_unit: 'm2',
    precision: 2,
    rounding: 'half-up',
    rule: { kind: 'field', field: 'area' },
  },
]

const VALUES = { area: '1000', profundidade_concreto: '0.1' }

describe('compilador do servidor (budget_rule.js)', () => {
  it('normaliza m² e m³ igual ao cliente', () => {
    expect(RULE.normalizeUnit('m²')).toBe('m2')
    expect(RULE.normalizeUnit('m³')).toBe('m3')
    expect(RULE.normalizeUnit('kg/m²')).toBe('kg/m2')
  })

  it('recusa operacao fora da lista fechada', () => {
    const out = RULE.compile({ kind: 'op', op: 'pow', left: { kind: 'field', field: 'area' } })
    expect(out.ok).toBe(false)
    expect(out.error).toContain('desconhecida')
  })

  it('recusa profundidade de aninhamento acima de 16', () => {
    let expr: Record<string, unknown> = { kind: 'field', field: 'area' }
    for (let i = 0; i < 20; i++) {
      expr = { kind: 'op', op: 'add', left: expr, right: { kind: 'number', value: '1', unit: '1' } }
    }
    expect(RULE.compile(expr, 0).ok).toBe(false)
  })

  it('reproduz o caso de referencia de geotecnia inteiro', () => {
    const out = RULE.calculateModel(ENGINE, { fields: FIELDS, items: ITEMS }, VALUES)
    expect(out.ok).toBe(true)
    expect(out.falhas).toBe(0)
    expect(out.total).toBe(3)
    const byLabel = (label: string) => out.itens?.find((i) => i.label === label)
    expect(Number(byLabel('Furos')?.resultado?.valor)).toBe(667)
    expect(Number(byLabel('Injecao')?.resultado?.valor)).toBe(100)
    expect(Number(byLabel('Limpeza')?.resultado?.valor)).toBe(1000)
    expect(byLabel('Injecao')?.passos?.length).toBe(1)
  })

  it('devolve erro por item sem derrubar os demais', () => {
    const bad = [
      ...ITEMS,
      {
        label: 'Quebrado',
        output_unit: '1',
        precision: 0,
        rounding: 'half-up',
        rule: { kind: 'op', op: 'div', left: { kind: 'field', field: 'area' }, right: { kind: 'number', value: '0', unit: 'm2' } },
      },
    ]
    const out = RULE.calculateModel(ENGINE, { fields: FIELDS, items: bad }, VALUES)
    // `ok` do conjunto reflete as falhas: um item quebrado nao pode deixar o
    // resultado global parecendo bom (era o que mascarava o defeito de 01/12).
    expect(out.ok).toBe(false)
    expect(out.falhas).toBe(1)
    expect(out.itens?.find((i) => i.label === 'Quebrado')?.ok).toBe(false)
    expect(Number(out.itens?.find((i) => i.label === 'Furos')?.resultado?.valor)).toBe(667)
  })

  it('ausencia nao vira zero (campo obrigatorio nao preenchido)', () => {
    const out = RULE.calculateModel(ENGINE, { fields: FIELDS, items: ITEMS }, { area: '1000' })
    expect(out.falhas).toBeGreaterThan(0)
    expect(out.itens?.find((i) => i.label === 'Injecao')?.ok).toBe(false)
  })
})
