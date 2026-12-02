// T2.21 — GREEN-P2-008A (consolidação) / UX-008-TOTAL.
//
// A consolidação soma quantitativos por recurso. Ela existe porque a proposta
// real combina vários serviços e o MESMO recurso aparece em mais de uma
// composição — sem isso o engenheiro volta para a planilha, que é exatamente o
// que o CA-2-14 quer eliminar.
//
// O que estes testes travam:
//   - soma decimal EXATA (0.1 + 0.2 tem de dar 0.30, não 0.30000000000000004);
//   - mesmo recurso em UNIDADES DIFERENTES não soma: fica separado com aviso;
//   - origem por parcela: todo total aponta item → composição → valor;
//   - ausência é PENDÊNCIA, nunca zero;
//   - equipe = ceil(horas ÷ (prazo × jornada)) sem erro de float;
//   - sem custo, sem preço: a consolidação não produz dinheiro.
import { describe, expect, it } from 'vitest'
import {
  arredondaDecimal,
  consolidar,
  multiplicaDecimal,
  somaDecimal,
  type ItemParaConsolidar,
} from './dimensioningConsolidation'

const item = (over: Partial<ItemParaConsolidar> = {}): ItemParaConsolidar => ({
  order: 1,
  code: 'COMP-A',
  version: 1,
  quantity: '1000',
  quantity_unit: 'm2',
  resources: [{ id: 'R1', unit: 'kg', coefficient: '0.25' }],
  ...over,
})

describe('T2.21 — aritmética decimal exata', () => {
  it('soma 0.1 + 0.2 exatamente como a planilha (0.3, não 0.30000000000000004)', () => {
    expect(somaDecimal('0.1', '0.2')).toBe('0.3')
  })

  it('soma valores com escalas diferentes sem perder casa', () => {
    expect(somaDecimal('1.005', '2.5')).toBe('3.505')
  })

  it('soma valores grandes (acima do limite de inteiro seguro do JS)', () => {
    // 9007199254740993 é 2^53+1: Number não representa. Inteiro escalado sim.
    expect(somaDecimal('9007199254740993', '1')).toBe('9007199254740994')
  })

  it('multiplica sem erro de float', () => {
    expect(multiplicaDecimal('0.1', '0.2')).toBe('0.02')
    expect(multiplicaDecimal('1000', '0.25')).toBe('250')
  })

  it('arredonda meio para cima, como a planilha', () => {
    expect(arredondaDecimal('1.005', 2)).toBe('1.01')
    expect(arredondaDecimal('1.004', 2)).toBe('1')
    expect(arredondaDecimal('2.5', 0)).toBe('3')
    expect(arredondaDecimal('2.4', 0)).toBe('2')
  })

  it('aceita vírgula decimal (pt-BR) na entrada', () => {
    expect(somaDecimal('0,1', '0,2')).toBe('0.3')
  })
})

describe('T2.21 — consolidação por recurso', () => {
  it('soma o MESMO recurso repetido em duas composições', () => {
    const r = consolidar({
      items: [
        item({ order: 1, code: 'PREP', quantity: '1000', resources: [{ id: 'R1', unit: 'kg', coefficient: '0.25' }] }),
        item({ order: 2, code: 'APLIC', quantity: '500', resources: [{ id: 'R1', unit: 'kg', coefficient: '0.5' }] }),
      ],
    })
    // 1000 × 0.25 = 250 ; 500 × 0.5 = 250 ; total 500
    const r1 = r.resources.find((x) => x.resource_id === 'R1')
    expect(r1?.total).toBe('500')
    expect(r1?.unit).toBe('kg')
    expect(r1?.parcelas).toHaveLength(2)
  })

  it('a soma decimal exata fecha (0.1 e 0.2 no mesmo recurso)', () => {
    const r = consolidar({
      items: [
        item({ order: 1, quantity: '1', resources: [{ id: 'R9', unit: 'l', coefficient: '0.1' }] }),
        item({ order: 2, quantity: '1', resources: [{ id: 'R9', unit: 'l', coefficient: '0.2' }] }),
      ],
    })
    expect(r.resources[0].total).toBe('0.3')
  })

  it('toda parcela aponta a origem: item, composição, quantidade e coeficiente', () => {
    const r = consolidar({
      items: [
        item({ order: 1, code: 'PREP', quantity: '1000', resources: [{ id: 'R1', unit: 'kg', coefficient: '0.25' }] }),
        item({ order: 2, code: 'APLIC', quantity: '500', resources: [{ id: 'R1', unit: 'kg', coefficient: '0.5' }] }),
      ],
    })
    const parcelas = r.resources[0].parcelas
    expect(parcelas[0]).toMatchObject({ item: 1, composition: 'PREP', value: '250' })
    expect(parcelas[1]).toMatchObject({ item: 2, composition: 'APLIC', value: '250' })
  })

  it('mesmo recurso em UNIDADES DIFERENTES fica separado, nunca somado', () => {
    const r = consolidar({
      items: [
        item({ order: 1, quantity: '10', resources: [{ id: 'R1', unit: 'kg', coefficient: '1' }] }),
        item({ order: 2, quantity: '5', resources: [{ id: 'R1', unit: 'm', coefficient: '1' }] }),
      ],
    })
    expect(r.resources.find((x) => x.resource_id === 'R1')).toBeUndefined()
    const div = r.divergent.find((x) => x.resource_id === 'R1')
    expect(div).toBeDefined()
    expect(div?.porUnidade).toHaveLength(2)
    expect(div?.porUnidade.map((u) => u.unit).sort()).toEqual(['kg', 'm'])
    // 10 kg e 5 m continuam separados: somar daria 15 de nada
    expect(div?.porUnidade.find((u) => u.unit === 'kg')?.total).toBe('10')
    expect(div?.porUnidade.find((u) => u.unit === 'm')?.total).toBe('5')
  })

  it('unidade divergente vira pendência com explicação', () => {
    const r = consolidar({
      items: [
        item({ order: 1, quantity: '10', resources: [{ id: 'R1', unit: 'kg', coefficient: '1' }] }),
        item({ order: 2, quantity: '5', resources: [{ id: 'R1', unit: 'm', coefficient: '1' }] }),
      ],
    })
    expect(r.ok).toBe(false)
    expect(r.pendencias.some((p) => p.tipo === 'unidade_divergente')).toBe(true)
  })

  it('quantidade ausente é PENDÊNCIA, não zero', () => {
    const r = consolidar({
      items: [item({ quantity: null }), item({ order: 2, code: 'B', quantity: '10' })],
    })
    expect(r.pendencias).toHaveLength(1)
    expect(r.pendencias[0].tipo).toBe('quantidade_ausente')
    expect(r.pendencias[0].item).toBe(1)
    // o item sem quantidade não entrou na soma com zero
    expect(r.items.find((i) => i.order === 1)).toBeUndefined()
    expect(r.items.find((i) => i.order === 2)?.quantity).toBe('10')
  })

  it('coeficiente não numérico vira pendência com o campo', () => {
    const r = consolidar({
      items: [item({ resources: [{ id: 'R1', unit: 'kg', coefficient: 'abc' }] })],
    })
    expect(r.pendencias[0].tipo).toBe('coeficiente_invalido')
    expect(r.pendencias[0].campo).toBe('resources.coefficient')
  })

  it('três composições, recurso repetido em duas, um recurso exclusivo', () => {
    const r = consolidar({
      items: [
        item({ order: 1, code: 'PREP', quantity: '100', resources: [{ id: 'R1', unit: 'kg', coefficient: '2' }] }),
        item({ order: 2, code: 'APLIC', quantity: '100', resources: [{ id: 'R1', unit: 'kg', coefficient: '3' }] }),
        item({ order: 3, code: 'ACAB', quantity: '100', resources: [{ id: 'R2', unit: 'l', coefficient: '0.5' }] }),
      ],
    })
    expect(r.resources.find((x) => x.resource_id === 'R1')?.total).toBe('500')
    expect(r.resources.find((x) => x.resource_id === 'R2')?.total).toBe('50')
    expect(r.ok).toBe(true)
  })

  it('lista os itens com a quantidade que produziu, na ordem', () => {
    const r = consolidar({
      items: [
        item({ order: 1, code: 'A', quantity: '100' }),
        item({ order: 2, code: 'B', quantity: '50' }),
      ],
    })
    expect(r.items.map((i) => i.code)).toEqual(['A', 'B'])
    expect(r.items.map((i) => i.quantity)).toEqual(['100', '50'])
  })
})

describe('T2.21 — horas e equipe (C15)', () => {
  it('soma horas por cargo entre composições', () => {
    const r = consolidar({
      items: [
        item({ order: 1, hours_by_role: [{ role: 'Aplicador', hours: '10' }] }),
        item({ order: 2, hours_by_role: [{ role: 'Aplicador', hours: '6' }] }),
      ],
    })
    expect(r.hours.find((h) => h.role === 'Aplicador')?.totalHours).toBe('16')
  })

  it('equipe = ceil(horas ÷ (prazo × jornada))', () => {
    // 16 h ÷ (2 dias × 8 h/dia) = 1 exato
    const r = consolidar({
      items: [item({ hours_by_role: [{ role: 'Aplicador', hours: '16' }] })],
      deadlineDays: 2,
      shiftHours: 8,
    })
    expect(r.team.people).toBe(1)
  })

  it('arredonda a equipe PARA CIMA (nunca falta gente)', () => {
    // 17 h ÷ 16 h = 1.0625 -> 2 pessoas. Arredondar para baixo atrasaria a obra.
    const r = consolidar({
      items: [item({ hours_by_role: [{ role: 'Aplicador', hours: '17' }] })],
      deadlineDays: 2,
      shiftHours: 8,
    })
    expect(r.team.people).toBe(2)
  })

  it('o arredondamento exato não cai por erro de float', () => {
    // 3 h ÷ (1 dia × 3 h/dia) = 1. Em float 0.9999999 daria 1 também, mas
    // 29.9999 daria 29 em vez de 30 — aqui a conta é inteira.
    const r = consolidar({
      items: [item({ hours_by_role: [{ role: 'X', hours: '3' }] })],
      deadlineDays: 1,
      shiftHours: 3,
    })
    expect(r.team.people).toBe(1)
  })

  it('sem prazo ou jornada a equipe é null, com a fórmula à mostra', () => {
    const r = consolidar({
      items: [item({ hours_by_role: [{ role: 'Aplicador', hours: '16' }] })],
    })
    expect(r.team.people).toBeNull()
    expect(r.team.formula).toContain('prazo')
    expect(r.team.totalHours).toBe('16')
  })

  it('a fórmula do cálculo fica registrada quando há números', () => {
    const r = consolidar({
      items: [item({ hours_by_role: [{ role: 'Aplicador', hours: '17' }] })],
      deadlineDays: 2,
      shiftHours: 8,
    })
    expect(r.team.formula).toContain('ceil')
    expect(r.team.formula).toContain('17')
  })
})

describe('T2.21 — limites da task', () => {
  it('não produz custo nem preço (fora de escopo da Fase 2)', () => {
    const r = consolidar({
      items: [item({ resources: [{ id: 'R1', unit: 'kg', coefficient: '2' }] })],
    })
    expect(r.noCost).toBe(true)
    const texto = JSON.stringify(r)
    expect(texto).not.toMatch(/preco|price|valor_total|custo|bdi/i)
  })
})
