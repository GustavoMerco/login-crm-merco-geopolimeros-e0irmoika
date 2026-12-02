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

// T2.20 — montar a solução técnica com várias composições (SPEC-2-008).
//
// A tela NÃO decide se um item pode entrar: mostra o que o servidor liberou em
// `compositions/usable` e manda a escolha para o servidor validar de novo. Ele
// relê a versão na hora de gravar, porque entre a leitura e a gravação ela pode
// ter sido inativada ou vencido.
//
// Recorte desta task: montar, justificar, ordenar, remover e reabrir. Cálculo,
// consolidação, pendências e exportação são T2.21/T2.22/T2.23 e NÃO aparecem
// aqui — prometer na tela o que não existe é pior do que não ter.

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
  // Recursos de cada versão, lidos do snapshot que o servidor gravou (T2.20).
  // A tela não inventa coeficiente: o que não está no snapshot não é somado.
  const [snapshotItens, setSnapshotItens] = useState<Record<string, unknown>>({})
  // Prazo e jornada alimentam a equipe (C15). Editáveis e visíveis no cálculo.
  const [prazoDias, setPrazoDias] = useState('')
  const [jornadaHoras, setJornadaHoras] = useState('8')

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const [respostaSolucao, respostaUtilizaveis] = await Promise.all([
        getSolution(opportunityId),
        getUsableCompositions(),
      ])
      setSolucao(respostaSolucao.solution)
      setUtilizaveis(respostaUtilizaveis.items)
      const recursos: Record<string, unknown> = {}
      const snap = respostaSolucao.solution?.snapshot ?? {}
      for (const chave in snap) {
        try {
          const bruto = snap[chave].resources
          recursos[chave] = typeof bruto === 'string' ? JSON.parse(bruto) : bruto
        } catch {
          recursos[chave] = []
        }
      }
      setSnapshotItens(recursos)
      setErroCarga(null)

      const salva = respostaSolucao.solution
      if (salva && salva.status === 'rascunho') {
        // Reabrir o rascunho: os itens voltam na ordem em que foram gravados.
        setItens(
          [...salva.items]
            .sort((a, b) => a.order - b.order)
            .map((i) => ({
              composition_version_id: i.composition_version_id,
              code: i.code,
              version: i.version,
              output_unit: i.output_unit,
              family: i.family,
              justification: i.justification,
              quantity: i.quantity ?? '',
            })),
        )
        setFamilia(salva.family)
      } else if (salva) {
        setItens([])
        setFamilia(salva.family)
      } else {
        setItens([])
      }
    } catch (error: unknown) {
      setErroCarga(getErrorMessage(error))
    } finally {
      setCarregando(false)
    }
  }, [opportunityId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  // Famílias que hoje têm versão utilizável. A solução é de UMA família; a
  // escolha dela filtra o que pode ser adicionado, em vez de deixar a pessoa
  // adicionar e ser recusada depois.
  const familiasDisponiveis = useMemo(() => {
    const nomes = new Set(utilizaveis.map((u) => u.family))
    return [...nomes].sort()
  }, [utilizaveis])

  const opcoes = useMemo(() => {
    if (!familia) return []
    return utilizaveis.filter((u) => u.family === familia)
  }, [utilizaveis, familia])

  const jaUsadas = useMemo(
    () => new Set(itens.map((i) => i.composition_version_id)),
    [itens],
  )

  const podeAdicionar = (id: string) =>
    !!id && !jaUsadas.has(id) && opcoes.some((o) => o.id === id)

  const adicionar = () => {
    if (!podeAdicionar(adicionando)) return
    const escolhida = opcoes.find((o) => o.id === adicionando)
    if (!escolhida) return
    setItens((atual) => [
      ...atual,
      {
        composition_version_id: escolhida.id,
        code: escolhida.code,
        version: escolhida.version,
        output_unit: escolhida.outputUnit,
        family: escolhida.family,
        justification: '',
        quantity: '',
      },
    ])
    setAdicionando('')
    setAviso(null)
  }

  const remover = (id: string) => {
    setItens((atual) => atual.filter((i) => i.composition_version_id !== id))
  }

  const mover = (indice: number, direcao: -1 | 1) => {
    const destino = indice + direcao
    if (destino < 0 || destino >= itens.length) return
    setItens((atual) => {
      const copia = [...atual]
      const [item] = copia.splice(indice, 1)
      copia.splice(destino, 0, item)
      return copia
    })
  }

  const justificar = (id: string, texto: string) => {
    setItens((atual) =>
      atual.map((i) => (i.composition_version_id === id ? { ...i, justification: texto } : i)),
    )
  }

  const definirQuantidade = (id: string, texto: string) => {
    setItens((atual) =>
      atual.map((i) => (i.composition_version_id === id ? { ...i, quantity: texto } : i)),
    )
  }

  // T2.21: consolidação por recurso + unidade, decimal exato, com origem de
  // cada parcela. Roda no cliente sobre o que está na tela; a soma é exata
  // porque usa inteiro escalado, não float.
  const consolidacao: ConsolidationResult = useMemo(
    () =>
      consolidar({
        items: itens.map((i) => ({
          order: itens.indexOf(i) + 1,
          code: i.code,
          version: i.version,
          quantity: i.quantity.trim() === '' ? null : i.quantity,
          quantity_unit: i.output_unit,
          // recursos vêm do snapshot gravado pelo servidor (T2.20)
          resources: (snapshotItens[i.composition_version_id] ?? []) as Array<{
            id: string
            unit: string
            coefficient: string
          }>,
        })),
      }),
    [itens, snapshotItens],
  )

  const problemas = useMemo(() => {
    const mapa = new Map<string, string>()
    if (itens.length === 0) return mapa
    for (const item of itens) {
      const texto = item.justification.trim()
      if (texto.length < MIN_JUSTIFICATIVA) {
        mapa.set(
          item.composition_version_id,
          `Justificativa com ${texto.length} de ${MIN_JUSTIFICATIVA} caracteres mínimos.`,
        )
      } else if (texto.length > MAX_JUSTIFICATIVA) {
        mapa.set(
          item.composition_version_id,
          `Justificativa com ${texto.length} caracteres; o limite é ${MAX_JUSTIFICATIVA}.`,
        )
      }
    }
    return mapa
  }, [itens])

  const podeSalvar = itens.length > 0 && problemas.size === 0 && !salvando

  const salvar = async () => {
    setMostrarErros(true)
    if (!podeSalvar || !familia) return
    setSalvando(true)
    setErroSalvar(null)
    setAviso(null)
    try {
      const payload: SolutionItemPayload[] = itens.map((i) => ({
        composition_version_id: i.composition_version_id,
        justification: i.justification.trim(),
        quantity: i.quantity.trim() === '' ? null : i.quantity.trim(),
        quantity_unit: i.output_unit,
      }))
      const resultado = await saveSolution({
        opportunity_id: opportunityId,
        family: familia,
        items: payload,
      })
      setAviso(
        `Rascunho da solução salvo: ${resultado.itemCount} ${
          resultado.itemCount === 1 ? 'item' : 'itens'
        }. Ele continua em rascunho — confirmar é a etapa seguinte.`,
      )
      await carregar()
    } catch (error: unknown) {
      const detalhe = (error as { response?: { data?: SolutionError } })?.response?.data
      if (detalhe && detalhe.reason) {
        setErroSalvar(detalhe)
      } else {
        setErroSalvar({ error: getErrorMessage(error), reason: 'unknown' })
      }
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) {
    return (
      <p className="text-[13px] text-mg-muted" role="status" aria-live="polite">
        Carregando a solução da oportunidade…
      </p>
    )
  }

  if (erroCarga) {
    return (
      <div
        className="rounded-[12px] border border-mg-crit-line bg-mg-crit-bg p-4 text-sm text-mg-crit"
        role="alert"
      >
        <p>Não foi possível consultar a solução.</p>
        <p className="mt-1">{erroCarga}</p>
        <button
          type="button"
          onClick={() => void carregar()}
          className="mt-3 min-h-[44px] rounded-lg border border-mg-crit px-4 font-semibold"
        >
          Tentar novamente
        </button>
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
            className="mt-3 rounded-[10px] border border-mg-line bg-mg-surface-2 p-3 text-[13px] text-mg-muted"
            role="status"
          >
            Esta solução está <strong>{solucao?.status}</strong> e não pode ser editada. Montar
            outra exige criar uma nova oportunidade ou reabrir o fluxo com a Engenharia.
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
              onChange={(event) => {
                setFamilia(event.target.value)
                setAdicionando('')
                setItens([])
                setAviso(null)
              }}
              disabled={somenteLeitura}
              className={`${inputBase} ${inputOk} max-w-sm`}
            >
              <option value="">Selecione a família…</option>
              {familiasDisponiveis.map((nome) => (
                <option key={nome} value={nome}>
                  {nome}
                </option>
              ))}
            </select>
          )}
          {familia !== '' && itens.length === 0 && (
            <p className="mt-1.5 text-[12px] text-mg-muted">
              Trocar a família zera os itens: a solução é de uma família só.
            </p>
          )}
        </div>

        {familia && !somenteLeitura && (
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <div className="min-w-[260px] flex-1">
              <label className={labelClass} htmlFor="solucao-adicionar">
                Adicionar composição utilizável
              </label>
              <select
                id="solucao-adicionar"
                value={adicionando}
                onChange={(event) => setAdicionando(event.target.value)}
                className={`${inputBase} ${inputOk}`}
              >
                <option value="">Selecione a composição…</option>
                {opcoes.map((o) => (
                  <option key={o.id} value={o.id} disabled={jaUsadas.has(o.id)}>
                    {o.code} v{o.version} — {o.outputUnit} · vigente até {o.validUntil}
                    {jaUsadas.has(o.id) ? ' (já na solução)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={adicionar}
              disabled={!podeAdicionar(adicionando)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-mg-brand bg-mg-surface px-4 text-sm font-semibold text-mg-brand-strong hover:bg-mg-brand-soft disabled:opacity-60"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Adicionar
            </button>
          </div>
        )}

        {familia && opcoes.length === 0 && (
          <p className="mt-2 text-[12px] text-mg-warn" role="status">
            Não há versão utilizável de {familia} hoje.
          </p>
        )}
      </div>

      {itens.length > 0 && (
        <div className={cardClass}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[14px] font-bold text-mg-ink">
              Itens da solução · {itens.length}
            </h4>
            <p className="text-[12px] text-mg-muted">A ordem é a da execução.</p>
          </div>

          <ol className="space-y-3">
            {itens.map((item, indice) => {
              const problema = mostrarErros ? problemas.get(item.composition_version_id) : null
              const idJustificativa = `just-${item.composition_version_id}`
              return (
                <li
                  key={item.composition_version_id}
                  className="rounded-[10px] border border-mg-line bg-mg-surface-2 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-mg-ink">
                      {indice + 1}. {item.code} · v{item.version}{' '}
                      <span className="font-normal text-mg-muted">({item.output_unit})</span>
                    </p>
                    {!somenteLeitura && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => mover(indice, -1)}
                          disabled={indice === 0}
                          aria-label={`Mover ${item.code} para cima`}
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-mg-line bg-mg-surface text-mg-brand-strong hover:bg-mg-brand-soft disabled:opacity-40"
                        >
                          <ArrowUp aria-hidden="true" className="mx-auto h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => mover(indice, 1)}
                          disabled={indice === itens.length - 1}
                          aria-label={`Mover ${item.code} para baixo`}
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-mg-line bg-mg-surface text-mg-brand-strong hover:bg-mg-brand-soft disabled:opacity-40"
                        >
                          <ArrowDown aria-hidden="true" className="mx-auto h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => remover(item.composition_version_id)}
                          aria-label={`Remover ${item.code} da solução`}
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-mg-crit-line bg-mg-surface text-mg-crit hover:bg-mg-crit-bg"
                        >
                          <Trash2 aria-hidden="true" className="mx-auto h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <div className="w-[180px]">
                      <label
                        className="block text-[12px] font-semibold text-mg-ink"
                        htmlFor={`qtd-${item.composition_version_id}`}
                      >
                        Quantidade *
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id={`qtd-${item.composition_version_id}`}
                          type="text"
                          inputMode="decimal"
                          value={item.quantity}
                          onChange={(event) =>
                            definirQuantidade(item.composition_version_id, event.target.value)
                          }
                          disabled={somenteLeitura}
                          placeholder="0"
                          className={`${inputBase} ${inputOk} mt-0`}
                        />
                        <span className="text-[12px] text-mg-muted">{item.output_unit}</span>
                      </div>
                    </div>
                    <p className="pb-2 text-[11px] text-mg-muted">
                      Quanto este serviço produz. Sem número, ele não entra no total.
                    </p>
                  </div>

                  <label
                    className="mt-2 block text-[12px] font-semibold text-mg-ink"
                    htmlFor={idJustificativa}
                  >
                    Justificativa de seleção *
                  </label>
                  <textarea
                    id={idJustificativa}
                    value={item.justification}
                    onChange={(event) => justificar(item.composition_version_id, event.target.value)}
                    disabled={somenteLeitura}
                    rows={2}
                    maxLength={MAX_JUSTIFICATIVA + 50}
                    placeholder="Por que esta composição entra na solução (de 10 a 1000 caracteres)."
                    aria-invalid={!!problema}
                    aria-describedby={`${idJustificativa}-ajuda`}
                    className={`${inputBase} ${problema ? inputBad : inputOk} min-h-[64px] py-2`}
                  />
                  <p
                    id={`${idJustificativa}-ajuda`}
                    className={`mt-1 text-[11px] ${problema ? 'font-medium text-mg-crit' : 'text-mg-muted'}`}
                    role={problema ? 'alert' : undefined}
                  >
                    {problema ??
                      `${item.justification.trim().length} de ${MAX_JUSTIFICATIVA} caracteres.`}
                  </p>
                </li>
              )
            })}
          </ol>

          {!somenteLeitura && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void salvar()}
                disabled={!podeSalvar && mostrarErros}
                className="min-h-[44px] rounded-lg bg-mg-brand px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {salvando ? 'Salvando…' : 'Salvar rascunho da solução'}
              </button>
              <p className="text-[12px] text-mg-muted">
                Grava como rascunho. Confirmar e congelar são as etapas seguintes.
              </p>
            </div>
          )}

          {erroSalvar && (
            <div
              className="mt-3 rounded-[10px] border border-mg-crit-line bg-mg-crit-bg p-3 text-[12px] text-mg-crit"
              role="alert"
              aria-live="assertive"
            >
              <p className="font-semibold">{erroSalvar.error}</p>
              {erroSalvar.position && (
                <p className="mt-1">Item {erroSalvar.position} da solução.</p>
              )}
              {erroSalvar.reason === 'composition_out_of_window' && (
                <p className="mt-1">
                  A versão venceu ou ainda não começou. Atualize a lista e escolha outra.
                </p>
              )}
              {erroSalvar.reason === 'composition_not_usable' && (
                <p className="mt-1">
                  A versão deixou de ser utilizável entre a leitura e a gravação. Atualize a
                  lista.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {itens.length > 0 && (
        <div className={cardClass}>
          <h4 className="text-[14px] font-bold text-mg-ink">Quantitativos por recurso</h4>
          <p className="mt-1 text-[12px] text-mg-muted">
            Soma exata das parcelas de cada recurso. Sem custo e sem preço — esta etapa só
            consolida material e mão de obra.
          </p>

          {consolidacao.pendencias.length > 0 && (
            <div
              className="mt-3 rounded-[10px] border border-mg-warn bg-mg-warn-bg p-3 text-[12px] text-mg-warn"
              role="alert"
            >
              <p className="font-semibold">
                {consolidacao.pendencias.length}{' '}
                {consolidacao.pendencias.length === 1
                  ? 'pendência impede o total'
                  : 'pendências impedem o total'}
                :
              </p>
              <ul className="mt-1 list-disc pl-4">
                {consolidacao.pendencias.slice(0, 6).map((p, indice) => (
                  <li key={`${p.tipo}-${p.item}-${indice}`}>{p.mensagem}</li>
                ))}
              </ul>
            </div>
          )}

          {consolidacao.resources.length === 0 && consolidacao.pendencias.length === 0 && (
            <p className="mt-3 text-[12px] text-mg-muted" role="status">
              Nenhum recurso a consolidar: as composições escolhidas não declaram recursos.
            </p>
          )}

          {consolidacao.resources.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-mg-line text-mg-muted">
                    <th className="py-2 pr-3 font-semibold">Recurso</th>
                    <th className="py-2 pr-3 text-right font-semibold">Total</th>
                    <th className="py-2 pr-3 font-semibold">Unidade</th>
                    <th className="py-2 font-semibold">Origem</th>
                  </tr>
                </thead>
                <tbody>
                  {consolidacao.resources.map((recurso) => (
                    <tr key={recurso.resource_id} className="border-b border-mg-line/60">
                      <td className="py-2 pr-3 font-medium text-mg-ink">{recurso.resource_id}</td>
                      <td className="py-2 pr-3 text-right font-bold text-mg-ink">
                        {recurso.total}
                      </td>
                      <td className="py-2 pr-3 text-mg-muted">{recurso.unit}</td>
                      <td className="py-2 text-mg-muted">
                        {recurso.parcelas
                          .map(
                            (p) =>
                              `item ${p.item} (${p.composition}): ${p.quantity} × ${p.coefficient} = ${p.value}`,
                          )
                          .join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {consolidacao.divergent.length > 0 && (
            <div
              className="mt-3 rounded-[10px] border border-mg-crit-line bg-mg-crit-bg p-3 text-[12px] text-mg-crit"
              role="alert"
            >
              <p className="font-semibold">Unidades diferentes — não somadas de propósito:</p>
              <ul className="mt-1 list-disc pl-4">
                {consolidacao.divergent.map((d) => (
                  <li key={d.resource_id}>
                    {d.resource_id}:{' '}
                    {d.porUnidade.map((u) => `${u.total} ${u.unit}`).join(' + ')} (itens{' '}
                    {d.porUnidade.flatMap((u) => u.items).join(', ')})
                  </li>
                ))}
              </ul>
              <p className="mt-1">{consolidacao.divergent[0].aviso}</p>
            </div>
          )}

          {consolidacao.hours.length > 0 && (
            <div className="mt-4">
              <p className="text-[12px] font-semibold text-mg-ink">Horas por cargo</p>
              <ul className="mt-1 text-[12px] text-mg-muted">
                {consolidacao.hours.map((h) => (
                  <li key={h.role}>
                    {h.role}: <strong className="text-mg-ink">{h.totalHours} h</strong>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-mg-muted">
                Equipe:{' '}
                {consolidacao.team.people === null ? (
                  <span className="text-mg-warn">informe prazo e jornada para calcular</span>
                ) : (
                  <strong className="text-mg-ink">
                    {consolidacao.team.people}{' '}
                    {consolidacao.team.people === 1 ? 'pessoa' : 'pessoas'}
                  </strong>
                )}
              </p>
              <p className="mt-1 text-[11px] text-mg-muted">{consolidacao.team.formula}</p>
              <div className="mt-2 flex flex-wrap items-end gap-3">
                <div className="w-[140px]">
                  <label className="block text-[11px] font-semibold text-mg-ink" htmlFor="prazo-dias">
                    Prazo (dias)
                  </label>
                  <input
                    id="prazo-dias"
                    type="number"
                    min={0}
                    value={prazoDias}
                    onChange={(event) => setPrazoDias(event.target.value)}
                    className={`${inputBase} ${inputOk} mt-0`}
                  />
                </div>
                <div className="w-[160px]">
                  <label className="block text-[11px] font-semibold text-mg-ink" htmlFor="jornada-h">
                    Jornada (h/dia)
                  </label>
                  <input
                    id="jornada-h"
                    type="number"
                    min={0}
                    value={jornadaHoras}
                    onChange={(event) => setJornadaHoras(event.target.value)}
                    className={`${inputBase} ${inputOk} mt-0`}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {aviso && (
        <div
          className="rounded-[12px] border-l-4 border-mg-brand bg-mg-brand-soft p-3.5 text-[13px] font-medium text-mg-brand"
          role="status"
          aria-live="polite"
        >
          {aviso}
        </div>
      )}

      {itens.length === 0 && familia && (
        <div className="rounded-[12px] border border-mg-line bg-mg-surface-2 p-4" role="status">
          <p className="text-[13px] font-semibold text-mg-ink">Nenhum item na solução ainda.</p>
          <p className="mt-1 text-[12px] text-mg-muted">
            Adicione ao menos uma composição acima. A solução precisa de duas ou mais para ser
            uma solução multi-item; o cálculo e os quantitativos vêm nas etapas seguintes.
          </p>
        </div>
      )}

      {itens.length > 0 && problemas.size > 0 && mostrarErros && (
        <div
          className="flex items-start gap-2 rounded-[12px] border border-mg-warn bg-mg-warn-bg p-3.5 text-[13px] text-mg-warn"
          role="alert"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {problemas.size} {problemas.size === 1 ? 'item precisa' : 'itens precisam'} de
            justificativa válida antes de salvar.
          </p>
        </div>
      )}
    </div>
  )
}
