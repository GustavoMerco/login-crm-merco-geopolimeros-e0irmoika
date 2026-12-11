import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 - prova que a arvore de regras INLINE da migration 0058 e idêntica ao
// que lib/budget_seeds.js produz.
//
// Por que existe: `__hooks` nao existe em migrations (so no JSVM dos hooks), e
// as migrations 0055/0056/0057 faziam require dele e falhavam no pod. A 0058
// passou a carregar a arvore inline. Duas fontes da verdade exigem trava: se
// alguem mudar o seed e esquecer a migration, este teste quebra aqui.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const MIGRATION = path.resolve(
  __dirname,
  '../../pocketbase/migrations/0058_fix_migrations_sem_hooks.js',
)

const load = (file: string) => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(file, 'utf8'))(mod, mod.exports)
  return mod.exports as Record<string, any>
}
const SEEDS = load(path.join(HOOKS, 'lib/budget_seeds.js'))

// Executa a migration num app falso e captura o que ela gravaria.
type Gravado = { code: string; fields: unknown[]; items: unknown[] }
function rodarMigracao(): Gravado[] {
  const gravados: Gravado[] = []
  const collection = { fields: { getByName: () => null } }
  const app = {
    findCollectionByNameOrId: () => collection,
    findFirstRecordByData: () => {
      throw new Error('nao existe')
    },
    findRecordsByFilter: () => [{ id: 'user1' }],
    save: (r: any) => {
      gravados.push({ code: r.d.code, fields: r.d.fields, items: r.d.items })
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
  // A migration inteira e `migrate(fn, fnReversa)`. Aqui interessa o corpo da
  // primeira funcao; avaliar o arquivo como script nao funciona fora do pod.
  const inicio = fonte.indexOf('migrate(')
  const corpoInicio = fonte.indexOf('(app) => {', inicio)
  // Encontra o fechamento balanceando chaves a partir de `(app) => {`.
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
  const executar = new Function('app', 'Record', `(${corpo})(app)`) as (
    a: unknown,
    R: unknown,
  ) => void
  executar(app, RecordFake)
  return gravados
}

describe('migration 0058 usa arvore inline (sem __hooks)', () => {
  it('nao faz require de __hooks (proibido em migration)', () => {
    const fonte = readFileSync(MIGRATION, 'utf8')
    // O comentario do cabecalho cita __hooks de proposito; o que nao pode
    // existir e o uso em codigo.
    const usos = fonte
      .split('\n')
      .filter((linha) => !linha.trim().startsWith('//'))
      .filter((linha) => linha.includes('__hooks'))
    expect(usos).toEqual([])
  })

  // T2.28 (10/12/2026): a 0058 continua sendo HISTORICO - ela gravou o desenho
  // antigo (um modelo `geotecnia` de 8 itens). Nao se reescreve migration ja
  // aplicada. O desenho novo vem na 0094, provado em budgetSeedsT228.test.ts.
  // Aqui se trava que a 0058 nao passou a divergir do que ela de fato gravou.
  it('grava os dois modelos do desenho antigo (historico)', () => {
    const gravados = rodarMigracao()
    expect(gravados.map((g) => g.code).sort()).toEqual(['geotecnia', 'poliureia'])
    for (const g of gravados) {
      expect({ code: g.code, temCampos: (g.fields as unknown[]).length > 0 }).toEqual({
        code: g.code,
        temCampos: true,
      })
      expect({ code: g.code, temItens: (g.items as unknown[]).length > 0 }).toEqual({
        code: g.code,
        temItens: true,
      })
    }
  })

  it('o seed AGORA nao tem mais o modelo unico `geotecnia`', () => {
    // O desenho novo desmembrou em tres. Se alguem reintroduzir `geotecnia` no
    // seed, a 0094 e este teste entram em contradicao - e e bom que entrem.
    const codes = (SEEDS.MODELOS as Array<{ code: string }>).map((m) => m.code)
    expect(codes).not.toContain('geotecnia')
    expect(codes.sort()).toEqual([
      'geotecnia-estaqueamento',
      'geotecnia-nivelamento',
      'geotecnia-preenchimento',
      'poliureia',
    ])
  })

  it('poliureia inline tem os 6 itens (incluindo os kits de primer)', () => {
    const g = rodarMigracao().find((x) => x.code === 'poliureia')!
    const labels = (g.items as Array<{ label: string }>).map((i) => i.label)
    expect(labels).toContain('Kits de primer normal')
    expect(labels).toContain('Kits de primer metalico')
    expect(labels).toHaveLength(6)
  })
})
