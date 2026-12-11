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
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-nivelamento'), {
      area: VALUES.area,
      altura_cm: VALUES.altura_cm,
    })
    expect(val(out, 'Kits de nivelamento')).toBe(2)
  })

  it('kits de estaca = 3 (V6: ROUNDUP(32*3/36))', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-estaqueamento'), {
      metros_estaca: '96',
    })
    expect(val(out, 'Kits de estaca')).toBe(3)
  })

  it('kits de preenchimento = 3 (V10, com 40 batidas)', () => {
    // T2.28: a entrada de preenchimento passou a ser `batidas` (contagem), nao
    // `altura_batidas_cm`. O valor 40 vem da celula J10 da planilha.
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-preenchimento'), {
      area: VALUES.area_batidas,
      batidas: VALUES.altura_batidas_cm,
    })
    expect(val(out, 'Kits de preenchimento')).toBe(3)
  })

  it('total de kits do set = 8 (J11 = V2+V6+V10)', () => {
    const niv = RULE.calculateModel(ENGINE, modelo('geotecnia-nivelamento'), {
      area: VALUES.area,
      altura_cm: VALUES.altura_cm,
    })
    const est = RULE.calculateModel(ENGINE, modelo('geotecnia-estaqueamento'), {
      metros_estaca: '96',
    })
    const pre = RULE.calculateModel(ENGINE, modelo('geotecnia-preenchimento'), {
      area: VALUES.area_batidas,
      batidas: VALUES.altura_batidas_cm,
    })
    const total =
      val(niv, 'Kits de nivelamento') +
      val(est, 'Kits de estaca') +
      val(pre, 'Kits de preenchimento')
    expect(total).toBe(8)
  })

  it('nenhuma das tres falha com dados reais', () => {
    const casos: Array<[string, Record<string, string>]> = [
      ['geotecnia-nivelamento', { area: VALUES.area, altura_cm: VALUES.altura_cm }],
      ['geotecnia-estaqueamento', { metros_estaca: '96' }],
      ['geotecnia-preenchimento', { area: VALUES.area_batidas, batidas: VALUES.altura_batidas_cm }],
    ]
    for (const [code, values] of casos) {
      const out = RULE.calculateModel(ENGINE, modelo(code), values)
      expect({ code, falhas: out.itens.filter((i) => !i.ok).map((i) => i.label) }).toEqual({
        code,
        falhas: [],
      })
    }
  })
})

describe('legado: o modelo `geotecnia` nao e apagado pela 0094', () => {
  // Ele existe no BANCO (v3, com os itens do caso de referencia da T2.19) mas
  // nao no seed. `budget_reference_cases` aponta para `model_code='geotecnia'`,
  // entao apagar o modelo derrubaria o caso. A 0094 preserva.
  // A prova de que ele segue calculando o caso obrigatorio e' feita no preview
  // (ver artifacts/t228-provas.md), aqui so se trava a decisao no codigo.
  it('a migration 0094 nao apaga o modelo geotecnia', () => {
    const fonte = readFileSync(
      path.resolve(__dirname, '../../pocketbase/migrations/0094_modelos_geotecnia_por_composicao.js'),
      'utf8',
    )
    const linhasDeDelete = fonte
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .filter((l) => l.includes('app.delete') || l.includes("findFirstRecordByData('budget_models', 'code', 'geotecnia')"))
      .filter((l) => l.includes("'geotecnia'") && !l.includes('geotecnia-'))
    expect(linhasDeDelete).toEqual([])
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

  it('tambores de poliureia = 1 (W15: ROUNDUP(328.35/375))', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Tambores de poliureia')).toBe(1)
  })

  it('primer normal = 79,6 kg (V16 = 199*0.4)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Primer normal (kg)')).toBeCloseTo(79.6, 2)
  })

  it('embalagens de primer normal = 6 (W16: ROUNDUP(79.6/(10+5)))', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Embalagens de primer normal')).toBe(6)
  })

  it('primer metalico zero nao quebra e da 0 embalagem (J18=0)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(val(out, 'Primer metalico (kg)')).toBe(0)
    expect(val(out, 'Embalagens de primer metalico')).toBe(0)
  })

  it('nenhum item falha com dados reais', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), VALUES)
    expect(out.itens.filter((i) => !i.ok).map((i) => i.label)).toEqual([])
  })
})
