import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 - prova da migration 0056 (correcao do seed e das unidades).
// Duas coisas que o preview revelou e que este teste trava para nao voltarem:
//   1) todo modelo semeado usa unidades que precisam estar homologadas;
//   2) a dimensao declarada de cada unidade bate com o codigo.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const load = (rel: string) => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(path.join(HOOKS, rel), 'utf8'))(mod, mod.exports)
  return mod.exports as Record<string, any>
}
const RULE = load('lib/budget_rule.js')
const SEEDS = load('lib/budget_seeds.js')

// A mesma constante da migration 0056.
const UNIDADES = [
  { code: '1', dimension: 'adimensional' },
  { code: 'm', dimension: 'comprimento' },
  { code: 'cm', dimension: 'comprimento' },
  { code: 'mm', dimension: 'comprimento' },
  { code: 'm2', dimension: 'area' },
  { code: 'm3', dimension: 'volume' },
  { code: 'kg', dimension: 'massa' },
]

describe('migration 0056 — unidades homologadas', () => {
  it('a dimensao declarada de cada unidade bate com o codigo', () => {
    for (const unidade of UNIDADES) {
      expect({ code: unidade.code, dim: RULE.dimensaoDe(unidade.code) }).toEqual({
        code: unidade.code,
        dim: unidade.dimension,
      })
    }
  })

  it('cobre TODA unidade usada pelos modelos semeados', () => {
    const usadas = new Set<string>()
    for (const modelo of SEEDS.MODELOS as Array<{ fields: any[]; items: any[] }>) {
      for (const f of modelo.fields) usadas.add(RULE.normalizeUnit(f.unit))
      for (const i of modelo.items) usadas.add(RULE.normalizeUnit(i.output_unit))
    }
    const homologadas = new Set(UNIDADES.map((u) => u.code))
    const faltando = [...usadas].filter((u) => !homologadas.has(u))
    expect(faltando).toEqual([])
  })

  it('com as unidades homologadas, o modelo passaria na negativa de unidade', () => {
    const fakeApp = {
      findRecordsByFilter: () =>
        UNIDADES.map((u) => ({
          getString: (f: string) => (f === 'code' ? u.code : u.dimension),
        })),
    }
    for (const modelo of SEEDS.MODELOS as Array<{ fields: any[]; items: any[] }>) {
      expect(RULE.checkUnitsHomologadas(fakeApp, modelo.fields, modelo.items)).toEqual([])
    }
  })
})

describe('conteudo dos modelos (revisado na T2.28, 10/12/2026)', () => {
  it('poliureia tem os 6 itens, incluindo os 2 de embalagem de primer', () => {
    const poli = (SEEDS.MODELOS as Array<{ code: string; items: any[] }>).find(
      (m) => m.code === 'poliureia',
    )!
    const labels = poli.items.map((i) => i.label)
    expect(labels).toContain('Embalagens de primer normal')
    expect(labels).toContain('Embalagens de primer metalico')
    expect(labels).toHaveLength(6)
  })

  it('geotecnia sao TRES modelos, um item cada', () => {
    // Antes era um modelo de 8 itens; a decisao do Paulo na T2.28 e que cada
    // composicao (nivelamento, estaqueamento, preenchimento) calcule sozinha,
    // porque a proposta pode ter so uma delas.
    const geo = (SEEDS.MODELOS as Array<{ code: string; items: any[] }>).filter((m) =>
      m.code.startsWith('geotecnia-'),
    )
    expect(geo.map((m) => m.code).sort()).toEqual([
      'geotecnia-estaqueamento',
      'geotecnia-nivelamento',
      'geotecnia-preenchimento',
    ])
    for (const m of geo) expect({ code: m.code, itens: m.items.length }).toEqual({ code: m.code, itens: 1 })
  })
})
