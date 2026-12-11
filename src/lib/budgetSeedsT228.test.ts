import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.28 (10/12/2026) - trava entre a migration 0094 e lib/budget_seeds.js.
//
// Mesmo motivo da budgetInlineSeeds.test.ts: `__hooks` nao existe em migration,
// entao a arvore vai inline em 0094. Duas fontes da verdade exigem prova de
// igualdade, senao a migration grava uma regra e o hook executa outra.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const MIGRATION = path.resolve(
  __dirname,
  '../../pocketbase/migrations/0094_modelos_geotecnia_por_composicao.js',
)

const load = (file: string) => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(file, 'utf8'))(mod, mod.exports)
  return mod.exports as Record<string, any>
}
const SEEDS = load(path.join(HOOKS, 'lib/budget_seeds.js'))

type Gravado = { code: string; family: string; fields: unknown[]; items: unknown[] }

function rodarMigracao(): Gravado[] {
  const gravados: Gravado[] = []
  const collection = { fields: { getByName: () => null } }
  const app = {
    findCollectionByNameOrId: () => collection,
    findFirstRecordByData: () => {
      throw new Error('nao existe')
    },
    findRecordsByFilter: (_c: string, _f: string, _s: string, _l: number, _o: number, p?: any) =>
      p && p.code === 'geotecnia' ? [] : [{ id: 'user1' }],
    save: (r: any) => {
      gravados.push({ code: r.d.code, family: r.d.family, fields: r.d.fields, items: r.d.items })
    },
  }
  class RecordFake {
    d: Record<string, any> = {}
    set(k: string, v: unknown) {
      this.d[k] = v
    }
    getString(k: string) {
      return this.d[k] ?? ''
    }
    getInt(k: string) {
      return this.d[k] ?? 0
    }
  }

  const fonte = readFileSync(MIGRATION, 'utf8')
  const inicio = fonte.indexOf('migrate(')
  const corpoInicio = fonte.indexOf('(app) => {', inicio)
  let profundidade = 0
  let fim = -1
  for (let i = corpoInicio; i < fonte.length; i++) {
    if (fonte[i] === '{') profundidade++
    else if (fonte[i] === '}') {
      profundidade--
      if (profundidade === 0) {
        fim = i + 1
        break
      }
    }
  }
  if (fim === -1) throw new Error('Nao consegui extrair o corpo da migration')
  const corpo = fonte.slice(corpoInicio, fim)
  const executar = new Function('app', 'Record', `(${corpo})(app)`) as (a: unknown, R: unknown) => void
  executar(app, RecordFake)
  return gravados
}

describe('migration 0094 (T2.28) - modelos por composicao', () => {
  it('nao usa __hooks em codigo', () => {
    const fonte = readFileSync(MIGRATION, 'utf8')
    const usos = fonte
      .split('\n')
      .filter((linha) => !linha.trim().startsWith('//'))
      .filter((linha) => linha.includes('__hooks'))
    expect(usos).toEqual([])
  })

  it('grava os quatro modelos com a MESMA arvore de lib/budget_seeds.js', () => {
    const gravados = rodarMigracao()
    expect(gravados.map((g) => g.code).sort()).toEqual(
      [
        'geotecnia-estaqueamento',
        'geotecnia-nivelamento',
        'geotecnia-preenchimento',
        'poliureia',
      ].sort(),
    )

    for (const modelo of SEEDS.MODELOS as Array<{
      code: string
      family: string
      fields: unknown[]
      items: unknown[]
    }>) {
      const g = gravados.find((x) => x.code === modelo.code)
      expect({ code: modelo.code, existe: Boolean(g) }).toEqual({ code: modelo.code, existe: true })
      expect({ code: modelo.code, fields: g!.fields }).toEqual({
        code: modelo.code,
        fields: modelo.fields,
      })
      expect({ code: modelo.code, items: g!.items }).toEqual({
        code: modelo.code,
        items: modelo.items,
      })
    }
  })

  it('o divisor do tambor e 375, nunca 369 (bloco B)', () => {
    const poli = SEEDS.MODELOS.find((m: any) => m.code === 'poliureia') as any
    const texto = JSON.stringify(poli)
    expect(texto).toContain('"375"')
    expect(texto).not.toContain('"369"')
    expect(texto).not.toContain('"410"')
  })

  it('a geotecnia usa 450 kg, nunca 416 (bloco A)', () => {
    for (const code of ['geotecnia-nivelamento', 'geotecnia-estaqueamento', 'geotecnia-preenchimento']) {
      const m = SEEDS.MODELOS.find((x: any) => x.code === code) as any
      const texto = JSON.stringify(m)
      expect({ code, tem416: texto.includes('416') }).toEqual({ code, tem416: false })
    }
    const niv = SEEDS.MODELOS.find((x: any) => x.code === 'geotecnia-nivelamento') as any
    expect(JSON.stringify(niv)).toContain('"450"')
  })

  it('cada composicao do bloco A tem exatamente as suas entradas obrigatorias', () => {
    const esperado: Record<string, string[]> = {
      'geotecnia-nivelamento': ['area', 'altura_cm'],
      'geotecnia-estaqueamento': ['metros_estaca'],
      'geotecnia-preenchimento': ['area', 'batidas'],
    }
    for (const [code, campos] of Object.entries(esperado)) {
      const m = SEEDS.MODELOS.find((x: any) => x.code === code) as any
      const obrigatorios = m.fields.filter((f: any) => f.required).map((f: any) => f.name)
      expect({ code, obrigatorios }).toEqual({ code, obrigatorios: campos })
      expect({ code, itens: m.items.length }).toEqual({ code, itens: 1 })
    }
  })
})
