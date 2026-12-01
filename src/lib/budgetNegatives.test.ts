import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 (fatia 3) - RED-P2-007A: negativas com motivo real e campo exato.
// Prova a conferencia de unidade homologada, dimensao e faixa que roda no
// servidor (pocketbase/hooks/lib/budget_rule.js).
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const load = (rel: string) => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(path.join(HOOKS, rel), 'utf8'))(mod, mod.exports)
  return mod.exports as Record<string, any>
}
const RULE = load('lib/budget_rule.js')

// App falso: devolve as unidades homologadas que o teste declara.
const fakeApp = (units: Array<{ code: string; dimension: string }>) => ({
  findRecordsByFilter: () => units.map((u) => ({ getString: (f: string) => u[f as 'code' | 'dimension'] })),
})

const CAMPO = (name: string, unit: string, extra: Record<string, unknown> = {}) => ({
  name,
  unit,
  required: false,
  min: '',
  max: '',
  ...extra,
})
const ITEM = (label: string, unit: string) => ({ label, output_unit: unit })

describe('dimensao derivada do codigo da unidade (C7)', () => {
  it('classifica as unidades que a planilha usa', () => {
    expect(RULE.dimensaoDe('m2')).toBe('area')
    expect(RULE.dimensaoDe('m3')).toBe('volume')
    expect(RULE.dimensaoDe('cm')).toBe('comprimento')
    expect(RULE.dimensaoDe('kg/m2')).toBe('massa/area')
    expect(RULE.dimensaoDe('1')).toBe('adimensional')
  })

  it('contagem e adimensional; codigo inventado nao tem dimensao', () => {
    // Decisao de 01/12/2026: contagem (un) e adimensional, para "ralos em un"
    // ter unidade valida. Codigo que nao corresponde a grandeza nenhuma continua
    // sem dimensao e e recusado no cadastro.
    expect(RULE.dimensaoDe('un')).toBe('adimensional')
    expect(RULE.dimensaoDe('galão')).toBe('')
    expect(RULE.dimensaoDe('x/y/z')).toBe('')
  })
})

describe('unidade nao homologada (negativa)', () => {
  const units = [
    { code: 'm2', dimension: 'area' },
    { code: 'm', dimension: 'comprimento' },
  ]

  it('aceita quando todas as unidades estao homologadas', () => {
    const out = RULE.checkUnitsHomologadas(
      fakeApp(units),
      [CAMPO('area', 'm2')],
      [ITEM('limpeza', 'm2')],
    )
    expect(out).toEqual([])
  })

  it('recusa unidade fora do cadastro homologado, com o campo exato', () => {
    const out = RULE.checkUnitsHomologadas(
      fakeApp(units),
      [CAMPO('altura', 'cm')],
      [ITEM('limpeza', 'm2')],
    )
    expect(out).toHaveLength(1)
    expect(out[0].codigo).toBe('unit_not_homologado')
    expect(out[0].campo).toBe('campo altura')
  })

  it('recusa item com unidade nao homologada', () => {
    const out = RULE.checkUnitsHomologadas(
      fakeApp(units),
      [CAMPO('area', 'm2')],
      [ITEM('kits', 'galão')],
    )
    expect(out[0].campo).toBe('item kits')
    expect(out[0].codigo).toBe('unit_not_homologado')
  })

  it('sem nenhuma unidade homologada, nao bloqueia (projeto comeca vazio)', () => {
    expect(RULE.checkUnitsHomologadas(fakeApp([]), [CAMPO('x', 'cm')], [])).toEqual([])
  })
})

describe('dimensao incompativel (negativa)', () => {
  it('recusa quando o cadastro diz area e o codigo e comprimento', () => {
    const units = [{ code: 'cm', dimension: 'area' }]
    const out = RULE.checkUnitsHomologadas(fakeApp(units), [CAMPO('altura', 'cm')], [])
    expect(out[0].codigo).toBe('unit_dimension_mismatch')
    expect(out[0].mensagem).toContain('area')
    expect(out[0].mensagem).toContain('comprimento')
  })

  it('aceita massa/area em kg/m2', () => {
    const units = [{ code: 'kg/m2', dimension: 'massa/area' }]
    expect(RULE.checkUnitsHomologadas(fakeApp(units), [CAMPO('taxa', 'kg/m2')], [])).toEqual([])
  })
})

describe('faixa e ausencia (negativa)', () => {
  const campos = [
    CAMPO('area', 'm2', { required: true }),
    CAMPO('espessura', 'mm', { min: '1', max: '10' }),
  ]

  it('aceita dentro da faixa', () => {
    expect(RULE.checkRanges(campos, { area: '100', espessura: '2' })).toEqual([])
  })

  it('recusa obrigatorio ausente (ausencia nao vira zero)', () => {
    const out = RULE.checkRanges(campos, { espessura: '2' })
    expect(out[0].codigo).toBe('input_missing')
    expect(out[0].campo).toBe('area')
  })

  it('recusa abaixo do minimo e acima do maximo', () => {
    expect(RULE.checkRanges(campos, { area: '100', espessura: '0.5' })[0].codigo).toBe(
      'value_below_min',
    )
    expect(RULE.checkRanges(campos, { area: '100', espessura: '20' })[0].codigo).toBe(
      'value_above_max',
    )
  })

  it('recusa valor nao numerico com mensagem propria', () => {
    const out = RULE.checkRanges(campos, { area: '100', espessura: 'dois' })
    expect(out[0].codigo).toBe('value_invalid')
  })

  it('campo opcional vazio nao gera problema', () => {
    expect(RULE.checkRanges(campos, { area: '100' })).toEqual([])
  })
})

describe('servidor nao avalia codigo enviado', () => {
  it('recusa operacao que nao esta na lista fechada', () => {
    const out = RULE.compile({ kind: 'op', op: 'eval', left: { kind: 'field', field: 'area' } })
    expect(out.ok).toBe(false)
  })
})
