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

describe('geotecnia — visita so com area e altura', () => {
  // E exatamente o que o Paulo fez na tela: area 1000 m2, altura 10 cm.
  const SO_AREA_E_ALTURA = { area: '1000', altura_cm: '10' }

  it('as 3 secao-opcionais ficam "nao_informado", nao em falha', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), SO_AREA_E_ALTURA)

    for (const label of ['Kits de estaca', 'Batidas', 'Kits de solucao']) {
      const item = out.itens.find((i) => i.label === label)!
      expect(item.status, `${label} deveria ser nao_informado`).toBe('nao_informado')
      expect(item.ok, `${label} nao pode ser contado como falha`).toBe(false)
    }
  })

  it('nenhuma falha quando o que falta e campo opcional', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), SO_AREA_E_ALTURA)
    expect(out.falhas).toBe(0)
  })

  it('conta 5 calculados e 3 nao informados (e o que a tela deve dizer)', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), SO_AREA_E_ALTURA)
    expect(out.calculados).toBe(5)
    expect(out.naoInformados).toBe(3)
    expect(out.total).toBe(8)
  })

  it('as 5 do caso de referencia continuam corretas', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), SO_AREA_E_ALTURA)
    const val = (label: string) => out.itens.find((i) => i.label === label)?.resultado?.valor
    expect(val('Kits de nivelamento')).toBe('17')
    expect(val('Furos')).toBe('667')
    expect(val('Injecao')).toBe('100.00')
    expect(val('Fechamentos de furo')).toBe('667')
    expect(val('Limpeza')).toBe('1000.00')
  })

  it('o item nao informado diz QUAL campo preencher', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), SO_AREA_E_ALTURA)
    const estaca = out.itens.find((i) => i.label === 'Kits de estaca')!
    expect(estaca.faltando).toEqual(['num_estacas', 'prof_estaca'])
    expect(estaca.status).toBe('nao_informado')
  })

  it('preenchendo os opcionais, os 8 calculam', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), {
      area: '1000',
      altura_cm: '10',
      num_estacas: '12',
      prof_estaca: '3',
      area_batidas: '1000',
      altura_batidas_cm: '10',
    })
    expect(out.calculados).toBe(8)
    expect(out.naoInformados).toBe(0)
    expect(out.falhas).toBe(0)
  })
})

describe('as negativas de verdade NAO viram "nao_informado"', () => {
  it('campo OBRIGATORIO ausente continua sendo input_missing', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), { area: '1000' })
    expect(out.ok).toBe(false)
    expect(out.falhas).toBeGreaterThan(0)
    const injecao = out.itens.find((i) => i.label === 'Injecao')!
    expect(injecao.ok).toBe(false)
    expect(injecao.status).not.toBe('nao_informado')
    expect(injecao.codigo).toBe('input_missing')
    expect(injecao.campo).toBe('altura_cm')
  })

  it('sem obrigatorio, nenhum item e dado como calculado', () => {
    const out = RULE.calculateModel(ENGINE, modelo('geotecnia'), { area: '1000' })
    expect(out.itens.filter((i) => i.ok)).toHaveLength(0)
  })

  it('poliureia sem os dois primer opcionais calcula os 2 obrigatorios', () => {
    const out = RULE.calculateModel(ENGINE, modelo('poliureia'), {
      area: '199',
      espessura_mm: '1.5',
    })
    expect(out.falhas).toBe(0)
    expect(out.calculados).toBe(2)
    expect(out.naoInformados).toBe(4)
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
