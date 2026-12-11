import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 - itens cujo campo de entrada e OPCIONAL.
//
// Defeito encontrado pelo Paulo no preview em 01/12/2026: a tela de previa
// mostrou "Modelo geotecnia v2 - 5 de 8 itens calculados" com TRES linhas
// vermelhas ("Informe num_estacas; ausencia nao vira zero.") logo depois de
// calcular com area e altura preenchidas. O calculo estava certo; a APRESENTACAO
// tratava como falha o que e uma secao nao preenchida.
//
// Regra: se TODAS as entradas obrigatorias estao preenchidas, o item que depende
// de campo opcional vazio tem o status "nao_informado" - nao e falha, nao entra
// na contagem de itens calculados, e a tela mostra em cinza o que preencher para
// te-lo. Ja as NEGATIVAS de verdade (unidade nao homologada, dimensao, faixa,
// valor invalido) continuam sendo falha, com o mesmo codigo e motivo.
//
// Este arquivo tambem guarda o portao do NOME DOS ARQUIVOS de hook, que foi a
// causa raiz do 404: `budget_models_list.js` passava no QA e nao registrava rota.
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
    total: number
    calculados: number
    naoInformados: number
    falhas: number
    itens: Array<{
      label: string
      ok: boolean
      status?: string
      erro?: string
      codigo?: string
      campo?: string
      faltando?: string[]
      resultado?: { valor: string; unidade: string }
    }>
  }
}
const SEEDS = load('lib/budget_seeds.js') as unknown as {
  MODELOS: Array<{ code: string; fields: unknown[]; items: unknown[] }>
}
const modelo = (code: string) => SEEDS.MODELOS.find((m) => m.code === code)!

// T2.28 (10/12/2026): o bloco A deixou de ser UM modelo de seis campos e virou
// TRES modelos independentes (nivelamento, estaqueamento, preenchimento), porque
// uma proposta real pode ter so uma delas. Entao "campo opcional vazio" agora
// existe so na poliureia (os dois primers). Nas tres da geotecnia, toda entrada
// e obrigatoria PARA AQUELA composicao - e falta-la recusa so ela, sem derrubar
// as outras.
describe('geotecnia — cada composicao sozinha', () => {
  it('cada uma calcula sem depender das entradas das outras', () => {
    const casos: Array<[string, Record<string, string>, string, string]> = [
      ['geotecnia-nivelamento', { area: '1000', altura_cm: '5' }, 'Kits de nivelamento', '9'],
      ['geotecnia-estaqueamento', { metros_estaca: '36' }, 'Kits de estaca', '1'],
      ['geotecnia-preenchimento', { area: '1000', batidas: '1' }, 'Kits de preenchimento', '1'],
    ]
    for (const [code, values, label, esperado] of casos) {
      const out = RULE.calculateModel(ENGINE, modelo(code), values)
      expect({ code, ok: out.ok }).toEqual({ code, ok: true })
      expect({ code, valor: out.itens.find((i) => i.label === label)?.resultado?.valor }).toEqual({
        code,
        valor: esperado,
      })
    }
  })

  it('falta a SUA entrada recusa so ela (input_missing, nao nao_informado)', () => {
    const casos: Array<[string, string]> = [
      ['geotecnia-nivelamento', 'area'],
      ['geotecnia-estaqueamento', 'metros_estaca'],
      ['geotecnia-preenchimento', 'area'],
    ]
    for (const [code, campo] of casos) {
      const out = RULE.calculateModel(ENGINE, modelo(code), {})
      expect({ code, ok: out.ok }).toEqual({ code, ok: false })
      const item = out.itens[0]
      expect({ code, codigo: item.codigo, campo: item.campo }).toEqual({
        code,
        codigo: 'input_missing',
        campo,
      })
    }
  })

  it('nenhuma composicao do bloco A tem campo opcional', () => {
    for (const code of [
      'geotecnia-nivelamento',
      'geotecnia-estaqueamento',
      'geotecnia-preenchimento',
    ]) {
      const m = modelo(code) as unknown as { fields: Array<{ required?: boolean }> }
      const opcionais = m.fields.filter((f) => f.required !== true)
      expect({ code, opcionais: opcionais.length }).toEqual({ code, opcionais: 0 })
    }
  })
})

describe('poliureia — os dois primers continuam OPCIONAIS', () => {
  it('sem os primer, os 2 obrigatorios calculam e os 4 ficam nao_informado', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '199',
      espessura_mm: '1.5',
    })
    expect(out.falhas).toBe(0)
    expect(out.calculados).toBe(2)
    expect(out.naoInformados).toBe(4)
  })

  it('o item nao informado diz QUAL campo preencher', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '199',
      espessura_mm: '1.5',
    })
    const normal = out.itens.find((i) => i.label === 'Embalagens de primer normal')!
    expect(normal.status).toBe('nao_informado')
    expect(normal.faltando).toEqual(['area_primer_normal'])
  })

  it('preenchendo os dois, os 6 calculam', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '1000',
      espessura_mm: '2',
      area_primer_normal: '1000',
      area_primer_metalico: '1000',
    })
    expect(out.calculados).toBe(6)
    expect(out.naoInformados).toBe(0)
    expect(out.falhas).toBe(0)
  })
})

describe('as negativas de verdade NAO viram "nao_informado"', () => {
  it('campo OBRIGATORIO ausente continua sendo input_missing', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-nivelamento'), { area: '1000' })
    expect(out.ok).toBe(false)
    expect(out.falhas).toBeGreaterThan(0)
    const item = out.itens[0]
    expect(item.ok).toBe(false)
    expect(item.status).not.toBe('nao_informado')
    expect(item.codigo).toBe('input_missing')
    expect(item.campo).toBe('altura_cm')
  })

  it('sem obrigatorio, nenhum item e dado como calculado', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia-nivelamento'), { area: '1000' })
    expect(out.itens.filter((i) => i.ok)).toHaveLength(0)
  })
})

describe('portao do nome dos arquivos de hook', () => {
  // Causa raiz do 404 de 01/12/2026: hooks cujo nome repete o prefixo da rota
  // (`budget_models_list.js` para /budget-models) passam no QA mas o runtime nao
  // registra a rota. O nome tem que ser a ACAO sozinha: budget_list.js.
  const PREFIXOS_PROIBIDOS = ['budget_models_', 'units_reactivate_', 'catalog_create_']

  it('nenhum hook comeca com o prefixo da colecao que repete', () => {
    const nomes = readdirSync(HOOKS).filter((n) => n.endsWith('.js'))
    const ruins = nomes.filter((n) => PREFIXOS_PROIBIDOS.some((p) => n.startsWith(p)))
    expect(ruins, `hooks com nome que nao registra rota: ${ruins.join(', ')}`).toEqual([])
  })

  it('as rotas de modelo existem nos arquivos com nome curto', () => {
    const nomes = readdirSync(HOOKS)
    expect(nomes).toContain('budget_list.js')
    expect(nomes).toContain('budget_read.js')
    expect(nomes).toContain('budget_calculate.js')
    expect(nomes).not.toContain('budget_models_list.js')
    expect(nomes).not.toContain('budget_models_read.js')
    expect(nomes).not.toContain('budget_models_calculate.js')
  })
})
