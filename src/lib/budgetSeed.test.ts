import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 (fatia 2) - RED/GREEN-P2-007A contra a PLANILHA REAL da Mercogeo.
// As regras de pocketbase/hooks/lib/budget_seeds.js foram copiadas das celulas
// da aba ORCAMENTARIA; aqui se prova que o motor compartilhado (T2.5) reproduz
// os mesmos numeros que a planilha produz, com a conversao de unidade correta.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const ENGINE = new Function(
  `${readFileSync(path.join(HOOKS, 'lib/decimal_engine.js'), 'utf8').replace(/module\.exports\s*=\s*\{[^}]*\}\s*$/, '')}; return ENGINE;`,
)()
const RULE = (() => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(path.join(HOOKS, 'lib/budget_rule.js'), 'utf8'))(
    mod,
    mod.exports,
  )
  return mod.exports as unknown as {
    calculateModel: (
      engine: unknown,
      model: { fields: unknown[]; items: unknown[] },
      values: Record<string, string>,
    ) => {
      ok: boolean
      falhas: number
      itens: Array<{ label: string; ok: boolean; erro?: string; resultado?: { valor: string } }>
    }
  }
})()
const SEEDS = (() => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(path.join(HOOKS, 'lib/budget_seeds.js'), 'utf8'))(
    mod,
    mod.exports,
  )
  return mod.exports as unknown as {
    MODELOS: Array<{ code: string; fields: unknown[]; items: unknown[] }>
  }
})()

const modelo = (code: string) => SEEDS.MODELOS.find((m) => m.code === code)!
const valor = (out: ReturnType<typeof RULE.calculateModel>, label: string) =>
  out.itens.find((i) => i.label === label)?.resultado?.valor

describe('modelos derivados da planilha real', () => {
  it('as duas familias tem campos e itens', () => {
    for (const code of ['geotecnia', 'poliureia']) {
      const m = modelo(code)
      expect(m.fields.length).toBeGreaterThan(0)
      expect(m.items.length).toBeGreaterThan(0)
    }
  })

  it('nenhum item do seed falha no compilador do servidor', () => {
    for (const code of ['geotecnia', 'poliureia']) {
      const m = modelo(code)
      const values: Record<string, string> = {}
      for (const f of m.fields as Array<{ name: string }>) values[f.name] = '1'
      const out = RULE.calculateModel(ENGINE, m, values)
      expect(out.ok).toBe(true)
      const quebrados = out.itens.filter((i) => !i.ok).map((i) => `${i.label}: ${i.erro}`)
      expect(quebrados).toEqual([])
    }
  })
})

describe('geotecnia - reproduz a planilha', () => {
  // J3=1000 m2, J4=10 cm, J7=12 estacas, J8=3 m, J9=1000 m2, J10=10 cm
  const VALUES = {
    area: '1000',
    altura_cm: '10',
    num_estacas: '12',
    prof_estaca: '3',
    area_batidas: '1000',
    altura_batidas_cm: '10',
  }

  it('kits de nivelamento: 1000 x 0.10 x 75 / 450 = 16,67 -> 17', () => {
    // A planilha com J3=1000, J4=10 daria ROUNDUP(1000*0.1*75/450,0) = 17.
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(valor(out, 'Kits de nivelamento')).toBe('17')
  })

  it('kits de estaca: 12 x 3 / 36 = 1 (igual a planilha real, V6=1)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(valor(out, 'Kits de estaca')).toBe('1')
  })

  it('batidas: truncar(raiz(1000)/1.5)^2 = 441', () => {
    // raiz(1000)=31.62 -> /1.5=21.08 -> 21 -> 21^2=441
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(valor(out, 'Batidas')).toBe('441')
  })

  it('caso de referencia da T2.19: 1000 m2 com 10 cm', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), VALUES)
    expect(valor(out, 'Furos')).toBe('667')
    expect(Number(valor(out, 'Injecao'))).toBe(100)
    expect(valor(out, 'Fechamentos de furo')).toBe('667')
    expect(Number(valor(out, 'Limpeza'))).toBe(1000)
  })

  it('injecao usa a altura em metros (10 cm = 0.1 m)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), {
      ...VALUES,
      area: '100',
      altura_cm: '5',
    })
    expect(Number(valor(out, 'Injecao'))).toBe(5)
  })
})

describe('poliureia - reproduz a planilha', () => {
  it('kg = area x espessura x 1.1 e kits = kg/369', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '100',
      espessura_mm: '2',
      area_primer_normal: '100',
      area_primer_metalico: '90',
    })
    expect(Number(valor(out, 'Poliureia (kg)'))).toBe(220)
    expect(valor(out, 'Kits de poliureia')).toBe('1')
    expect(Number(valor(out, 'Primer normal (kg)'))).toBe(40)
    expect(Number(valor(out, 'Primer metalico (kg)'))).toBe(5)
  })

  it('kits arredondam para cima (600 kg -> 2 kits)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '300',
      espessura_mm: '2',
      area_primer_normal: '0',
      area_primer_metalico: '0',
    })
    expect(Number(valor(out, 'Poliureia (kg)'))).toBe(660)
    expect(valor(out, 'Kits de poliureia')).toBe('2')
  })
})
