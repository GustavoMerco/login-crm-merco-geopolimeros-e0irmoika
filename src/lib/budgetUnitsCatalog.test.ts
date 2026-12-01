import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 - prova do catalogo tecnico de unidades (migration 0057).
// A tabela `units` alimenta a negativa de unidade homologada e a de dimensao,
// entao cada unidade do catalogo tem de ter dimensao derivavel do proprio
// codigo e classificacao coerente com o que ela mede.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const load = (rel: string) => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(path.join(HOOKS, rel), 'utf8'))(mod, mod.exports)
  return mod.exports as Record<string, any>
}
const RULE = load('lib/budget_rule.js')

// O mesmo catalogo da migration 0057, com a dimensao esperada por grupo.
const CATALOGO: Array<[string, string]> = [
  ['1', 'adimensional'],
  ['un', 'adimensional'],
  ['und', 'adimensional'],
  ['unid', 'adimensional'],
  ['pc', 'adimensional'],
  ['m', 'comprimento'],
  ['cm', 'comprimento'],
  ['mm', 'comprimento'],
  ['km', 'comprimento'],
  ['m2', 'area'],
  ['cm2', 'area'],
  ['mm2', 'area'],
  ['m3', 'volume'],
  ['l', 'volume'],
  ['ml', 'volume'],
  ['kg', 'massa'],
  ['g', 'massa'],
  ['t', 'massa'],
  ['kg/m2', 'massa/area'],
  ['kg/m3', 'massa/volume'],
  ['h', 'tempo'],
  ['dia', 'tempo'],
]

describe('catalogo de unidades (0057)', () => {
  it('toda unidade do catalogo tem dimensao derivavel do codigo', () => {
    for (const [code, esperada] of CATALOGO) {
      expect({ code, dim: RULE.dimensaoDe(code) }).toEqual({ code, dim: esperada })
    }
  })

  it('dimensoes do catalogo estao na lista fechada da tabela units', () => {
    const VALIDAS = RULE.DIMENSOES
    for (const [code] of CATALOGO) {
      expect({ code, ok: VALIDAS.includes(RULE.dimensaoDe(code)) }).toEqual({ code, ok: true })
    }
  })

  it('contagem nao vira grandeza fisica', () => {
    expect(RULE.dimensaoDe('un')).toBe('adimensional')
    expect(RULE.dimensaoDe('pc')).toBe('adimensional')
  })

  it('codigo inventado continua sem dimensao', () => {
    expect(RULE.dimensaoDe('galão')).toBe('')
    expect(RULE.dimensaoDe('x/y/z')).toBe('')
  })

  it('expoente do codigo decide area/volume (cm2, mm3)', () => {
    expect(RULE.dimensaoDe('cm2')).toBe('area')
    expect(RULE.dimensaoDe('mm3')).toBe('volume')
  })
})

describe('o catalogo cobre o que os modelos usam', () => {
  it('todos os modelos semeados passam na negativa de unidade', () => {
    const SEEDS = load('lib/budget_seeds.js')
    const fakeApp = {
      findRecordsByFilter: () =>
        CATALOGO.map(([code, dim]) => ({ getString: (f: string) => (f === 'code' ? code : dim) })),
    }
    for (const modelo of SEEDS.MODELOS as Array<{ code: string; fields: any[]; items: any[] }>) {
      const problemas = RULE.checkUnitsHomologadas(fakeApp, modelo.fields, modelo.items)
      expect({ code: modelo.code, problemas }).toEqual({ code: modelo.code, problemas: [] })
    }
  })
})
