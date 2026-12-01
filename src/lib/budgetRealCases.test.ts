import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18/T2.19 - paridade contra DUAS PROPOSTAS REAIS ja consolidadas:
//   geotecnia: NR2026110 - USINA DE CO2 - AMBEV PIRAI/RJ
//   poliureia: NR2026101 REV02 - CONDOMINIO BLUE TREE PREMIUM - SAO PAULO/SP
// Os valores de entrada e os resultados esperados foram lidos das celulas da
// aba ORCAMENTARIA de cada planilha. Este e o caso real que a T2.19 pede.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const ENGINE = new Function(
  `${readFileSync(path.join(HOOKS, 'lib/decimal_engine.js'), 'utf8').replace(/module\.exports\s*=\s*\{[^}]*\}\s*$/, '')}; return ENGINE;`,
)()
const load = (rel: string) => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(path.join(HOOKS, rel), 'utf8'))(mod, mod.exports)
  return mod.exports as Record<string, unknown>
}
const RULE = load('lib/budget_rule.js') as unknown as {
  calculateModel: (
    engine: unknown,
    model: { fields: unknown[]; items: unknown[] },
    values: Record<string, string>,
  ) => {
    ok: boolean
    itens: Array<{ label: string; ok: boolean; erro?: string; resultado?: { valor: string } }>
  }
}
const SEEDS = load('lib/budget_seeds.js') as unknown as {
  MODELOS: Array<{ code: string; fields: unknown[]; items: unknown[] }>
}
const modelo = (code: string) => SEEDS.MODELOS.find((m) => m.code === code)!
const val = (out: ReturnType<typeof RULE.calculateModel>, label: string) =>
  Number(out.itens.find((i) => i.label === label)?.resultado?.valor)

describe('proposta real de geotecnia — AMBEV Pirai/RJ (NR2026110)', () => {
  // Celulas da planilha: J3=125.44 m2 (S42), J4=5.225647965847801 cm (T42*100),
  // J7=32 estacas, J8=3 m, J9=144 m2, J10=40 cm.
  //
  // ACHADO: J4 vem do Excel com 13 casas decimais e o motor aceita no maximo 12
  // (MAX_INPUT_DECIMALS). Na tela o campo e preenchido por uma pessoa com 2 a 4
  // casas, entao isso nao aparece em uso real - mas o importador de planilha vai
  // precisar arredondar a entrada. Aqui a altura entra com 6 casas, como a
  // planilha exibe.
  const VALUES = {
    area: '125.44',
    altura_cm: '5.225648',
    num_estacas: '32',
    prof_estaca: '3',
    area_batidas: '144',
    altura_batidas_cm: '40',
  }

  it('kits de nivelamento = 2 (V2 da planilha)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(val(out, 'Kits de nivelamento')).toBe(2)
  })

  it('kits de estaca = 3 (V6: ROUNDUP(32*3/36))', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(val(out, 'Kits de estaca')).toBe(3)
  })

  it('batidas = 64 (S10: raiz(144)/1.5 = 8, 8^2)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(val(out, 'Batidas')).toBe(64)
  })

  it('kits de solucao = 3 (V10)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(val(out, 'Kits de solucao')).toBe(3)
  })

  it('total de kits do set = 8 (J11 = V2+V6+V10)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    const total = val(out, 'Kits de nivelamento') + val(out, 'Kits de estaca') + val(out, 'Kits de solucao')
    expect(total).toBe(8)
  })

  it('nenhum item falha com dados reais', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(out.itens.filter((i) => !i.ok).map((i) => i.label)).toEqual([])
  })
})

describe('proposta real de poliureia — Blue Tree Premium (NR2026101 REV02)', () => {
  // Celulas da planilha: J15=199 m2, J16=1.5 mm, J17=199 m2, J18=0.
  const VALUES = {
    area: '199',
    espessura_mm: '1.5',
    area_primer_normal: '199',
    area_primer_metalico: '0',
  }

  it('poliureia = 328,35 kg (V15 = 199*1.5*1.1)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Poliureia (kg)')).toBeCloseTo(328.35, 2)
  })

  it('kits de poliureia = 1 (W15: ROUNDUP(328.35/369))', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Kits de poliureia')).toBe(1)
  })

  it('primer normal = 79,6 kg (V16 = 199*0.4)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Primer normal (kg)')).toBeCloseTo(79.6, 2)
  })

  it('kits de primer normal = 6 (W16: ROUNDUP(79.6/(10+5)))', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Kits de primer normal')).toBe(6)
  })

  it('primer metalico zero nao quebra e da 0 kit (J18=0)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Primer metalico (kg)')).toBe(0)
    expect(val(out, 'Kits de primer metalico')).toBe(0)
  })

  it('nenhum item falha com dados reais', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(out.itens.filter((i) => !i.ok).map((i) => i.label)).toEqual([])
  })
})
