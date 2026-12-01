import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 - regressao de 01/12/2026: o helper C14 montava o filtro com
// placeholders (`role = {:role} && module = {:module}`) e passava os valores em
// bind params. O runtime do Skip recusava com "Invalid module" e a rota
// `GET /backend/v1/budget-models` devolvia "Something went wrong" na tela.
// Aqui um app falso reproduz o runtime: se o helper voltar a usar bind params,
// o teste quebra em vez de o defeito reaparecer so no preview.
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const load = (rel: string) => {
  const mod = { exports: {} as Record<string, unknown> }
  new Function('module', 'exports', readFileSync(path.join(HOOKS, rel), 'utf8'))(mod, mod.exports)
  return mod.exports as Record<string, any>
}
const PERMS = load('lib/permissions.js')

// App que se comporta como o runtime: bind params de filtro => "Invalid module".
function appCom(rows: Array<Record<string, unknown>>) {
  const consultas: Array<{ filter: string; bind: unknown }> = []
  return {
    consultas,
    findRecordsByFilter: (
      _col: string,
      filter: string,
      _sort: string,
      _limit: number,
      _offset: number,
      bind?: unknown,
    ) => {
      consultas.push({ filter, bind })
      if (bind !== undefined) throw new Error('Invalid module')
      return rows.map((r) => ({
        getBool: (f: string) => Boolean(r[f]),
        getString: (f: string) => String(r[f] ?? ''),
      }))
    },
  }
}

describe('permissions.js — filtro sem bind params', () => {
  it('monta o filtro com os valores interpolados', () => {
    const app = appCom([{ can_view: true }])
    PERMS.hasMatrix(app, 'engenharia', 'modelos', 'view')
    expect(app.consultas).toHaveLength(1)
    expect(app.consultas[0].bind).toBeUndefined()
    expect(app.consultas[0].filter).toBe("role = 'engenharia' && module = 'modelos'")
  })

  it('respeita a matriz quando existe linha', () => {
    const app = appCom([{ can_view: true, can_edit: false }])
    expect(PERMS.hasMatrix(app, 'engenharia', 'modelos', 'view')).toBe(true)
    expect(PERMS.hasMatrix(app, 'engenharia', 'modelos', 'edit')).toBe(false)
  })

  it('nega quando a linha existe com a flag falsa', () => {
    const app = appCom([{ can_view: false }])
    expect(PERMS.hasMatrix(app, 'engenharia', 'modelos', 'view')).toBe(false)
  })

  it('sem linha na matriz, so admin passa (compatibilidade)', () => {
    const app = appCom([])
    expect(PERMS.hasMatrix(app, 'admin', 'modelos', 'view')).toBe(true)
    expect(PERMS.hasMatrix(app, 'engenharia', 'modelos', 'view')).toBe(false)
  })

  it('escapa aspas no valor para nao quebrar o filtro', () => {
    const app = appCom([{ can_view: true }])
    PERMS.hasMatrix(app, "a'b", 'modelos', 'view')
    expect(app.consultas[0].filter).toBe("role = 'a''b' && module = 'modelos'")
  })

  it('nega acao invalida sem consultar', () => {
    const app = appCom([{ can_view: true }])
    expect(PERMS.hasMatrix(app, 'admin', 'modelos', 'publish')).toBe(false)
    expect(app.consultas).toHaveLength(0)
  })

  it('denyReason: papel e matriz juntos', () => {
    const app = appCom([{ can_edit: true }])
    expect(PERMS.denyReason(app, 'comercial', 'modelos', 'edit')).toContain('Engenharia')
    expect(PERMS.denyReason(app, 'engenharia', 'modelos', 'edit')).toBe('')
  })
})
