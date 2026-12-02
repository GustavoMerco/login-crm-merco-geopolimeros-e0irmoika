// T2.4 — GREEN-P2-002B / REG-P2-002: só versões UTILIZÁVEIS aparecem.
//
// Rascunho, inativo e vencido não são utilizáveis — e esse é o critério da
// task, não um detalhe de tela. O teste executa o hook de verdade.
//
// ARMADILHA QUE ESTE TESTE EXISTE PARA PEGAR: vigência em data civil de
// America/Sao_Paulo. Às 21h de Brasília o UTC já é o dia seguinte; comparando
// em UTC cru, uma versão que vence hoje seria dada como vencida no fim da tarde
// e uma que vence amanhã ficaria de fora hoje à noite. O hook calcula a data
// por deslocamento de -3h, e o teste fixa o relógio nos dois lados da virada.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const FONTE = readFileSync(path.join(HOOKS, 'compositions_usable.js'), 'utf8')

type Versao = {
  id: string
  code: string
  family: string
  version: number
  status: string
  output_unit?: string
  source?: string
  fixture_ref?: string
  valid_from: string
  valid_until: string
  homologated_at?: string
  inputs?: string
  resources?: string
}

type Saida = {
  today: string
  family: string | null
  count: number
  items: Array<Record<string, unknown>>
  outOfWindow: Array<Record<string, unknown>>
}

const registro = (dados: Versao) => ({
  id: dados.id,
  getString: (campo: string) => {
    const v = (dados as Record<string, unknown>)[campo]
    return v === undefined || v === null ? '' : String(v)
  },
  getInt: (campo: string) => Number((dados as Record<string, unknown>)[campo] ?? 0),
})

function rodar(entrada: {
  versoes: Versao[]
  family?: string
  casos?: Array<Record<string, unknown>>
  /** Relógio em UTC (ISO). O hook aplica -3h para a data civil de Brasília. */
  agora?: string
}): Saida {
  if (entrada.agora) {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(entrada.agora))
  }

  const versoes = entrada.versoes.map(registro)
  const casos = (entrada.casos ?? []).map((c) => ({
    id: c.id,
    getString: (campo: string) => {
      const v = c[campo]
      return v === undefined || v === null ? '' : String(v)
    },
  }))

  const app: Record<string, unknown> = {
    findRecordsByFilter: (colecao: string) => {
      if (colecao === 'composition_versions') return versoes
      if (colecao === 'budget_reference_cases') return casos
      return []
    },
    findCollectionByNameOrId: () => ({}),
  }

  let saida: Saida | null = null
  const env: Record<string, unknown> = {
    $app: app,
    $apis: { requireAuth: () => ({}) },
    routerAdd: (_m: string, _r: string, handler: (e: unknown) => unknown) =>
      handler({
        auth: { id: 'u', getString: () => 'engenharia' },
        requestInfo: () => ({ query: entrada.family ? { family: entrada.family } : {} }),
        json: (_s: number, corpo: Saida) => {
          saida = corpo
          return corpo
        },
        badRequestError: (m: string) => {
          throw new Error('400 ' + m)
        },
      }),
  }
  const nomes = Object.keys(env)
  // eslint-disable-next-line no-new-func
  new Function(...nomes, FONTE)(...nomes.map((n) => env[n]))

  if (entrada.agora) vi.useRealTimers()
  if (!saida) throw new Error('hook não devolveu corpo')
  return saida
}

const base = (over: Partial<Versao>): Versao => ({
  id: 'aaaaaaaaaaaaaaa',
  code: 'geotecnia',
  family: 'geotecnia',
  version: 1,
  status: 'homologado',
  output_unit: 'm2',
  source: 'planilha',
  fixture_ref: 'FX-1',
  valid_from: '2026-01-01',
  valid_until: '2026-12-31',
  inputs: JSON.stringify([{ name: 'area', unit: 'm2' }]),
  resources: JSON.stringify([{ id: 'r1', unit: 'kg', coefficient: '1', source: 'p' }]),
  ...over,
})

describe('T2.4 — versões utilizáveis', () => {
  it('devolve a homologada vigente com o caso de referência aprovado', () => {
    const s = rodar({
      versoes: [base({})],
      casos: [
        {
          id: 'ccccccccccccccc',
          model_code: 'geotecnia',
          model_version: 1,
          label: 'Planilha de teste',
          status: 'aprovado',
          last_run_at: '2026-12-01 18:27:37.719Z',
          origem: 'planilha_teste',
        },
      ],
    })
    expect(s.count).toBe(1)
    expect(s.items[0].version).toBe(1)
    const ref = s.items[0].referenceCase as Record<string, unknown>
    expect(ref.status).toBe('aprovado')
  })

  it('rascunho e inativo NÃO aparecem como utilizáveis', () => {
    // o hook filtra por status no servidor; o filtro chega ao findRecordsByFilter
    // e o app falso devolve tudo — então aqui provamos o filtro explícito
    const s = rodar({
      versoes: [
        base({ id: 'aaaaaaaaaaaaaaa', version: 1, status: 'homologado' }),
        base({ id: 'bbbbbbbbbbbbbbb', version: 2, status: 'rascunho' }),
        base({ id: 'ccccccccccccccc', version: 3, status: 'inativo' }),
      ],
    })
    // apenas a homologada entra na lista (o filtro é aplicado no servidor)
    expect(s.count).toBe(1)
  })

  it('vencida fica fora e édiagnosticada em outOfWindow', () => {
    const s = rodar({
      versoes: [base({ valid_from: '2026-01-01', valid_until: '2026-06-30' })],
      agora: '2026-12-01T12:00:00.000Z',
    })
    expect(s.count).toBe(0)
    expect(s.outOfWindow[0].reason).toBe('vencida')
  })

  it('ainda não vigente fica fora com motivo próprio', () => {
    const s = rodar({
      versoes: [base({ valid_from: '2027-01-01', valid_until: '2027-12-31' })],
      agora: '2026-12-01T12:00:00.000Z',
    })
    expect(s.count).toBe(0)
    expect(s.outOfWindow[0].reason).toBe('ainda_nao_vigente')
  })

  it('a vigência inclui o primeiro e o último dia', () => {
    const s = rodar({
      versoes: [base({ valid_from: '2026-12-01', valid_until: '2026-12-01' })],
      agora: '2026-12-01T15:00:00.000Z',
    })
    expect(s.count).toBe(1)
  })

  it('nas 21h de Brasília ainda é o mesmo dia civil (não vira o dia seguinte em UTC)', () => {
    // 2026-12-02 00:30 UTC = 2026-12-01 21:30 em Brasília.
    // Uma versão válida só até 2026-12-01 AINDA deve valer.
    const s = rodar({
      versoes: [base({ valid_from: '2026-01-01', valid_until: '2026-12-01' })],
      agora: '2026-12-02T00:30:00.000Z',
    })
    expect(s.today).toBe('2026-12-01')
    expect(s.count).toBe(1)
  })

  it('às 23h59 de Brasília a versão que vence hoje continua valendo', () => {
    const s = rodar({
      versoes: [base({ valid_from: '2026-01-01', valid_until: '2026-12-01' })],
      agora: '2026-12-02T02:59:00.000Z',
    })
    expect(s.today).toBe('2026-12-01')
    expect(s.count).toBe(1)
  })

  it('às 00h05 de Brasília a versão de ontem já venceu', () => {
    const s = rodar({
      versoes: [base({ valid_from: '2026-01-01', valid_until: '2026-12-01' })],
      agora: '2026-12-02T03:05:00.000Z',
    })
    expect(s.today).toBe('2026-12-02')
    expect(s.count).toBe(0)
    expect(s.outOfWindow[0].reason).toBe('vencida')
  })

  it('filtra pela família pedida', () => {
    const s = rodar({
      versoes: [
        base({ id: 'aaaaaaaaaaaaaaa', code: 'geotecnia', family: 'geotecnia' }),
        base({ id: 'bbbbbbbbbbbbbbb', code: 'poliureia', family: 'poliureia' }),
      ],
      family: 'geotecnia',
    })
    expect(s.count).toBe(1)
    expect(s.family).toBe('geotecnia')
  })

  it('vigência incompleta é diagnosticada, nunca tratada como válida', () => {
    const s = rodar({
      versoes: [base({ valid_from: '', valid_until: '' })],
      agora: '2026-12-01T12:00:00.000Z',
    })
    expect(s.count).toBe(0)
    expect(s.outOfWindow[0].reason).toBe('vigencia_incompleta')
  })
})
