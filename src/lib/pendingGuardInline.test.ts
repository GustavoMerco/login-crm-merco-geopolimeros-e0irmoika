import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.22 — a cópia inline do guard na rota tem de ser IDÊNTICA à lib.
//
// Por que existe cópia: o runtime do Skip recusa require de arquivo local
// ("Invalid module", provado por sonda em 02/12/2026 nas 3 formas de caminho),
// e declaração no topo do arquivo também é recusada (QA: "JSVM executes
// callbacks in a separate VM pool"). Logo o guard precisa estar dentro do
// callback, e a lib existe para o Node poder testá-lo.
//
// Duas cópias sem trava divergem em silêncio — foi o que aconteceu com o motor
// decimal e com o seed de modelos. Este teste é a trava: se alguém mudar a
// regra num lugar só, a suíte quebra aqui, antes de a divergência virar
// pendência errada na tela do engenheiro.
const ROOT = path.resolve(__dirname, '../..')
const GUARD_PATH = path.join(ROOT, 'pocketbase/hooks/lib/pending_guard.js')
const ROUTE_PATH = path.join(ROOT, 'pocketbase/hooks/dimensioning_pending.js')

/** Extrai o bloco do guard de um texto, entre os marcadores BEGIN/END. */
function extrairBloco(texto: string): string {
  const inicio = texto.indexOf('// >>> GUARD-BEGIN')
  const fim = texto.indexOf('// <<< GUARD-END')
  if (inicio === -1 || fim === -1) throw new Error('marcadores GUARD-BEGIN/GUARD-END ausentes')
  return texto.slice(inicio + '// >>> GUARD-BEGIN'.length, fim).trim()
}

/**
 * Normaliza para comparar CONTEÚDO, não diagramação.
 *
 * A lib fica na coluna 0; a cópia na rota fica dentro do callback, indentada.
 * Comparar os bytes crus acusaria só a indentação e esconderia o que importa.
 * Cada linha é aparada e as linhas vazias nas pontas descartadas: qualquer
 * mudança real de regra, texto de mensagem, limite ou ordem ainda quebra aqui.
 */
function linhasDe(bloco: string): string[] {
  return bloco
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha, i, todas) => {
      // remove vazias das pontas, mas preserva as do meio (legibilidade conta
      // menos que a estrutura quando alguém compara)
      if (linha !== '') return true
      const antes = todas.slice(0, i).some((l) => l !== '')
      const depois = todas.slice(i + 1).some((l) => l !== '')
      return antes && depois
    })
}

describe('T2.22 — cópia inline do guard é idêntica à lib', () => {
  it('o bloco inline da rota bate com pocketbase/hooks/lib/pending_guard.js', () => {
    const lib = readFileSync(GUARD_PATH, 'utf8')
    const rota = readFileSync(ROUTE_PATH, 'utf8')

    const blocoLib = extrairBloco(lib)
    const blocoRota = extrairBloco(rota)

    // Mesmo número de linhas e mesmo conteúdo linha a linha: uma regra, um
    // lugar para mudar. A cópia na rota existe só porque o runtime do Skip não
    // carrega módulo local.
    expect(linhasDe(blocoRota)).toEqual(linhasDe(blocoLib))
  })

  it('a rota não usa require de arquivo local', () => {
    const rota = readFileSync(ROUTE_PATH, 'utf8')
    // `$apis.requireAuth()` é a guarda de autenticação, não um require de módulo.
    const semAuthGuard = rota.replace(/\$apis\.requireAuth\(\)/g, '')
    expect(semAuthGuard).not.toMatch(/\brequire\s*\(/)
  })

  it('a rota não declara nada no topo fora do callback (JSVM usa pool separado)', () => {
    const rota = readFileSync(ROUTE_PATH, 'utf8')
    const antesDoRouterAdd = rota.slice(0, rota.indexOf('routerAdd('))
    // Só comentários podem existir antes do routerAdd.
    const semComentarios = antesDoRouterAdd
      .split('\n')
      .filter((linha) => {
        const t = linha.trim()
        return t !== '' && !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*')
      })
      .join('\n')
    expect(semComentarios.trim()).toBe('')
  })
})
