import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { getUsableCompositions, type UsableComposition } from '@/services/compositions'
import {
  getSolution,
  saveSolution,
  type Solution,
  type SolutionError,
  type SolutionItemPayload,
} from '@/services/dimensioningSolutions'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { consolidar, type ConsolidationResult } from '@/lib/dimensioningConsolidation'
import CalculatePanel from '@/components/dimensioning/CalculatePanel'
import FreezePanel from '@/components/dimensioning/FreezePanel'
import ClonePanel from '@/components/dimensioning/ClonePanel'
import ReconfirmPanel from '@/components/dimensioning/ReconfirmPanel'
import ExportPanel from '@/components/dimensioning/ExportPanel'

// T2.20 — montar a solução técnica com várias composições (SPEC-2-008).
//
// A tela NÃO decide se um item pode entrar: mostra o que o servidor liberou em
// `compositions/usable` e manda a escolha para o servidor validar de novo.

type ItemEmMontagem = {
  composition_version_id: string
  code: string
  version: number
  output_unit: string
  family: string
  justification: string
  quantity: string
}

const inputBase =
  'mt-1.5 min-h-[44px] w-full rounded-[10px] border bg-mg-surface px-3 text-[14px] font-normal outline-none focus:ring-4'
const inputOk = 'border-mg-line focus:border-mg-brand focus:ring-mg-brand/15'
const inputBad = 'border-mg-crit focus:border-mg-crit focus:ring-mg-crit/15'
const labelClass = 'block text-[13px] font-semibold text-mg-ink'
const cardClass = 'rounded-[12px] border border-mg-line bg-mg-surface p-4'

const MIN_JUSTIFICATIVA = 10
const MAX_JUSTIFICATIVA = 1000

export default function SolutionBuilder({ opportunityId }: { opportunityId: string }) {
  const [solucao, setSolucao] = useState<Solution | null>(null)
  const [itens, setItens] = useState<ItemEmMontagem[]>([])
  const [utilizaveis, setUtilizaveis] = useState<UsableComposition[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erroSalvar, setErroSalvar] = useState<SolutionError | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [familia, setFamilia] = useState('')
  const [adicionando, setAdicionando] = useState('')
  const [mostrarErros, setMostrarErros] = useState(false)
  const [snapshotItens, setSnapshotItens] = useState<Record<string, unknown>>({})

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErroCarga(null)
    try {
      const respostaSolucao = await getSolution(opportunityId)
      // getUsableCompositions devolve { items, count, outOfWindow } — NAO um
      // array. Tratar como array quebra a arvore React inteira
      // ("utilizaveis is not iterable") e o QA nao pega, porque o erro so
      // aparece em runtime.
      const respComposicoes = await getUsableCompositions()
      setUtilizaveis(
        Array.isArray(respComposicoes) ? respComposicoes : (respComposicoes.items ?? []),
      )
      const resp = respostaSolucao
      const salva = resp.solution
      setSolucao(salva)
      setSnapshotItens((salva?.snapshot ?? {}) as Record<string, unknown>)
      if (salva) {
        setFamilia(salva.family)
        setItens(
          salva.items.map((i) => ({
            composition_version_id: i.composition_version_id,
            code: i.code,
            version: i.version,
            output_unit: i.output_unit,
            family: String(i.family ?? salva.family),
            justification: String(i.justification ?? ''),
            quantity: String(i.quantity ?? ''),
          })),
        )
      } else {
        setItens([])
      }
    } catch (e: unknown) {
      setErroCarga(getErrorMessage(e))
    } finally {
      setCarregando(false)
    }
  }, [opportunityId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const familiasDisponiveis = useMemo(() => {
    const set = new Set<string>()
    for (const c of utilizaveis) set.add(c.family)
    return Array.from(set).sort()
  }, [utilizaveis])

  const compativeis = useMemo(
    () => utilizaveis.filter((c) => !familia || c.family === familia),
    [utilizaveis, familia],
  )

  const consolidacao: ConsolidationResult | null = useMemo(() => {
    if (itens.length === 0) return null
    try {
      // T2.35: `consolidar` recebe UM objeto `{ items }`. Antes era chamada com
      // dois argumentos posicionais (`itens`, `snapshot`), assinatura que a
      // funcao nao tem desde a T2.21 — o `throw` caia no `catch` e a
      // consolidacao NUNCA aparecia na tela. O snapshot entra dentro de cada
      // item, que e de onde a funcao le os recursos.
      const paraConsolidar = itens.map((i) => {
        const snap = (snapshotItens as Record<string, unknown>)[i.composition_version_id]
        const recursos = snap && typeof snap === 'object' ? (snap as { resources?: unknown }).resources : null
        let lista: unknown = recursos
        if (typeof recursos === 'string') {
          try {
            lista = JSON.parse(recursos)
          } catch (_) {
            lista = null
          }
        }
        return {
          order: i.order,
          code: i.code,
          version: i.version,
          quantity: i.quantity,
          quantity_unit: i.output_unit,
          resources: Array.isArray(lista) ? lista : [],
        }
      })
      return consolidar({ items: paraConsolidar })
    } catch (_) {
      return null
    }
  }, [itens, snapshotItens])

  const erros = useMemo(() => {
    const out: Record<string, string> = {}
    itens.forEach((i, idx) => {
      if (i.justification.trim().length < MIN_JUSTIFICATIVA) {
        out['j' + idx] = 'Justificativa precisa de ' + MIN_JUSTIFICATIVA + '+ caracteres.'
      }
      if (!i.quantity.trim()) out['q' + idx] = 'Informe a quantidade.'
    })
    if (!familia) out['familia'] = 'Escolha a família.'
    return out
  }, [itens, familia])

  const podeSalvar = Object.keys(erros).length === 0 && itens.length > 0 && !salvando

  const adicionar = () => {
    const escolhida = compativeis.find((c) => c.id === adicionando)
    if (!escolhida) return
    if (itens.some((i) => i.composition_version_id === escolhida.id)) {
      setAviso('Esta composição já está na solução.')
      return
    }
    setItens((atual) => [
      ...atual,
      {
        composition_version_id: escolhida.id,
        code: escolhida.code,
        version: escolhida.version,
        output_unit: escolhida.output_unit,
        family: escolhida.family,
        justification: '',
        quantity: '',
      },
    ])
    setAdicionando('')
    setAviso(null)
  }

  const mover = (idx: number, dir: -1 | 1) => {
    const alvo = idx + dir
    if (alvo < 0 || alvo >= itens.length) return
    setItens((atual) => {
      const copia = [...atual]
      const item = copia[idx]
      copia[idx] = copia[alvo]
      copia[alvo] = item
      return copia
    })
  }

  const remover = (idx: number) => {
    setItens((atual) => atual.filter((_, i) => i !== idx))
  }

  const salvar = async () => {
    setSalvando(true)
    setErroSalvar(null)
    setMostrarErros(true)
    try {
      const payload: SolutionItemPayload[] = itens.map((i, ordem) => ({
        composition_version_id: i.composition_version_id,
        code: i.code,
        version: i.version,
        output_unit: i.output_unit,
        family: i.family,
        justification: i.justification.trim(),
        quantity: i.quantity.trim(),
        order: ordem + 1,
      }))
      await saveSolution({ opportunityId, family: familia, items: payload })
      setAviso('Solução salva.')
      await carregar()
    } catch (e: unknown) {
      const data = (e as { data?: Record<string, unknown> })?.data ?? {}
      setErroSalvar({
        mensagem: getErrorMessage(e),
        reason: typeof data.reason === 'string' ? data.reason : undefined,
      })
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) {
    return (
      <div className={cardClass}>
        <p className="text-[13px] text-mg-muted">Carregando a solução…</p>
      </div>
    )
  }

  if (erroCarga) {
    return (
      <div className={cardClass}>
        <p className="text-[13px] text-mg-crit">{erroCarga}</p>
      </div>
    )
  }

  const somenteLeitura = !!solucao && solucao.status !== 'rascunho'

  return (
    <div className="space-y-5">
      <div className={cardClass}>
        <h3 className="text-[15px] font-bold text-mg-ink">Solução técnica</h3>
        <p className="mt-1 text-[13px] text-mg-muted">
          Monte a solução com as composições homologadas e vigentes. Cada item precisa de uma
          justificativa: por que esta composição entra na solução.
        </p>

        {somenteLeitura && (
          <div
            className="mt-3 rounded-[10px] border border-mg-brand bg-mg-brand/5 p-3 text-[13px] text-mg-ink"
            role="status"
          >
            {solucao?.status === 'congelado' ? (
              <>
                <p className="font-semibold">Versão congelada — somente leitura.</p>
                <p className="mt-1 text-mg-muted">
                  {solucao?.frozen
                    ? 'Versão ' +
                      solucao.frozen.versao +
                      ', congelada em ' +
                      new Date(solucao.frozen.congeladoEm).toLocaleString('pt-BR') +
                      '. O que foi aprovado ficou gravado com a memória do cálculo e os ajustes.'
                    : 'O que foi aprovado ficou gravado. Editar exige uma versão nova.'}
                </p>
              </>
            ) : (
              <>
                Esta solução está <strong>confirmada</strong> e não pode ser editada. Ajustar um
                valor a devolve para rascunho.
              </>
            )}
          </div>
        )}

        {solucao?.clonedFrom && (
          <div className="mt-3 rounded-[10px] border border-mg-warn bg-mg-warn-bg p-3 text-[12px] text-mg-warn">
            Esta é uma versão nova, criada a partir de outra. A aprovação anterior{' '}
            <strong>não acompanha</strong>: recalcule e confirme antes de congelar.
          </div>
        )}

        <div className="mt-4">
          <label className={labelClass} htmlFor="solucao-familia">
            Família da solução *
          </label>
          {familiasDisponiveis.length === 0 ? (
            <p className="mt-1.5 text-[13px] text-mg-warn" role="status">
              Nenhuma versão utilizável hoje. Homologue composições em{' '}
              <strong>Biblioteca técnica</strong> antes de montar a solução.
            </p>
          ) : (
            <select
              id="solucao-familia"
              value={familia}
              onChange={(event) => setFamilia(event.target.value)}
              disabled={somenteLeitura}
              className={
                inputBase +
                ' ' +
                (mostrarErros && erros['familia'] ? inputBad : inputOk) +
                ' disabled:opacity-60'
              }
            >
              <option value="">Escolha a família</option>
              {familiasDisponiveis.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          )}
        </div>

        {!somenteLeitura && (
          <div className="mt-4 rounded-[10px] border border-mg-line bg-mg-bg p-3">
            <label className={labelClass} htmlFor="solucao-adicionar">
              Adicionar composição
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <select
                id="solucao-adicionar"
                value={adicionando}
                onChange={(event) => setAdicionando(event.target.value)}
                className={inputBase + ' ' + inputOk + ' flex-1'}
              >
                <option value="">Escolha uma versão homologada</option>
                {compativeis.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} v{c.version} — {c.output_unit}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={adicionar}
                disabled={!adicionando}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-mg-brand px-4 text-[14px] font-semibold text-white disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Adicionar
              </button>
            </div>
          </div>
        )}

        {aviso && (
          <p className="mt-3 text-[13px] text-mg-ok" role="status">
            {aviso}
          </p>
        )}
        {erroSalvar && (
          <div className="mt-3 rounded-[10px] border border-mg-crit bg-mg-crit-bg p-3 text-[13px] text-mg-crit">
            <p className="font-semibold">{erroSalvar.mensagem}</p>
            {erroSalvar.reason === 'composition_not_usable' && (
              <p className="mt-1">
                A versão deixou de ser utilizável entre a leitura e a gravação. Atualize a lista.
              </p>
            )}
          </div>
        )}

        {itens.length === 0 ? (
          <p className="mt-4 text-[13px] text-mg-muted">Nenhuma composição na solução ainda.</p>
        ) : (
          <div className="mt-4 grid gap-3">
            {itens.map((item, idx) => (
              <div
                key={item.composition_version_id + idx}
                className="rounded-[10px] border border-mg-line p-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[13px] font-bold text-mg-ink">
                    {idx + 1}. {item.code} v{item.version}{' '}
                    <span className="font-normal text-mg-muted">· {item.output_unit}</span>
                  </p>
                  {!somenteLeitura && (
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => mover(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Mover para cima"
                        className="rounded-[8px] border border-mg-line p-2 disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => mover(idx, 1)}
                        disabled={idx === itens.length - 1}
                        aria-label="Mover para baixo"
                        className="rounded-[8px] border border-mg-line p-2 disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remover(idx)}
                        aria-label="Remover item"
                        className="min-h-[44px] min-w-[44px] rounded-[8px] border border-mg-crit p-2 text-mg-crit"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-2 grid gap-3 md:grid-cols-2">
                  <div>
                    <label className={labelClass} htmlFor={'qtd-' + idx}>
                      Quantidade produzida *
                    </label>
                    <input
                      id={'qtd-' + idx}
                      value={item.quantity}
                      onChange={(event) =>
                        setItens((atual) =>
                          atual.map((x, i) =>
                            i === idx ? { ...x, quantity: event.target.value } : x,
                          ),
                        )
                      }
                      disabled={somenteLeitura}
                      inputMode="decimal"
                      className={
                        inputBase +
                        ' ' +
                        (mostrarErros && erros['q' + idx] ? inputBad : inputOk) +
                        ' disabled:opacity-60'
                      }
                    />
                    {mostrarErros && erros['q' + idx] && (
                      <p className="mt-1 text-[11px] text-mg-crit">{erros['q' + idx]}</p>
                    )}
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={'just-' + idx}>
                      Por que esta composição *
                    </label>
                    <input
                      id={'just-' + idx}
                      value={item.justification}
                      onChange={(event) =>
                        setItens((atual) =>
                          atual.map((x, i) =>
                            i === idx ? { ...x, justification: event.target.value } : x,
                          ),
                        )
                      }
                      disabled={somenteLeitura}
                      className={
                        inputBase +
                        ' ' +
                        (mostrarErros && erros['j' + idx] ? inputBad : inputOk) +
                        ' disabled:opacity-60'
                      }
                    />
                    {mostrarErros && erros['j' + idx] && (
                      <p className="mt-1 text-[11px] text-mg-crit">{erros['j' + idx]}</p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!somenteLeitura && itens.length > 0 && (
          <button
            type="button"
            onClick={salvar}
            disabled={!podeSalvar}
            className="mt-4 inline-flex min-h-[44px] items-center rounded-[10px] bg-mg-brand px-4 text-[14px] font-semibold text-white disabled:opacity-50"
          >
            {salvando ? 'Salvando…' : 'Salvar solução'}
          </button>
        )}
      </div>

      {itens.length > 0 && <CalculatePanel opportunityId={opportunityId} solucao={solucao} />}

      {/* T2.9 - congelar aparece sobre a versao CONFIRMADA, sem exigir
          recalcular: recalcular subiria confirm_version e invalidaria a
          confirmacao que esta sendo congelada. */}
      {solucao?.status === 'confirmado' && (
        <FreezePanel
          opportunityId={opportunityId}
          versao={solucao.confirmVersion ?? 0}
          itens={solucao.itemCount ?? solucao.items.length}
          aoCongelar={() => void carregar()}
        />
      )}

      {/* T2.23 - exportar SO existe sobre o congelado, e o botao nao e' a
          barreira: o servidor recusa rascunho por chamada direta tambem. */}
      {solucao?.status === 'congelado' && (
        <ExportPanel
          opportunityId={opportunityId}
          versaoCongelada={solucao.frozen?.versao ?? solucao.confirmVersion ?? 0}
        />
      )}

      {/* T2.10 - a versao congelada nao se reabre: o caminho e gerar uma nova.
          O painel so aparece sobre o CONGELADO e diz, em texto, que a aprovacao
          anterior nao acompanha. */}
      {solucao?.status === 'congelado' && (
        <ClonePanel
          opportunityId={opportunityId}
          fromRunId={solucao.id}
          itens={solucao.itemCount ?? solucao.items.length}
          aoClonar={() => void carregar()}
        />
      )}

      {solucao?.reconfirmations && solucao.reconfirmations.length > 0 && (
        <ReconfirmPanel
          opportunityId={opportunityId}
          itens={solucao.reconfirmations}
          aoReconfirmar={() => void carregar()}
        />
      )}

      {consolidacao && consolidacao.resources.length > 0 && (
        <div className={cardClass}>
          <h4 className="text-[14px] font-bold text-mg-ink">Quantitativos por recurso</h4>
          <p className="mt-1 text-[12px] text-mg-muted">
            Soma exata das parcelas de cada recurso. Sem custo e sem preço — esta etapa só consolida
            material e mão de obra.
          </p>
          <div className="mt-3 grid gap-3">
            {consolidacao.resources.map((r) => (
              <div key={r.resource_id + r.unit} className="rounded-[10px] border border-mg-line p-3">
                <div className="flex justify-between gap-3">
                  <p className="text-[13px] font-semibold text-mg-ink">{r.resource_id}</p>
                  <p className="text-[13px] font-bold text-mg-ink">
                    {r.total} {r.unit}
                  </p>
                </div>
                <ul className="mt-2 grid gap-1 border-t border-mg-line pt-2">
                  {r.parcelas.map((p) => (
                    <li
                      key={p.item + '-' + p.composition}
                      className="flex justify-between gap-3 text-[12px] text-mg-muted"
                    >
                      <span>
                        {p.item}. {p.composition} v{p.version} · {p.quantity} {p.quantityUnit} ×{' '}
                        {p.coefficient}
                      </span>
                      <span className="font-semibold text-mg-ink">{p.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {consolidacao.divergent.length > 0 && (
            <div className="mt-3 rounded-[10px] border border-mg-warn bg-mg-warn-bg p-3 text-[12px] text-mg-warn">
              {consolidacao.divergent.map((d, i) => (
                <p key={i} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{d.aviso}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
