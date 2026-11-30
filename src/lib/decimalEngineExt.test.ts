import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 (fatia 1) - extensoes do motor decimal exigidas pela C15:
// arredondar para cima/baixo, raiz (decimal com escala interna), maximo/minimo e
// condicao "se campo > valor entao ... senao ...". O motor continua em
// pocketbase/hooks/lib/decimal_engine.js: este teste le o MESMO texto que o JSVM.
const ENGINE_PATH = path.resolve(__dirname, '../../pocketbase/hooks/lib/decimal_engine.js')
const ENGINE_SOURCE = readFileSync(ENGINE_PATH, 'utf8')
const BLOCK = ENGINE_SOURCE.replace(/module\.exports\s*=\s*\{[^}]*\}\s*$/, '')

type Outcome = {
  ok: boolean
  codigo?: string
  campo?: string
  resultado?: { valor: string; unidade: string }
  passos?: Array<{ operacao: string; resultado: { valor: string; unidade: string } }>
}
type Engine = {
  calculate: (ast: unknown, contract: unknown, values: unknown) => Outcome
}

const ENGINE = new Function(`${BLOCK}; return ENGINE;`)() as Engine

const lit = (value: string, unit = '1') => ({ type: 'literal', value, unit })
const inp = (name: string) => ({ type: 'input', name })
const op = (type: string, a: unknown, b: unknown) => ({ type, operands: [a, b] })
const contract = (extra: Record<string, unknown> = {}) => ({
  inputs: [],
  output_unit: '1',
  precision: 2,
  rounding: 'half-up',
  ...extra,
})

describe('T2.18 - arredondar para cima e para baixo (C15)', () => {
  it('round up: 2.011 -> 2.02', () => {
    const out = ENGINE.calculate(op('roundUp', lit('2.011'), lit('2')), contract(), {})
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('2.02')
  })

  it('round down: 2.019 -> 2.01', () => {
    const out = ENGINE.calculate(op('roundDown', lit('2.019'), lit('2')), contract(), {})
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('2.01')
  })

  it('round up em valor exato nao inventa casa', () => {
    const out = ENGINE.calculate(op('roundUp', lit('2'), lit('2')), contract(), {})
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('2.00')
  })

  it('recusa casa negativa', () => {
    const out = ENGINE.calculate(op('roundUp', lit('2.01'), lit('-1')), contract(), {})
    expect(out.ok).toBe(false)
    expect(out.codigo).toBe('round_places_invalid')
  })

  it('recusa casa acima do limite do contrato', () => {
    const out = ENGINE.calculate(op('roundUp', lit('2.01'), lit('13')), contract(), {})
    expect(out.ok).toBe(false)
    expect(out.codigo).toBe('round_places_invalid')
  })
})

describe('T2.18 - raiz com escala interna (C15)', () => {
  it('raiz quadrada exata: 144 -> 12', () => {
    const out = ENGINE.calculate(op('sqrt', lit('144'), lit('1')), contract(), {})
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('12.00')
  })

  it('raiz nao exata arredonda pela precisao do contrato: sqrt(2) -> 1.41', () => {
    const out = ENGINE.calculate(op('sqrt', lit('2'), lit('1')), contract(), {})
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('1.41')
  })

  it('recusa raiz de numero negativo', () => {
    const out = ENGINE.calculate(op('sqrt', lit('-4'), lit('1')), contract(), {})
    expect(out.ok).toBe(false)
    expect(out.codigo).toBe('sqrt_negative')
  })
})

describe('T2.18 - maximo e minimo (C15)', () => {
  it('max escolhe o maior', () => {
    const out = ENGINE.calculate(op('max', lit('3'), lit('7')), contract(), {})
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('7.00')
  })

  it('min escolhe o menor', () => {
    const out = ENGINE.calculate(op('min', lit('3'), lit('7')), contract(), {})
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('3.00')
  })

  it('max exige unidades compativeis', () => {
    const out = ENGINE.calculate(
      op('max', lit('3', 'm2'), lit('7', 'kg')),
      contract({ output_unit: 'm2' }),
      {},
    )
    expect(out.ok).toBe(false)
    expect(out.codigo).toBe('unit_incompatible')
  })
})

describe('T2.18 - condicao "se campo > valor entao ... senao ..." (C15)', () => {
  it('condicao verdadeira escolhe o ramo "entao"', () => {
    const ast = {
      type: 'if',
      operands: [op('gt', inp('vazios'), lit('0')), lit('667'), lit('500')],
    }
    const out = ENGINE.calculate(
      ast,
      contract({ inputs: [{ name: 'vazios', unit: '1' }], output_unit: '1', precision: 0 }),
      { vazios: '3' },
    )
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('667')
  })

  it('condicao falsa escolhe o ramo "senao"', () => {
    const ast = {
      type: 'if',
      operands: [op('gt', inp('vazios'), lit('0')), lit('667'), lit('500')],
    }
    const out = ENGINE.calculate(
      ast,
      contract({ inputs: [{ name: 'vazios', unit: '1' }], output_unit: '1', precision: 0 }),
      { vazios: '0', },
    )
    // zero nao e permitido por padrao -> precisa allow_zero
    expect(out.ok).toBe(false)
    expect(out.codigo).toBe('input_zero_not_allowed')
  })

  it('com allow_zero, a condicao falsa escolhe "senao"', () => {
    const ast = {
      type: 'if',
      operands: [op('gt', inp('vazios'), lit('0')), lit('667'), lit('500')],
    }
    const out = ENGINE.calculate(
      ast,
      contract({
        inputs: [{ name: 'vazios', unit: '1', allow_zero: true }],
        output_unit: '1',
        precision: 0,
      }),
      { vazios: '0' },
    )
    expect(out.ok).toBe(true)
    expect(out.resultado?.valor).toBe('500')
  })

  it('condicao exige exatamente 3 operandos', () => {
    const out = ENGINE.calculate({ type: 'if', operands: [lit('1'), lit('2')] }, contract(), {})
    expect(out.ok).toBe(false)
    expect(out.codigo).toBe('ast_invalid')
  })

  it('comparacao com unidades incompativeis e recusada', () => {
    const ast = { type: 'if', operands: [op('gt', lit('1', 'm2'), lit('1', 'kg')), lit('1'), lit('0')] }
    const out = ENGINE.calculate(ast, contract(), {})
    expect(out.ok).toBe(false)
    expect(out.codigo).toBe('unit_incompatible')
  })
})
