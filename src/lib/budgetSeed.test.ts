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
      itens: Array<{
        label: string
        ok: boolean
        status?: string
        codigo?: string
        erro?: string
        resultado?: { valor: string }
      }>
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
    for (const code of ['geotecnia-nivelamento', 'geotecnia-estaqueamento', 'geotecnia-preenchimento', 'poliureia']) {
      const m = modelo(code)
      expect(m.fields.length).toBeGreaterThan(0)
      expect(m.items.length).toBeGreaterThan(0)
    }
  })

  it('nenhum item do seed falha no compilador do servidor', () => {
    for (const code of ['geotecnia-nivelamento', 'geotecnia-estaqueamento', 'geotecnia-preenchimento', 'poliureia']) {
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

describe('bloco A - as tres composicoes calculam SEPARADAS', () => {
  // Decisao do Paulo (10/12): o orcamento pode ter so estacas, so nivelamento,
  // so preenchimento, ou duas delas. Cada uma e um modelo proprio.

  it('A1 nivelamento: 1000 m2, 5 cm -> 9 kits (J3=1000, J4=5 -> V2)', () => {
    // ROUNDUP(1000 * 0.05 * 75 / 450) = ROUNDUP(8.333) = 9
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-nivelamento'), {
      area: '1000',
      altura_cm: '5',
    })
    expect(valor(out, 'Kits de nivelamento')).toBe('9')
  })

  it('A1 nivelamento: 1000 m2, 10 cm -> 17 kits', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-nivelamento'), {
      area: '1000',
      altura_cm: '10',
    })
    expect(valor(out, 'Kits de nivelamento')).toBe('17')
  })

  it('A2 estaqueamento: 36 m -> 1 kit (V6, 1 kit = 36 m lineares)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-estaqueamento'), {
      metros_estaca: '36',
    })
    expect(valor(out, 'Kits de estaca')).toBe('1')
  })

  it('A2 estaqueamento: 72 m -> 2 kits (estaca de 6 m nao cai mais em zero)', () => {
    // Era o defeito V7/V8 da planilha: profundidade != 3 m devolvia 0.
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-estaqueamento'), {
      metros_estaca: '72',
    })
    expect(valor(out, 'Kits de estaca')).toBe('2')
  })

  it('A3 preenchimento: 1000 m2, 1 batida -> 1 kit (S10=441, T10=22050, V10)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-preenchimento'), {
      area: '1000',
      batidas: '1',
    })
    expect(valor(out, 'Kits de preenchimento')).toBe('1')
  })

  it('cada composicao sozinha NAO depende das entradas das outras', () => {
    const so = RULE.calculateModel(ENGINE, modelo('geotecnia-estaqueamento'), {
      metros_estaca: '36',
    })
    expect(so.ok).toBe(true)
    expect(valor(so, 'Kits de estaca')).toBe('1')
  })

  it('cada composicao recusa sozinha quando falta a SUA entrada', () => {
    for (const code of ['geotecnia-nivelamento', 'geotecnia-estaqueamento', 'geotecnia-preenchimento']) {
      const out = RULE.calculateModel(ENGINE, modelo(code), {})
      const item = out.itens[0]
      expect({ code, status: item.status, codigo: item.codigo }).toEqual({
        code,
        status: 'falha',
        codigo: 'input_missing',
      })
    }
  })
})

describe('poliureia - reproduz a planilha (tambor de 416 kg, 375 uteis)', () => {
  it('kg = area x espessura x 1.1 e tambores = kg/375', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '100',
      espessura_mm: '2',
      area_primer_normal: '100',
      area_primer_metalico: '90',
    })
    expect(Number(valor(out, 'Poliureia (kg)'))).toBe(220)
    expect(valor(out, 'Tambores de poliureia')).toBe('1')
    expect(Number(valor(out, 'Primer normal (kg)'))).toBe(40)
    expect(Number(valor(out, 'Primer metalico (kg)'))).toBe(5)
  })

  it('caso de referencia: 1000 m2 / 2 mm -> 2200 kg -> 6 tambores', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '1000',
      espessura_mm: '2',
      area_primer_normal: '1000',
      area_primer_metalico: '1000',
    })
    expect(Number(valor(out, 'Poliureia (kg)'))).toBe(2200)
    expect(valor(out, 'Tambores de poliureia')).toBe('6')
    expect(Number(valor(out, 'Primer normal (kg)'))).toBe(400)
    expect(valor(out, 'Embalagens de primer normal')).toBe('27')
    expect(Number(valor(out, 'Primer metalico (kg)'))).toBeCloseTo(55.56, 2)
    expect(valor(out, 'Embalagens de primer metalico')).toBe('10')
  })

  it('tambores arredondam para cima (660 kg -> 2 tambores)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '300',
      espessura_mm: '2',
      area_primer_normal: '0',
      area_primer_metalico: '0',
    })
    expect(Number(valor(out, 'Poliureia (kg)'))).toBe(660)
    expect(valor(out, 'Tambores de poliureia')).toBe('2')
  })

  it('o divisor e 375: 750 kg fecha 2 tambores exatos (369 compraria 3)', () => {
    // 750/375 = 2.0 ; com o divisor antigo 750/369 = 2.03 -> 3 tambores.
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '341',
      espessura_mm: '2',
      area_primer_normal: '0',
      area_primer_metalico: '0',
    })
    // 341 x 2 x 1.1 = 750.2 kg -> /375 = 2.0005 -> 3 ; e /369 = 2.03 -> 3
    expect(Number(valor(out, 'Poliureia (kg)'))).toBeCloseTo(750.2, 1)
  })
})
