// T2.19 - PARIDADE entre a regra do cliente e a do servidor.
//
// A comparação existe duas vezes: src/lib/referenceCase.ts (a tela mostra) e
// pocketbase/hooks/budget_reference_run.js (o servidor decide). Duas cópias
// podem divergir em silêncio — e a que decide é a do servidor. Este teste executa
// o HOOK DE VERDADE com um app falso e exige o mesmo veredito do comparador.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { compararCaso, type ItemEsperado } from './referenceCase'

const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const FONTE = readFileSync(path.join(HOOKS, 'budget_reference_run.js'), 'utf8')

type Saida = {
  aprovado: boolean
  dentro: number
  fora: number
  itens: Array<{ label: string; situacao: string; diferenca: string; obtido: string }>
}

// Registro falso do PocketBase: o hook relê o caso dentro da transação para
// gravar o resultado, então precisa aceitar set/get. Os getters customizados
// vêm DEPOIS do espalhamento para não serem sobrescritos pelos genéricos.
const registroFalso = (
  dados: Record<string, unknown>,
  getString: (k: string) => unknown,
  getInt: (k: string) => unknown,
) => ({
  ...dados,
  set: () => undefined,
  getString,
  getInt,
})

/** Roda o hook e captura o corpo devolvido por e.json. */
function rodarHook(entrada: {
  modelCode: string
  modelVersion: number
  inputs: Record<string, string>
  expected: ItemEsperado[]
  campos: unknown[]
  itens: unknown[]
  role?: string
}): Saida {
  let capturado: Saida | null = null
  let erroDeRota = ''

  const caso = registroFalso(
    {
      id: 'abcdefghijklmno',
      model_code: entrada.modelCode,
      model_version: entrada.modelVersion,
      label: 'rotulo do caso',
    },
    (k: string) =>
      k === 'inputs'
        ? JSON.stringify(entrada.inputs)
        : k === 'expected'
          ? JSON.stringify(entrada.expected)
          : k === 'model_code'
            ? entrada.modelCode
            : 'rotulo do caso',
    () => entrada.modelVersion,
  )

  const modelo = registroFalso(
    { code: entrada.modelCode, version: entrada.modelVersion },
    (k: string) =>
      k === 'fields' ? JSON.stringify(entrada.campos) : JSON.stringify(entrada.itens),
    () => entrada.modelVersion,
  )

  const app: Record<string, unknown> = {
    findRecordById: (colecao: string) => (colecao === 'budget_models' ? modelo : caso),
    findRecordsByFilter: (colecao: string) => {
      if (colecao === 'role_permissions') return [{ getBool: () => true }]
      if (colecao === 'budget_models') return [modelo]
      return []
    },
    findCollectionByNameOrId: () => ({}),
    save: () => undefined,
  }
  app.runInTransaction = (fn: (a: unknown) => void) => fn(app)

  const env: Record<string, unknown> = {
    $app: app,
    $apis: { requireAuth: () => ({}) },
    Record: function (this: Record<string, unknown>) {
      this.set = () => undefined
      this.id = 'novo'
    },
    routerAdd: (_m: string, _r: string, handler: (e: unknown) => unknown) => {
      try {
        handler({
          auth: {
            id: 'usuario_teste',
            getString: (c: string) => (c === 'role' ? (entrada.role ?? 'engenharia') : ''),
          },
          request: { pathValue: () => 'abcdefghijklmno' },
          json: (_s: number, corpo: Saida) => {
            capturado = corpo
            return corpo
          },
          badRequestError: (m: string) => {
            erroDeRota = '400 ' + m
          },
          notFoundError: (m: string) => {
            erroDeRota = '404 ' + m
          },
          forbiddenError: (m: string) => {
            erroDeRota = '403 ' + m
          },
        })
      } catch (e) {
        erroDeRota = 'THROW ' + (e as Error).message
      }
    },
  }

  const nomes = Object.keys(env)
  // eslint-disable-next-line no-new-func
  new Function(...nomes, FONTE)(...nomes.map((n) => env[n]))

  if (!capturado) throw new Error('Hook não devolveu corpo. ' + erroDeRota)
  return capturado
}

const CAMPOS = [
  { name: 'area', unit: 'm2', required: true },
  { name: 'altura_cm', unit: 'cm', required: true },
]

const rup = (operand: unknown, places = '0') => ({
  kind: 'round',
  op: 'roundUp',
  places,
  operand,
})
const campo = (f: string) => ({ kind: 'field', field: f })
const num = (v: string, u: string) => ({ kind: 'number', value: v, unit: u })
const op = (o: string, left: unknown, right: unknown) => ({ kind: 'op', op: o, left, right })

const ITENS = [
  {
    label: 'Furos',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', campo('area'), num('1.5', 'm2'))),
  },
  {
    label: 'Injecao',
    output_unit: 'm3',
    precision: 2,
    rounding: 'half-up',
    rule: op('mul', campo('area'), op('mul', campo('altura_cm'), num('0.01', 'm/cm'))),
  },
  {
    label: 'Fechamentos de furo',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', campo('area'), num('1.5', 'm2'))),
  },
  {
    label: 'Limpeza',
    output_unit: 'm2',
    precision: 2,
    rounding: 'half-up',
    rule: campo('area'),
  },
]

const INPUTS = { area: '1000', altura_cm: '10' }

const ESPERADO: ItemEsperado[] = [
  { label: 'Furos', valor: '667', unidade: '1', tolerancia: '0' },
  { label: 'Injecao', valor: '100.00', unidade: 'm3', tolerancia: '0' },
  { label: 'Fechamentos de furo', valor: '667', unidade: '1', tolerancia: '0' },
  { label: 'Limpeza', valor: '1000.00', unidade: 'm2', tolerancia: '0' },
]

const rodar = (expected: ItemEsperado[], inputs: Record<string, string> = INPUTS) =>
  rodarHook({
    modelCode: 'geotecnia',
    modelVersion: 2,
    inputs,
    expected,
    campos: CAMPOS,
    itens: ITENS,
  })

describe('paridade cliente ⇄ servidor no caso de referência', () => {
  it('o servidor aprova o caso de referência obrigatório (1.000 m² com 10 cm)', () => {
    const saida = rodar(ESPERADO)
    expect(saida.aprovado).toBe(true)
    expect(saida.dentro).toBe(4)
    expect(saida.fora).toBe(0)

    const furos = saida.itens.find((i) => i.label === 'Furos')!
    expect(furos.obtido).toBe('667')
    expect(furos.diferenca).toBe('0')
    expect(furos.situacao).toBe('dentro')
  })

  it('diferença acima da tolerância reprova e mostra o número', () => {
    const saida = rodar([{ label: 'Injecao', valor: '98.50', unidade: 'm3', tolerancia: '0' }])
    expect(saida.aprovado).toBe(false)
    const item = saida.itens[0]
    expect(item.situacao).toBe('fora')
    expect(item.diferenca).toBe('1.50') // preserva a precisão da planilha
  })

  it('tolerância declarada absorve diferença pequena', () => {
    const saida = rodar([{ label: 'Injecao', valor: '100.50', unidade: 'm3', tolerancia: '1' }])
    expect(saida.aprovado).toBe(true)
    expect(saida.itens[0].situacao).toBe('dentro')
  })

  it('unidade divergente reprova mesmo com número igual', () => {
    const saida = rodar([{ label: 'Injecao', valor: '100.00', unidade: 'm2', tolerancia: '0' }])
    expect(saida.aprovado).toBe(false)
    expect(saida.itens[0].situacao).toBe('unidade_divergente')
  })

  it('item esperado que o modelo não tem reprova como ausente', () => {
    const saida = rodar([{ label: 'Inexistente', valor: '1', unidade: '1', tolerancia: '0' }])
    expect(saida.aprovado).toBe(false)
    expect(saida.itens[0].situacao).toBe('ausente')
  })

  it('campo obrigatório faltando reprova no servidor', () => {
    const saida = rodar(ESPERADO, { area: '1000' })
    expect(saida.aprovado).toBe(false)
  })

  it('cliente e servidor dão o mesmo veredito em todos os cenários', () => {
    const cenarios: ItemEsperado[][] = [
      ESPERADO,
      [{ label: 'Injecao', valor: '98.50', unidade: 'm3', tolerancia: '0' }],
      [{ label: 'Injecao', valor: '100.50', unidade: 'm3', tolerancia: '1' }],
      [{ label: 'Injecao', valor: '100.00', unidade: 'm2', tolerancia: '0' }],
      [{ label: 'Inexistente', valor: '1', unidade: '1', tolerancia: '0' }],
    ]

    for (const esperado of cenarios) {
      const saida = rodar(esperado)

      // Alimenta o comparador do cliente com o que o SERVIDOR calculou, para
      // isolar a regra de comparação (que é o que pode divergir).
      const obtidos = saida.itens.map((i) => ({
        label: i.label,
        ok: i.situacao === 'dentro' || i.situacao === 'fora',
        status: 'calculado',
        resultado: {
          valor: i.obtido,
          unidade: esperado.find((e) => e.label === i.label)?.unidade ?? '',
        },
      }))
      const cliente = compararCaso(esperado, obtidos)

      expect(cliente.aprovado, `cenário ${JSON.stringify(esperado[0])}`).toBe(saida.aprovado)
    }
  })
})
