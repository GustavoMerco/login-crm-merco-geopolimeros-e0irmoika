// T2.9 (pré-requisito) — de onde vêm os parâmetros informados.
//
// O DEFEITO QUE ESTE TESTE EXISTE PARA IMPEDIR
// A rota de pendências lia `run.input_values` para saber quais parâmetros já
// tinham sido informados. Nada no projeto grava esse campo — e ele nem existe na
// coleção (conferido em 07/12/2026). O mapa chegava sempre vazio, todo parâmetro
// obrigatório aparecia como `parametro_ausente` e `canConfirm` ficava false para
// SEMPRE. Resultado: congelar (T2.9) seria impossível, e a tela mandaria o
// engenheiro preencher um campo que ele já tinha preenchido e calculado.
//
// A T2.7 não pegou porque o hook de confirmação reimplementa o guard lendo
// `confirm_memory` — duas fontes para a mesma pergunta, e só uma estava certa.
//
// A regra que fica: o valor que vale é o que o CÁLCULO recebeu. Quem informou
// 1000 de área viu o resultado calculado; a pendência "falta informar área"
// deixou de ser verdade naquele instante.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '../..')
const GUARD_PATH = path.join(ROOT, 'pocketbase/hooks/lib/pending_guard.js')
const ROUTE_PATH = path.join(ROOT, 'pocketbase/hooks/dimensioning_pending.js')

function extrairBloco(texto: string): string {
  const inicio = texto.indexOf('// >>> GUARD-BEGIN')
  const fim = texto.indexOf('// <<< GUARD-END')
  if (inicio === -1 || fim === -1) throw new Error('marcadores GUARD-BEGIN/GUARD-END ausentes')
  return texto.slice(inicio + '// >>> GUARD-BEGIN'.length, fim).trim()
}

// Compara a partir de valuesFromCalculation: os helpers anteriores (isBlank,
// parseDecimalText, compareDecimal) sao da T2.22 e tem sua propria trava.
function trechoRelevante(texto: string): string[] {
  const bloco = extrairBloco(texto)
  const i = bloco.indexOf('function valuesFromCalculation')
  if (i === -1) throw new Error('valuesFromCalculation ausente do guard')
  return norm(bloco.slice(i))
}

function norm(t: string): string[] {
  return t
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
}

// O bloco do guard é copiado entre a lib e a rota. Aqui o teste carrega o
// código real do bloco e o executa, para provar o comportamento e não só o texto.
function carregarGuard(texto: string) {
  const bloco = extrairBloco(texto)
  // eslint-disable-next-line no-new-func
  const fabrica = new Function(
    bloco + '\nreturn { valuesFromCalculation, derivePendencies, summarizePendencies }',
  )
  return fabrica() as {
    valuesFromCalculation: (m: unknown) => Record<string, Record<string, string>>
    derivePendencies: (s: unknown) => Array<{ kind: string; field: string; blocks: boolean }>
  }
}

const FREEZE_PATH = path.join(ROOT, 'pocketbase/hooks/dimensioning_freeze.js')

const lib = readFileSync(GUARD_PATH, 'utf8')
const rota = readFileSync(ROUTE_PATH, 'utf8')
const congelar = readFileSync(FREEZE_PATH, 'utf8')

describe('T2.9 — parâmetros informados vêm do cálculo', () => {
  it('a cópia do guard na rota de pendências é idêntica à lib', () => {
    expect(trechoRelevante(rota)).toEqual(trechoRelevante(lib))
  })

  it('a cópia do guard no congelamento é idêntica à lib', () => {
    // Congelar usa o MESMO guard: três cópias (lib, rota, hook) e nenhuma pode
    // divergir em silêncio. Foi a divergência de fonte que criou o defeito de
    // `input_values` - uma regra, um lugar para mudar.
    expect(trechoRelevante(congelar)).toEqual(trechoRelevante(lib))
  })

  it('extrai de confirm_memory apenas as entradas realmente informadas', () => {
    const { valuesFromCalculation } = carregarGuard(lib)
    const memoria = {
      resultados: [
        {
          compositionVersionId: 'aaabbbcccdddeee',
          entradas: [
            { name: 'area', unit: 'm2', informado: '1000' },
            // não informada: ausência NÃO vira zero
            { name: 'espessura', unit: 'cm', informado: null },
          ],
        },
      ],
    }
    const v = valuesFromCalculation(memoria)
    expect(v).toEqual({ aaabbbcccdddeee: { area: '1000' } })
    expect(v.aaabbbcccdddeee.espessura).toBeUndefined()
  })

  it('memória vazia ou inválida não inventa parâmetro', () => {
    const { valuesFromCalculation } = carregarGuard(lib)
    expect(valuesFromCalculation(null)).toEqual({})
    expect(valuesFromCalculation({})).toEqual({})
    expect(valuesFromCalculation({ resultados: 'x' })).toEqual({})
    expect(valuesFromCalculation({ resultados: [{ entradas: [{ name: 'area', informado: '1' }] }] })).toEqual({})
  })

  it('calculado com área 1000: a pendência de parâmetro ausente desaparece', () => {
    const { valuesFromCalculation, derivePendencies } = carregarGuard(lib)
    const memoria = {
      resultados: [
        {
          compositionVersionId: 'aaabbbcccdddeee',
          entradas: [{ name: 'area', unit: 'm2', informado: '1000' }],
        },
      ],
    }
    const estado = {
      solution: {
        id: 'run1',
        family: 'demo',
        status: 'rascunho',
        items: [
          {
            order: 1,
            code: 'DEMO',
            version: 1,
            composition_version_id: 'aaabbbcccdddeee',
            output_unit: 'm2',
            quantity: '1500',
          },
        ],
      },
      snapshot: {
        aaabbbcccdddeee: {
          inputs: [{ name: 'area', unit: 'm2', required: true, min: '', max: '' }],
          resources: [],
          code: 'DEMO',
          version: 1,
        },
      },
      versions: {
        aaabbbcccdddeee: {
          status: 'homologado',
          valid_from: '2026-01-01',
          valid_until: '2030-12-31',
        },
      },
      values: valuesFromCalculation(memoria),
      gateApproved: true,
      reconfirmationsOpen: [],
      quantitiesEntered: true,
      now: '2026-12-07T12:00:00.000Z',
    }
    const pendencias = derivePendencies(estado)
    const faltaArea = pendencias.filter((p) => p.kind === 'parametro_ausente')
    expect(faltaArea).toHaveLength(0)
  })

  it('sem cálculo: o parâmetro continua sendo pendência (não é perdão geral)', () => {
    const { valuesFromCalculation, derivePendencies } = carregarGuard(lib)
    const estado = {
      solution: {
        id: 'run1',
        family: 'demo',
        status: 'rascunho',
        items: [
          {
            order: 1,
            code: 'DEMO',
            version: 1,
            composition_version_id: 'aaabbbcccdddeee',
            output_unit: 'm2',
            quantity: '1500',
          },
        ],
      },
      snapshot: {
        aaabbbcccdddeee: {
          inputs: [{ name: 'area', unit: 'm2', required: true, min: '', max: '' }],
          resources: [],
          code: 'DEMO',
          version: 1,
        },
      },
      versions: {
        aaabbbcccdddeee: {
          status: 'homologado',
          valid_from: '2026-01-01',
          valid_until: '2030-12-31',
        },
      },
      values: valuesFromCalculation(null),
      gateApproved: true,
      reconfirmationsOpen: [],
      quantitiesEntered: true,
      now: '2026-12-07T12:00:00.000Z',
    }
    const pendencias = derivePendencies(estado)
    expect(pendencias.some((p) => p.kind === 'parametro_ausente')).toBe(true)
  })


  it('reconfirmacao de custo NÃO bloqueia (fora da Fase 2)', () => {
    // A SPEC-2-004 mantem custo fora da fase de preco. Ele continua VISIVEL na
    // lista - o silencio faria parecer aprovado -, mas bloquear para sempre algo
    // que ninguem pode resolver nesta fase travaria o fluxo tecnico inteiro.
    const { derivePendencies } = carregarGuard(lib)
    const base = {
      solution: { id: 'run1', family: 'demo', status: 'rascunho', items: [] },
      snapshot: {},
      versions: {},
      values: {},
      gateApproved: true,
      reconfirmationsOpen: [
        { kind: 'custo', field: 'custo', status: 'pendente', message: 'Custo fora da Fase 2' },
      ],
      quantitiesEntered: false,
      now: '2026-12-08T12:00:00.000Z',
    }
    const pendencias = derivePendencies(base)
    expect(pendencias.filter((p) => p.kind === 'reconfirmacao_aberta')).toHaveLength(0)
  })

  it('reconfirmacao de documento pendente BLOQUEIA', () => {
    const { derivePendencies } = carregarGuard(lib)
    const base = {
      solution: { id: 'run1', family: 'demo', status: 'rascunho', items: [] },
      snapshot: {},
      versions: {},
      values: {},
      gateApproved: true,
      reconfirmationsOpen: [
        { kind: 'documento', field: 'documento', status: 'pendente', message: 'Confira os documentos' },
      ],
      quantitiesEntered: false,
      now: '2026-12-08T12:00:00.000Z',
    }
    const pendencias = derivePendencies(base)
    expect(pendencias.filter((p) => p.kind === 'reconfirmacao_aberta')).toHaveLength(1)
  })

  it('reconfirmacao ja CONFERIDA não bloqueia mais', () => {
    // Se conferido continuasse bloqueando, a acao de reconfirmar nao teria
    // efeito nenhum - o usuario faria o trabalho e a tela nao mudaria.
    const { derivePendencies } = carregarGuard(lib)
    const base = {
      solution: { id: 'run1', family: 'demo', status: 'rascunho', items: [] },
      snapshot: {},
      versions: {},
      values: {},
      gateApproved: true,
      reconfirmationsOpen: [
        { kind: 'documento', field: 'documento', status: 'conferido', message: 'ok' },
        { kind: 'prazo', field: 'prazo', status: 'conferido', message: 'ok' },
      ],
      quantitiesEntered: false,
      now: '2026-12-08T12:00:00.000Z',
    }
    const pendencias = derivePendencies(base)
    expect(pendencias.filter((p) => p.kind === 'reconfirmacao_aberta')).toHaveLength(0)
  })

  it('a rota não voltou a ler input_values como fonte primária', () => {
    // Guarda contra a regressão silenciosa: se alguém restaurar o trecho antigo,
    // o teste acusa aqui em vez de o congelamento falhar em produção.
    expect(rota).toContain('valuesFromCalculation(memoriaDoCalculo)')
    expect(rota).not.toContain('if (guardados) values = JSON.parse(guardados)')
  })
})
