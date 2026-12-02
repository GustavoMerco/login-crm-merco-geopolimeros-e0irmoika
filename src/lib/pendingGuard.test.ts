import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

// T2.22 (SPEC-2-008; CA-2-15; RED-P2-008B). Testa o MESMO texto do guard que
// roda no JSVM. O runtime do Skip recusa require de arquivo local, entao a rota
// carrega o guard INLINE; aqui avaliamos o arquivo de lib no Node.
//
// A exigencia literal da T2.22 e: "teste do guard em INSTANCIA ISOLADA
// antecede ligacao das acoes T2.7/T2.9". Este arquivo e essa instancia: o guard
// e chamado com estado sintetico, sem banco, sem rota, sem $app.
const GUARD_PATH = path.resolve(__dirname, '../../pocketbase/hooks/lib/pending_guard.js')
const GUARD_SOURCE = readFileSync(GUARD_PATH, 'utf8')

type Pendency = {
  kind: string
  field: string
  itemIndex: number
  message: string
  owner: string
  blocks: boolean
  originRoute: string
}

type Guard = {
  PENDING_KINDS: string[]
  PENDING_OWNERS: string[]
  derivePendencies: (state: unknown) => Pendency[]
  summarizePendencies: (list: Pendency[]) => {
    total: number
    blocking: number
    warnings: number
    canConfirm: boolean
  }
  compareDecimal: (a: string, b: string) => number
  brasiliaToday: (now?: string) => string
}

let G: Guard

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const fabrica = new Function(GUARD_SOURCE + '\n; return PENDING_GUARD')
  G = fabrica() as Guard
})

const HOJE = '2026-12-02'

function item(order: number, versionId: string, code: string, quantity: string | null = '10') {
  return {
    order,
    code,
    version: 1,
    composition_version_id: versionId,
    output_unit: 'm2',
    quantity,
  }
}

describe('T2.22 — guard de pendências (instância isolada)', () => {
  describe('sem pendência: a confirmação pode seguir', () => {
    it('solução com 2 itens válidos, parâmetros preenchidos e gate aprovado → lista vazia', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A'), item(2, 'bbbbbbbbbbbbbbb', 'COMP-B')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: JSON.stringify([{ name: 'area', unit: 'm2', required: true }]),
            resources: JSON.stringify([{ id: 'R1', unit: 'kg' }]),
          },
          bbbbbbbbbbbbbbb: {
            status: 'homologado',
            inputs: JSON.stringify([{ name: 'area', unit: 'm2', required: true }]),
            resources: JSON.stringify([{ id: 'R1', unit: 'kg' }]),
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
          bbbbbbbbbbbbbbb: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: { aaaaaaaaaaaaaaa: { area: '1000' }, bbbbbbbbbbbbbbb: { area: '1000' } },
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      expect(pendencias).toEqual([])
      expect(G.summarizePendencies(pendencias).canConfirm).toBe(true)
    })
  })

  describe('RED-P2-008B — item vencido e parâmetro ausente bloqueiam', () => {
    it('composição vencida abre pendência do tipo certo, com responsável', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: JSON.stringify([{ name: 'area', unit: 'm2', required: true }]),
            resources: '[]',
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-06-30' },
        },
        values: { aaaaaaaaaaaaaaa: { area: '1000' } },
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      const vencida = pendencias.find((p) => p.kind === 'composicao_vencida')
      expect(vencida).toBeDefined()
      expect(vencida?.owner).toBe('Engenharia')
      expect(vencida?.blocks).toBe(true)
      expect(vencida?.message).toContain('2026-06-30')
      expect(G.summarizePendencies(pendencias).canConfirm).toBe(false)
    })

    it('parâmetro obrigatório ausente abre pendência com o nome do campo', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: JSON.stringify([{ name: 'espessura', unit: 'cm', required: true }]),
            resources: '[]',
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: {},
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      const ausente = pendencias.find((p) => p.kind === 'parametro_ausente')
      expect(ausente).toBeDefined()
      expect(ausente?.field).toBe('espessura')
      expect(ausente?.message).toContain('cm')
    })

    it('os dois problemas juntos: a lista traz as duas pendências', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: JSON.stringify([{ name: 'espessura', unit: 'cm', required: true }]),
            resources: '[]',
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-06-30' },
        },
        values: {},
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      const tipos = pendencias.map((p) => p.kind).sort()
      expect(tipos).toContain('composicao_vencida')
      expect(tipos).toContain('parametro_ausente')
      expect(G.summarizePendencies(pendencias).blocking).toBeGreaterThanOrEqual(2)
    })
  })

  describe('GREEN-P2-008B — resolver as pendências libera a confirmação', () => {
    it('mesma solução, versão vigente e parâmetro informado → painel vazio', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: JSON.stringify([{ name: 'espessura', unit: 'cm', required: true }]),
            resources: '[]',
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: { aaaaaaaaaaaaaaa: { espessura: '10' } },
        gateApproved: true,
      }
      expect(G.derivePendencies(estado)).toEqual([])
    })
  })

  describe('composição sem homologação', () => {
    it('versão inativada depois de entrar na solução abre sem_homologacao', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')],
        },
        snapshot: { aaaaaaaaaaaaaaa: { status: 'inativo', inputs: '[]', resources: '[]' } },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'inativo', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: {},
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      expect(pendencias.some((p) => p.kind === 'sem_homologacao')).toBe(true)
    })
  })

  describe('faixa: valor fora do min/max', () => {
    it('valor acima do máximo abre valor_fora_da_faixa com o limite na mensagem', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: JSON.stringify([{ name: 'espessura', unit: 'cm', required: true, min: '5', max: '30' }]),
            resources: '[]',
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: { aaaaaaaaaaaaaaa: { espessura: '45' } },
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      const fora = pendencias.find((p) => p.kind === 'valor_fora_da_faixa')
      expect(fora).toBeDefined()
      expect(fora?.message).toContain('30')
      expect(fora?.blocks).toBe(true)
    })

    it('comparação de decimal é exata em texto (não usa float)', () => {
      expect(G.compareDecimal('0.3', '0.30')).toBe(0)
      expect(G.compareDecimal('0.1', '0.2')).toBe(-1)
      expect(G.compareDecimal('10', '9.999999999999')).toBe(1)
      expect(G.compareDecimal('-5', '-10')).toBe(1)
      // o caso que quebra float: 0.1 + 0.2
      expect(G.compareDecimal('0.30000000000000004', '0.3')).toBe(1)
    })
  })

  describe('unidade divergente avisa sem bloquear', () => {
    it('mesmo recurso em kg e em un fica separado e não impede confirmar', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A'), item(2, 'bbbbbbbbbbbbbbb', 'COMP-B')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: '[]',
            resources: JSON.stringify([{ id: 'R1', unit: 'kg' }]),
          },
          bbbbbbbbbbbbbbb: {
            status: 'homologado',
            inputs: '[]',
            resources: JSON.stringify([{ id: 'R1', unit: 'un' }]),
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
          bbbbbbbbbbbbbbb: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: {},
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      const divergente = pendencias.find((p) => p.kind === 'unidade_divergente')
      expect(divergente).toBeDefined()
      expect(divergente?.blocks).toBe(false)
      // aviso não impede a confirmação
      expect(G.summarizePendencies(pendencias).canConfirm).toBe(true)
      expect(G.summarizePendencies(pendencias).warnings).toBeGreaterThanOrEqual(1)
    })
  })

  describe('gate fechado', () => {
    it('prontidão não aprovada abre gate_fechado com dono Consultor', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: { id: 'r1', family: 'geotecnia', status: 'rascunho', items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')] },
        snapshot: { aaaaaaaaaaaaaaa: { status: 'homologado', inputs: '[]', resources: '[]' } },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: {},
        gateApproved: false,
      }
      const pendencias = G.derivePendencies(estado)
      const gate = pendencias.find((p) => p.kind === 'gate_fechado')
      expect(gate).toBeDefined()
      expect(gate?.owner).toBe('Consultor')
      expect(gate?.blocks).toBe(true)
    })
  })

  describe('solução vazia', () => {
    it('sem item não há o que confirmar', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: { id: 'r1', family: 'geotecnia', status: 'rascunho', items: [] },
        snapshot: {},
        versions: {},
        values: {},
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      expect(pendencias.length).toBeGreaterThan(0)
      expect(G.summarizePendencies(pendencias).canConfirm).toBe(false)
    })
  })

  describe('deduplicação', () => {
    it('a mesma pendência não aparece duas vezes na lista', () => {
      const estado = {
        now: HOJE + 'T12:00:00Z',
        solution: {
          id: 'r1',
          family: 'geotecnia',
          status: 'rascunho',
          items: [item(1, 'aaaaaaaaaaaaaaa', 'COMP-A')],
        },
        snapshot: {
          aaaaaaaaaaaaaaa: {
            status: 'homologado',
            inputs: JSON.stringify([
              { name: 'area', unit: 'm2', required: true, min: '5', max: '10' },
            ]),
            resources: '[]',
          },
        },
        versions: {
          aaaaaaaaaaaaaaa: { status: 'homologado', valid_from: '2026-01-01', valid_until: '2026-12-31' },
        },
        values: { aaaaaaaaaaaaaaa: { area: '50' } },
        gateApproved: true,
      }
      const pendencias = G.derivePendencies(estado)
      const chaves = pendencias.map((p) => p.kind + '|' + p.field)
      expect(new Set(chaves).size).toBe(chaves.length)
    })
  })

  describe('data civil de Brasília', () => {
    it('23h de UTC ainda é o mesmo dia em Brasília', () => {
      // 2026-12-03T01:00Z = 2026-12-02 22:00 em Brasília
      expect(G.brasiliaToday('2026-12-03T01:00:00Z')).toBe('2026-12-02')
    })
  })
})
