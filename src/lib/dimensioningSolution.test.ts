// T2.20 — RED/GREEN-P2-008A (itens): solução multi-item da oportunidade.
//
// Executa o HOOK DE VERDADE (pocketbase/hooks/dimensioning_solution_save.js)
// com um app falso. Testar uma reimplementação provaria só que a regra existe
// duas vezes — e quem decide é o servidor.
//
// O que a task exige e este teste trava:
//   - só versão UTILIZÁVEL entra: rascunho, inativo e vencido são 409;
//   - justificativa de seleção obrigatória (10–1000): CA-2-14 pede
//     "justificadas", não uma escolha anônima;
//   - todos os itens da MESMA família;
//   - ordem preservada (a proposta segue a sequência de execução);
//   - Comercial não monta; quem não vê a oportunidade recebe 403;
//   - gravar duas vezes atualiza o MESMO rascunho, não cria outro.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const FONTE = readFileSync(path.join(HOOKS, 'dimensioning_solution_save.js'), 'utf8')

type Versao = {
  id: string
  code: string
  version: number
  family: string
  status: string
  valid_from: string
  valid_until: string
  output_unit?: string
  source?: string
  fixture_ref?: string
  precision?: string
  rounding?: string
  tolerance?: string
  inputs?: string
  resources?: string
  formula_ast?: string
  homologated_at?: string
}

type Resposta = {
  status: number
  corpo: Record<string, unknown> | null
  mensagem: string
}

const registro = (dados: Record<string, unknown>) => ({
  ...dados,
  set: () => undefined,
  getString: (campo: string) => {
    const v = dados[campo]
    return v === undefined || v === null ? '' : String(v)
  },
  getInt: (campo: string) => Number(dados[campo] ?? 0),
})

const versao = (over: Partial<Versao> = {}): Versao => ({
  id: 'aaaaaaaaaaaaaaa',
  code: 'geotecnia',
  version: 1,
  family: 'geotecnia',
  status: 'homologado',
  valid_from: '2026-01-01',
  valid_until: '2027-12-31',
  output_unit: 'm2',
  source: 'planilha',
  fixture_ref: 'FX-1',
  precision: '2',
  rounding: 'normal',
  tolerance: '0',
  inputs: '[]',
  resources: '[]',
  formula_ast: '{"kind":"field","field":"area"}',
  homologated_at: '2026-12-02 12:00:00.000Z',
  ...over,
})

function rodar(entrada: {
  itens?: Array<Record<string, unknown>>
  family?: string
  role?: string
  donoDaOportunidade?: string
  actorId?: string
  versoes?: Versao[]
  rascunhoExistente?: { id: string } | null
}): Resposta {
  const actorId = entrada.actorId ?? 'usuario_eng'
  const versoes = (entrada.versoes ?? [versao()]).map((v) => registro(v as unknown as Record<string, unknown>))
  const oportunidade = registro({
    id: 'oppppppppppppp1',
    responsible_user_id: entrada.donoDaOportunidade ?? actorId,
  })
  const rascunhos = entrada.rascunhoExistente
    ? [registro({ id: entrada.rascunhoExistente.id, status: 'rascunho' })]
    : []

  const resposta: Resposta = { status: 0, corpo: null, mensagem: '' }
  const json = (status: number, corpo: Record<string, unknown>) => {
    resposta.status = status
    resposta.corpo = corpo
    return corpo
  }

  const app: Record<string, unknown> = {
    findRecordById: (colecao: string, id: string) => {
      if (colecao === 'opportunities') return oportunidade
      if (colecao === 'composition_versions') {
        const achada = versoes.find((v) => (v as unknown as { id: string }).id === id)
        if (!achada) throw new Error('nao encontrada')
        return achada
      }
      if (colecao === 'dimensioning_runs') return rascunhos[0]
      throw new Error('nao encontrado')
    },
    findRecordsByFilter: (colecao: string) => {
      if (colecao === 'dimensioning_runs') return rascunhos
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
      this.id = 'novorun1234567'
      this.set = () => undefined
      this.getString = () => '2026-12-02 12:00:00.000Z'
    },
    routerAdd: (_m: string, _r: string, handler: (e: unknown) => unknown) =>
      handler({
        auth: {
          id: actorId,
          getString: (campo: string) => (campo === 'role' ? (entrada.role ?? 'engenharia') : ''),
        },
        requestInfo: () => ({
          body: {
            opportunity_id: 'oppppppppppppp1',
            family: entrada.family ?? 'geotecnia',
            items: entrada.itens ?? [
              { composition_version_id: 'aaaaaaaaaaaaaaa', justification: 'Preparo de superficie' },
            ],
          },
        }),
        json,
        badRequestError: (m: string) => {
          resposta.status = 400
          resposta.mensagem = m
        },
        forbiddenError: (m: string) => {
          resposta.status = 403
          resposta.mensagem = m
        },
        notFoundError: (m: string) => {
          resposta.status = 404
          resposta.mensagem = m
        },
      }),
  }
  const nomes = Object.keys(env)
  // eslint-disable-next-line no-new-func
  new Function(...nomes, FONTE)(...nomes.map((n) => env[n]))
  return resposta
}

const item = (id: string, justificativa = 'Aplicacao da resina na superficie') => ({
  composition_version_id: id,
  justification: justificativa,
})

describe('T2.20 — montar solução com várias composições', () => {
  it('cria o rascunho com 3 itens e preserva a ordem enviada', () => {
    const r = rodar({
      itens: [item('aaaaaaaaaaaaaaa'), item('bbbbbbbbbbbbbbb'), item('ccccccccccccccc')],
      versoes: [
        versao({ id: 'aaaaaaaaaaaaaaa', code: 'prep' }),
        versao({ id: 'bbbbbbbbbbbbbbb', code: 'aplicacao' }),
        versao({ id: 'ccccccccccccccc', code: 'acabamento' }),
      ],
    })
    expect(r.status).toBe(201)
    expect(r.corpo?.itemCount).toBe(3)
    const itens = r.corpo?.items as Array<{ order: number; code: string }>
    expect(itens.map((i) => i.order)).toEqual([1, 2, 3])
    expect(itens.map((i) => i.code)).toEqual(['prep', 'aplicacao', 'acabamento'])
  })

  it('grava duas vezes ATUALIZA o mesmo rascunho (não cria outro)', () => {
    const r = rodar({ rascunhoExistente: { id: 'rascunhoexist1' } })
    expect(r.status).toBe(200)
    expect(r.corpo?.id).toBe('rascunhoexist1')
  })

  it('versão em rascunho não entra na solução', () => {
    const r = rodar({ versoes: [versao({ status: 'rascunho' })] })
    expect(r.status).toBe(409)
    expect(r.corpo?.reason).toBe('composition_not_usable')
  })

  it('versão inativa não entra na solução', () => {
    const r = rodar({ versoes: [versao({ status: 'inativo' })] })
    expect(r.status).toBe(409)
    expect(r.corpo?.reason).toBe('composition_not_usable')
  })

  it('versão fora de vigência não entra, mesmo homologada', () => {
    const r = rodar({
      versoes: [versao({ valid_from: '2020-01-01', valid_until: '2020-12-31' })],
    })
    expect(r.status).toBe(409)
    expect(r.corpo?.reason).toBe('composition_out_of_window')
  })

  it('justificativa curta demais é recusada com o item e o campo', () => {
    const r = rodar({ itens: [item('aaaaaaaaaaaaaaa', 'curta')] })
    expect(r.status).toBe(400)
    expect(r.corpo?.reason).toBe('justification_invalid')
    expect(r.corpo?.position).toBe(1)
    expect(String(r.corpo?.field)).toContain('justification')
  })

  it('justificativa ausente é recusada', () => {
    const r = rodar({ itens: [{ composition_version_id: 'aaaaaaaaaaaaaaa' }] })
    expect(r.status).toBe(400)
    expect(r.corpo?.reason).toBe('justification_invalid')
  })

  it('família diferente derruba a solução inteira com o item culpado', () => {
    const r = rodar({
      itens: [item('aaaaaaaaaaaaaaa'), item('bbbbbbbbbbbbbbb')],
      versoes: [
        versao({ id: 'aaaaaaaaaaaaaaa' }),
        versao({ id: 'bbbbbbbbbbbbbbb', family: 'poliureia', code: 'pol' }),
      ],
    })
    expect(r.status).toBe(409)
    expect(r.corpo?.reason).toBe('family_mismatch')
    expect(r.corpo?.position).toBe(2)
    expect(r.corpo?.received).toBe('poliureia')
  })

  it('a mesma composição duas vezes é recusada (dobraria quantitativo em silêncio)', () => {
    const r = rodar({ itens: [item('aaaaaaaaaaaaaaa'), item('aaaaaaaaaaaaaaa')] })
    expect(r.status).toBe(409)
    expect(r.corpo?.reason).toBe('duplicate_composition')
  })

  it('Comercial não monta a solução', () => {
    const r = rodar({ role: 'comercial' })
    expect(r.status).toBe(403)
    expect(r.corpo?.reason).toBe('forbidden_role')
  })

  it('quem não tem acesso à oportunidade não lê nem escreve (403)', () => {
    const r = rodar({ role: 'engenharia', actorId: 'outro_usuario', donoDaOportunidade: 'dono' })
    expect(r.status).toBe(403)
    expect(r.corpo?.reason).toBe('forbidden')
  })

  it('Gestão monta mesmo não sendo dona? não: montar é da Engenharia', () => {
    // Gestão LÊ (rota de leitura), mas montar exige Engenharia/Admin.
    const r = rodar({ role: 'gestao', donoDaOportunidade: 'outro' })
    expect(r.status).toBe(403)
    expect(r.corpo?.reason).toBe('forbidden_role')
  })

  it('solução vazia é recusada', () => {
    const r = rodar({ itens: [] })
    expect(r.status).toBe(400)
    expect(r.corpo?.reason).toBe('items_required')
  })

  it('item sem versão de composição é recusado com o campo', () => {
    const r = rodar({ itens: [{ justification: 'justificativa suficientemente longa' }] })
    expect(r.status).toBe(400)
    expect(r.corpo?.reason).toBe('composition_required')
    expect(String(r.corpo?.field)).toContain('composition_version_id')
  })

  it('versão que não existe mais é recusada', () => {
    const r = rodar({ itens: [item('zzzzzzzzzzzzzzz')] })
    expect(r.status).toBe(404)
    expect(r.corpo?.reason).toBe('composition_not_found')
  })

  it('o snapshot guarda o conteúdo da versão, não só o id', () => {
    const r = rodar({})
    // o hook devolve o rascunho gravado; o snapshot vai para a coleção.
    // Aqui garantimos que a versão foi relida no servidor (status homologado).
    expect(r.status).toBe(201)
    const itens = r.corpo?.items as Array<{ version: number; output_unit: string }>
    expect(itens[0].version).toBe(1)
    expect(itens[0].output_unit).toBe('m2')
  })
})
