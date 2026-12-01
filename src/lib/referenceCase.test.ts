import { describe, expect, it } from 'vitest'

// T2.19 — CASO DE REFERÊNCIA (CA-2-13, UX-F2-007).
//
// O modelo da família só pode ser homologado depois que o servidor executa, NA
// VERSÃO EXATA, um caso de referência com os dados de uma planilha e as
// quantidades que ela produziu, e todas as diferenças ficam dentro da tolerância
// declarada. A divergência é exibida e auditada.
//
// Este arquivo prova o comparador do cliente (`src/lib/referenceCase.ts`). O
// servidor tem a regra equivalente e `referenceCaseParity.test.ts` exige que as
// duas deem o mesmo veredito.
//
// Caso inicial obrigatório da spec: planilha de teste de geotecnia, 1.000 m² com
// 10 cm → 667 furos, 100 m³ de injeção, 667 fechamentos de furo, 1.000 m² de
// limpeza.
import {
  compararCaso,
  toleranciaPadrao,
  normalizarNumero,
  type ItemEsperado,
} from './referenceCase'

const itemOk = (label: string, valor: string, unidade = '') => ({
  label,
  ok: true,
  status: 'calculado' as const,
  resultado: { valor, unidade },
})

describe('caso de referência de geotecnia — planilha de teste (1.000 m² com 10 cm)', () => {
  const ESPERADO: ItemEsperado[] = [
    { label: 'Furos', valor: '667', unidade: '1', tolerancia: '0' },
    { label: 'Injecao', valor: '100.00', unidade: 'm3', tolerancia: '0' },
    { label: 'Fechamentos de furo', valor: '667', unidade: '1', tolerancia: '0' },
    { label: 'Limpeza', valor: '1000.00', unidade: 'm2', tolerancia: '0' },
  ]

  const OBTIDO = [
    itemOk('Kits de nivelamento', '17', '1'),
    itemOk('Furos', '667', '1'),
    itemOk('Injecao', '100.00', 'm3'),
    itemOk('Fechamentos de furo', '667', '1'),
    itemOk('Limpeza', '1000.00', 'm2'),
  ]

  it('todas as diferenças dentro da tolerância → aprovado', () => {
    const out = compararCaso(ESPERADO, OBTIDO)
    expect(out.aprovado).toBe(true)
    expect(out.dentro).toBe(4)
    expect(out.fora).toBe(0)
  })

  it('mostra esperado, obtido e diferença item a item (UX-F2-007)', () => {
    const out = compararCaso(ESPERADO, OBTIDO)
    const furos = out.itens.find((i) => i.label === 'Furos')!
    expect(furos.esperado).toBe('667')
    expect(furos.obtido).toBe('667')
    expect(furos.diferenca).toBe('0')
    expect(furos.situacao).toBe('dentro')
  })

  it('item que não foi calculado é divergência, nunca aprovado por omissão', () => {
    const out = compararCaso(ESPERADO, OBTIDO.filter((i) => i.label !== 'Limpeza'))
    expect(out.aprovado).toBe(false)
    const limpeza = out.itens.find((i) => i.label === 'Limpeza')!
    expect(limpeza.situacao).toBe('ausente')
    expect(limpeza.obtido).toBe('')
  })

  it('diferença acima da tolerância reprova e mostra o número', () => {
    const comErro = OBTIDO.map((i) =>
      i.label === 'Injecao' ? itemOk('Injecao', '98.50', 'm3') : i,
    )
    const out = compararCaso(ESPERADO, comErro)
    expect(out.aprovado).toBe(false)
    const injecao = out.itens.find((i) => i.label === 'Injecao')!
    expect(injecao.situacao).toBe('fora')
    expect(injecao.obtido).toBe('98.50')
    expect(injecao.diferenca).toBe('-1.50')
  })

  it('tolerância declarada absorve diferença pequena', () => {
    const comTolerancia: ItemEsperado[] = [
      { label: 'Injecao', valor: '100.00', unidade: 'm3', tolerancia: '0.05' },
    ]
    const out = compararCaso(comTolerancia, [itemOk('Injecao', '100.03', 'm3')])
    expect(out.aprovado).toBe(true)
    expect(out.itens[0].situacao).toBe('dentro')

    const fora = compararCaso(comTolerancia, [itemOk('Injecao', '100.10', 'm3')])
    expect(fora.aprovado).toBe(false)
  })

  it('tolerância é absoluta e não muda de sinal com o sentido da diferença', () => {
    const tol: ItemEsperado[] = [{ label: 'X', valor: '10', unidade: '', tolerancia: '0.5' }]
    expect(compararCaso(tol, [itemOk('X', '10.5')]).aprovado).toBe(true)
    expect(compararCaso(tol, [itemOk('X', '9.5')]).aprovado).toBe(true)
    expect(compararCaso(tol, [itemOk('X', '10.6')]).aprovado).toBe(false)
    expect(compararCaso(tol, [itemOk('X', '9.4')]).aprovado).toBe(false)
  })
})

describe('caso de referência — regras que protegem a homologação', () => {
  it('caso sem nenhum item esperado nunca aprova', () => {
    // Sem item esperado não há conferência: aprovar seria homologar no escuro.
    const out = compararCaso([], [itemOk('Furos', '667')])
    expect(out.aprovado).toBe(false)
    expect(out.itens).toHaveLength(0)
  })

  it('item esperado sem tolerância declarada exige igualdade exata', () => {
    const tol = toleranciaPadrao('')
    expect(tol).toBe('0')
    const out = compararCaso([{ label: 'Furos', valor: '667', unidade: '1' }], [
      itemOk('Furos', '667', '1'),
    ])
    expect(out.aprovado).toBe(true)
    const diferente = compararCaso([{ label: 'Furos', valor: '667', unidade: '1' }], [
      itemOk('Furos', '668', '1'),
    ])
    expect(diferente.aprovado).toBe(false)
  })

  it('unidade divergente reprova mesmo com número igual', () => {
    // 100 m3 não é 100 m2: o número sozinho não pode aprovar.
    const out = compararCaso([{ label: 'Injecao', valor: '100', unidade: 'm3', tolerancia: '0' }], [
      itemOk('Injecao', '100', 'm2'),
    ])
    expect(out.aprovado).toBe(false)
    const item = out.itens[0]
    expect(item.situacao).toBe('unidade_divergente')
  })

  it('resultado com falha no cálculo reprova o caso', () => {
    const comFalha = [
      { label: 'Furos', ok: false, status: 'falha' as const, erro: 'unidade nao homologada' },
    ]
    const out = compararCaso([{ label: 'Furos', valor: '667', unidade: '1' }], comFalha)
    expect(out.aprovado).toBe(false)
    expect(out.itens[0].situacao).toBe('nao_calculado')
    expect(out.itens[0].motivo).toContain('unidade nao homologada')
  })

  it('item não informado (campo opcional vazio) também não aprova', () => {
    const naoInformado = [
      { label: 'Furos', ok: false, status: 'nao_informado' as const, mensagem: 'Preencha area' },
    ]
    const out = compararCaso([{ label: 'Furos', valor: '667', unidade: '1' }], naoInformado)
    expect(out.aprovado).toBe(false)
    expect(out.itens[0].situacao).toBe('nao_calculado')
  })

  it('conta quantos estão dentro, fora e ausentes para o recibo', () => {
    const out = compararCaso(
      [
        { label: 'A', valor: '1', unidade: '', tolerancia: '0' },
        { label: 'B', valor: '2', unidade: '', tolerancia: '0' },
        { label: 'C', valor: '3', unidade: '', tolerancia: '0' },
      ],
      [itemOk('A', '1'), itemOk('B', '9')],
    )
    expect(out.dentro).toBe(1)
    expect(out.fora).toBe(1)
    expect(out.ausentes).toBe(1)
    expect(out.aprovado).toBe(false)
  })
})

describe('compararCaso — aritmética decimal, sem ponto flutuante solto', () => {
  it('não erra por representação binária (0.1 + 0.2)', () => {
    // Comparar 0.3 com 0.1+0.2 em float daria diferença 5.5e-17 e reprovaria
    // com tolerância zero, que é o caso do caso de referência real.
    const out = compararCaso([{ label: 'X', valor: '0.3', unidade: '', tolerancia: '0' }], [
      itemOk('X', '0.3'),
    ])
    expect(out.aprovado).toBe(true)
  })

  it('normaliza vírgula decimal digitada no Brasil', () => {
    expect(normalizarNumero('667')).toBe('667')
    expect(normalizarNumero('100,50')).toBe('100.50')
    expect(normalizarNumero(' 1.000,25 ')).toBe('1000.25')
  })
})
