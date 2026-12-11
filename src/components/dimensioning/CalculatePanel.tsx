import { useMemo, useState } from 'react'
import { AlertTriangle, Calculator, ChevronDown, ChevronRight } from 'lucide-react'
import { calcularSolucao, type CalculoItem, type CalculoResposta } from '@/services/dimensioningCalculate'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import ConfirmPanel from '@/components/dimensioning/ConfirmPanel'
import AdjustPanel from '@/components/dimensioning/AdjustPanel'
import FreezePanel from '@/components/dimensioning/FreezePanel'
import type { Solution } from '@/services/dimensioningSolutions'

// T2.6 — calcular a solução e mostrar a origem de cada valor (SPEC-2-003).
//
// A tela NÃO calcula: manda os valores das entradas e o servidor devolve o
// resultado com a memória (passos). A aritmética decimal e o arredondamento são
// do contrato homologado; calcular aqui daria dois motores e duas respostas.
//
// Não confundir com a consolidação (T2.21), que soma quantidades INFORMADAS.
// Aqui a quantidade é CALCULADA pela fórmula da composição.
type Props = {
  opportunityId: string
  solucao: Solution | null
  /** A solução acabou de ser salva: o cálculo anterior deixa de valer. */
  versaoDaSolucao?: number
}

type ErroCalculo = {
  mensagem: string
  reason?: string
  doCadastro?: boolean
  pendencias?: Array<{ kind: string; field: string; message: string }>
}

export default function CalculatePanel({ opportunityId, solucao, versaoDaSolucao }: Props) {
  const [valores, setValores] = useState<Record<string, Record<string, string>>>({})
  const [calculando, setCalculando] = useState(false)
  const [resposta, setResposta] = useState<CalculoResposta | null>(null)
  const [erro, setErro] = useState<ErroCalculo | null>(null)
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  // T2.7: a confirmacao acontece; o aviso tem de SOBREVIVER a ela. Deixar o
  // painel-filho mostrar "confirmado" e depois desmonta-lo apagava a unica
  // prova de que a acao deu certo - o usuario via a tela voltar ao inicio.
  const [congelado, setCongelado] = useState(false)
  const [confirmado, setConfirmado] = useState(false)

  // As entradas que a fórmula de cada item pede. Vêm do snapshot da solução:
  // é o contrato que a pessoa escolheu, não o cadastro atual.
  const entradasPorItem = useMemo(() => {
    const mapa: Record<string, Array<{ name: string; unit: string; required: boolean }>> = {}
    if (!solucao) return mapa
    const snapshot = (solucao.snapshot ?? {}) as Record<string, Record<string, unknown>>
    for (const item of solucao.items) {
      const snap = snapshot[item.composition_version_id]
      if (!snap) continue
      let inputs: Array<{ name?: string; unit?: string; required?: boolean }> = []
      try {
        const bruto = snap.inputs
        inputs = typeof bruto === 'string' ? JSON.parse(bruto) : (bruto as typeof inputs) ?? []
      } catch {
        inputs = []
      }
      mapa[item.composition_version_id] = inputs
        .filter((i) => i && i.name)
        .map((i) => ({ name: String(i.name), unit: String(i.unit ?? ''), required: i.required === true }))
    }
    return mapa
  }, [solucao])

  const temFormula = useMemo(() => {
    if (!solucao) return false
    const snapshot = (solucao.snapshot ?? {}) as Record<string, Record<string, unknown>>
    return solucao.items.some((item) => {
      const snap = snapshot[item.composition_version_id]
      if (!snap) return false
      const ast = snap.formulaAst
      return typeof ast === 'string' ? ast.trim() !== '' && ast !== 'null' : !!ast
    })
  }, [solucao])

  if (!solucao || solucao.items.length === 0) return null

  const alterarValor = (versionId: string, campo: string, valor: string) => {
    setValores((atual) => ({
      ...atual,
      [versionId]: { ...(atual[versionId] ?? {}), [campo]: valor },
    }))
  }

  const calcular = async () => {
    setCalculando(true)
    setErro(null)
    setResposta(null)
    try {
      const r = await calcularSolucao({ opportunityId, values: valores })
      setResposta(r)
    } catch (e: unknown) {
      const data = (e as { data?: Record<string, unknown> })?.data ?? {}
      setErro({
        mensagem: getErrorMessage(e),
        reason: typeof data.reason === 'string' ? data.reason : undefined,
        doCadastro: data.doCadastro === true,
        pendencias: Array.isArray(data.pendencies)
          ? (data.pendencies as Array<{ kind: string; field: string; message: string }>)
          : undefined,
      })
    } finally {
      setCalculando(false)
    }
  }

  return (
    <div className="rounded-[12px] border border-mg-line bg-mg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[14px] font-bold text-mg-ink">Cálculo da solução</h4>
        <span className="text-[12px] text-mg-muted">sem gravar, sem aprovar</span>
      </div>
      <p className="mt-1 text-[12px] text-mg-muted">
        Informe as entradas de cada composição. O servidor calcula pela fórmula homologada e
        mostra os passos — cada número fica rastreável até a origem.
      </p>

      {!temFormula && (
        <p className="mt-3 rounded-[10px] border border-mg-warn bg-mg-warn-bg p-3 text-[12px] text-mg-warn">
          Nenhuma composição desta solução tem fórmula no snapshot. A quantidade continua sendo
          informada a mão (consolidação abaixo); não há o que calcular.
        </p>
      )}

      {temFormula && (
        <>
          <div className="mt-3 space-y-3">
            {solucao.items.map((item) => {
              const entradas = entradasPorItem[item.composition_version_id] ?? []
              if (entradas.length === 0) return null
              return (
                <div
                  key={item.composition_version_id}
                  className="rounded-[10px] border border-mg-line bg-mg-surface-2 p-3"
                >
                  <p className="text-[13px] font-semibold text-mg-ink">
                    {item.code} <span className="font-normal text-mg-muted">v{item.version}</span>
                  </p>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {entradas.map((campo) => (
                      <label key={campo.name} className="block text-[12px] font-semibold text-mg-ink">
                        {campo.name}
                        {campo.unit ? ` (${campo.unit})` : ''}
                        {campo.required ? ' *' : ''}
                        <input
                          type="text"
                          inputMode="decimal"
                          value={valores[item.composition_version_id]?.[campo.name] ?? ''}
                          onChange={(e) =>
                            alterarValor(item.composition_version_id, campo.name, e.target.value)
                          }
                          placeholder="ex.: 1000"
                          className="mt-1 min-h-[40px] w-full rounded-[8px] border border-mg-line bg-mg-surface px-3 text-[14px] outline-none focus:border-mg-brand focus:ring-4 focus:ring-mg-brand/15"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => void calcular()}
            disabled={calculando}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-mg-brand px-4 text-[14px] font-semibold text-white disabled:opacity-60"
          >
            <Calculator aria-hidden="true" className="h-4 w-4" />
            {calculando ? 'Calculando…' : 'Calcular'}
          </button>
        </>
      )}

      {erro && (
        <div
          className="mt-3 rounded-[10px] border border-mg-crit bg-mg-crit-bg p-3 text-[12px] text-mg-crit"
          role="alert"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">{erro.mensagem}</p>
              {erro.doCadastro && (
                <p className="mt-1">
                  O problema está no cadastro da composição, não no valor que você informou.
                </p>
              )}
              {erro.pendencias && erro.pendencias.length > 0 && (
                <ul className="mt-2 list-disc pl-4">
                  {erro.pendencias.map((p, i) => (
                    <li key={`${p.kind}-${i}`}>{p.message}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {resposta && (
        <div className="mt-4 space-y-3">
          {resposta.resultados.map((item, indice) => (
            <ResultadoItem
              key={item.compositionVersionId}
              item={item}
              itemIndex={indice}
              opportunityId={opportunityId}
              aberto={abertos[item.compositionVersionId] === true}
              alternar={() =>
                setAbertos((atual) => ({
                  ...atual,
                  [item.compositionVersionId]: !atual[item.compositionVersionId],
                }))
              }
            />
          ))}

          {resposta.semContrato.length > 0 && (
            <div className="rounded-[10px] border border-mg-line bg-mg-surface-2 p-3 text-[12px] text-mg-muted">
              {resposta.semContrato.map((s) => (
                <p key={`${s.code}-${s.itemIndex}`}>{s.message}</p>
              ))}
            </div>
          )}

          <p className="text-[11px] text-mg-muted">{resposta.aviso}</p>

          {confirmado && (
            <div
              className="mt-4 rounded-[12px] border border-mg-ok bg-mg-ok-bg p-4 text-[13px] text-mg-ok"
              role="status"
            >
              <p className="font-semibold">Solução confirmada tecnicamente.</p>
              <p className="mt-1">
                A justificativa, a memória e quem confirmou ficaram registradas em auditoria.
              </p>
            </div>
          )}

          {/* T2.9 - congelar so aparece sobre versao CONFIRMADA. E a ultima
              acao da solucao, entao vem depois de confirmar, nunca antes. */}
          {confirmado && solucao.status !== 'congelado' && resposta.version !== undefined && (
            <FreezePanel
              opportunityId={opportunityId}
              versao={resposta.version}
              itens={resposta.itensCalculados.length}
              ajustes={0}
              aoCongelar={() => setCongelado(true)}
            />
          )}

          {congelado && (
            <div className="mt-4 rounded-[12px] border border-mg-ok bg-mg-ok-bg p-4 text-[13px] text-mg-ok" role="status">
              <p className="font-semibold">Versao congelada.</p>
              <p className="mt-1">
                Esta solucao e agora somente leitura: o que foi aprovado ficou
                gravado com a memoria do calculo e os ajustes.
              </p>
            </div>
          )}

          {!confirmado && resposta.version !== undefined && resposta.version > 0 && (
            <ConfirmPanel
              opportunityId={opportunityId}
              versao={resposta.version}
              itens={resposta.itensCalculados}
              aoConfirmar={() => setConfirmado(true)}
            />
          )}
        </div>
      )}
    </div>
  )
}

// A unidade "1" é ADIMENSIONAL: mostrá-la colada ao número ("1.5 1") parece
// erro de digitação. O motor usa "1" para dizer "sem unidade".
function rotuloValor(v: { valor: string; unidade: string }): string {
  if (!v.unidade || v.unidade === '1') return v.valor
  return v.valor + ' ' + v.unidade
}

function ResultadoItem({
  item,
  itemIndex,
  opportunityId,
  aberto,
  alternar,
}: {
  item: CalculoItem
  itemIndex: number
  opportunityId: string
  aberto: boolean
  alternar: () => void
}) {
  return (
    <div className="rounded-[10px] border border-mg-line bg-mg-surface-2 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] font-semibold text-mg-ink">
          {item.code} <span className="font-normal text-mg-muted">v{item.version}</span>
        </p>
        <p className="text-[16px] font-bold text-mg-brand">
          {item.resultado.valor} <span className="text-[13px] font-normal">{item.resultado.unidade}</span>
        </p>
      </div>

      <button
        type="button"
        onClick={alternar}
        className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-mg-brand underline"
      >
        {aberto ? <ChevronDown aria-hidden="true" className="h-3 w-3" /> : <ChevronRight aria-hidden="true" className="h-3 w-3" />}
        {aberto ? 'Ocultar memória' : `Ver memória (${item.passos.length} passo${item.passos.length === 1 ? '' : 's'})`}
      </button>

      {aberto && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="border-b border-mg-line text-mg-muted">
                <th className="py-1 pr-3 font-semibold">Passo</th>
                <th className="py-1 pr-3 font-semibold">Operação</th>
                <th className="py-1 pr-3 font-semibold">Origem</th>
                <th className="py-1 font-semibold">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {item.passos.map((p) => (
                <tr key={p.passo} className="border-b border-mg-line/60">
                  <td className="py-1 pr-3 text-mg-muted">{p.passo}</td>
                  <td className="py-1 pr-3 text-mg-ink">{p.operacao}</td>
                  <td className="py-1 pr-3 text-mg-muted">
                    {p.a ? `${p.a.origem} = ${rotuloValor(p.a)}` : ''}
                    {p.b ? ` · ${p.b.origem} = ${rotuloValor(p.b)}` : ''}
                  </td>
                  <td className="py-1 font-semibold text-mg-ink">
                    {rotuloValor(p.resultado)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-mg-muted">
            Bruto: {item.bruto} · precisão {item.precisao} · arredondamento {item.arredondamento}
            {item.exato ? ' · exato' : ' · com arredondamento intermediário'}
          </p>
        </div>
      )}
    </div>
  )
}
