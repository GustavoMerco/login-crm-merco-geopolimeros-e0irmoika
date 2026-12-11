import { useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck } from 'lucide-react'
import type { ReconfirmacaoItem } from '@/services/dimensioningClone'
import { reconfirmarItem } from '@/services/dimensioningReconfirm'
import { getErrorMessage } from '@/lib/pocketbase/errors'

// T2.10 — o que reconfirmar numa versão nova (SPEC-2-004; CA-2-08).
//
// A versão nova nasceu de outra e NÃO herdou a aprovação. Esta lista é o que
// falta fazer antes de ela valer: custos, documentos, prazos, premissas.
//
// TRÊS ESTADOS, e cada um age diferente na tela:
//
//   pendente + stale     -> a origem está errada (composição vencida, não
//                           homologada). NÃO se reconfirma: corrige-se. Mostra
//                           o caminho para a correção, não um botão que diria
//                           "está ok" sobre algo que está errado.
//   pendente + custo     -> fora da Fase 2. Fica visível para não parecer
//                           aprovado, mas não tem ação: não há o que conferir
//                           de preço nesta fase.
//   pendente (demais)    -> botão de reconfirmar, que EXIGE fonte. Sem fonte o
//                           botão não habilita.
type Props = {
  opportunityId: string
  itens: ReconfirmacaoItem[]
  aoReconfirmar?: (r: { reconfirmations: ReconfirmacaoItem[]; pendingBlocking: number }) => void
}

const ROTULO: Record<string, string> = {
  custo: 'Custos e preço',
  documento: 'Documentos e composições',
  prazo: 'Prazos',
  premissa: 'Premissas técnicas',
}

const MIN_FONTE = 10
const MAX_FONTE = 500

export default function ReconfirmPanel({ opportunityId, itens, aoReconfirmar }: Props) {
  const [aberto, setAberto] = useState<string | null>(null)
  const [fonte, setFonte] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [itensLocais, setItensLocais] = useState<ReconfirmacaoItem[]>(itens)

  // Se o pai recarregou, a lista dele manda.
  if (itens !== itensLocais && itens.length !== itensLocais.length) {
    setItensLocais(itens)
  }

  const pendentes = itensLocais.filter((i) => i.status !== 'conferido')
  const bloqueantes = pendentes.filter((i) => i.kind !== 'custo' && !i.stale)
  const travados = pendentes.filter((i) => i.stale)
  const foraDaFase = pendentes.filter((i) => i.kind === 'custo')

  if (itensLocais.length === 0) return null

  const reconfirmar = async (campo: string) => {
    setEnviando(true)
    setErro(null)
    try {
      const r = await reconfirmarItem({ opportunityId, field: campo, source: fonte.trim() })
      setItensLocais(r.reconfirmations)
      setAberto(null)
      setFonte('')
      aoReconfirmar?.(r)
    } catch (e: unknown) {
      setErro(getErrorMessage(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="rounded-[12px] border border-mg-line bg-mg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[14px] font-bold text-mg-ink">O que reconfirmar nesta versão</h4>
        <span className="text-[12px] text-mg-muted">
          {bloqueantes.length === 0
            ? 'nada bloqueando'
            : bloqueantes.length + (bloqueantes.length === 1 ? ' pendente' : ' pendentes')}
        </span>
      </div>

      <p className="mt-1 text-[12px] text-mg-muted">
        Esta versão nasceu de outra e não herdou a aprovação. O que valia no original não vale
        automaticamente aqui.
      </p>

      {travados.length > 0 && (
        <div className="mt-3 rounded-[10px] border border-mg-crit bg-mg-crit-bg p-3 text-[12px] text-mg-crit">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Precisa corrigir antes de reconfirmar
          </p>
          <p className="mt-1">
            Estes itens apontam algo desatualizado no catálogo. Marcar como conferido transformaria
            "está errado" em "está ok".
          </p>
        </div>
      )}

      <ul className="mt-3 grid gap-2">
        {itensLocais.map((p, i) => {
          const conferido = p.status === 'conferido'
          const ehCusto = p.kind === 'custo'
          const podeAcao = !conferido && !p.stale && !ehCusto
          return (
            <li
              key={i}
              className={
                'rounded-[10px] border p-3 text-[12px] ' +
                (conferido
                  ? 'border-mg-ok bg-mg-ok-bg text-mg-ink'
                  : p.stale
                    ? 'border-mg-crit bg-mg-crit-bg text-mg-crit'
                    : ehCusto
                      ? 'border-mg-line bg-mg-bg text-mg-muted'
                      : 'border-mg-line bg-mg-surface text-mg-ink')
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                {conferido ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-mg-ok" aria-hidden="true" />
                ) : p.stale ? (
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ClipboardCheck className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
                )}
                <span className="font-semibold">{ROTULO[p.kind] ?? p.kind}</span>
                {p.label && p.label !== ROTULO[p.kind] && (
                  <span className="opacity-75">— {p.label}</span>
                )}
                <span className="ml-auto rounded-full border border-current px-2 py-0.5 text-[11px]">
                  {conferido
                    ? 'conferido'
                    : ehCusto
                      ? 'fora da Fase 2'
                      : p.stale
                        ? 'corrigir'
                        : 'pendente'}
                </span>
              </div>

              <p className="mt-1 leading-snug">{p.message}</p>
              {p.owner && !conferido && (
                <p className="mt-0.5 text-[11px] opacity-75">responsável: {p.owner}</p>
              )}

              {conferido && (
                <p className="mt-1 text-[11px] text-mg-muted">
                  {p.source ? 'fonte: ' + p.source : 'conferido'}
                  {p.confirmedAt ? ' · ' + new Date(p.confirmedAt).toLocaleString('pt-BR') : ''}
                </p>
              )}

              {podeAcao && aberto !== p.field && (
                <button
                  type="button"
                  onClick={() => {
                    setAberto(p.field)
                    setFonte('')
                    setErro(null)
                  }}
                  className="mt-2 min-h-[36px] rounded-[8px] border border-mg-brand px-3 text-[12px] font-semibold text-mg-brand"
                >
                  Reconfirmar este item
                </button>
              )}

              {podeAcao && aberto === p.field && (
                <div className="mt-2 rounded-[8px] border border-mg-line bg-mg-surface p-2.5">
                  <label
                    className="block text-[12px] font-semibold text-mg-ink"
                    htmlFor={'fonte-' + i}
                  >
                    Fonte da reconfirmação *
                  </label>
                  <p className="mt-0.5 text-[11px] text-mg-muted">
                    O documento, a norma ou a data que comprova. Daqui a seis meses é isto que
                    permite auditar o que foi conferido.
                  </p>
                  <textarea
                    id={'fonte-' + i}
                    value={fonte}
                    onChange={(ev) => setFonte(ev.target.value)}
                    placeholder="Ex.: contrato revisado em 08/12/2026, cláusula 4.2"
                    className="mt-1.5 min-h-[64px] w-full rounded-[8px] border border-mg-line bg-mg-surface px-2.5 py-2 text-[12px] outline-none focus:border-mg-brand focus:ring-4 focus:ring-mg-brand/15"
                  />
                  <p className="mt-0.5 text-[11px] text-mg-muted">
                    {fonte.trim().length}/{MAX_FONTE} — mínimo de {MIN_FONTE}
                  </p>
                  {erro && (
                    <p className="mt-1 text-[11px] text-mg-crit" role="alert">
                      {erro}
                    </p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void reconfirmar(p.field)}
                      disabled={
                        enviando ||
                        fonte.trim().length < MIN_FONTE ||
                        fonte.trim().length > MAX_FONTE
                      }
                      className="min-h-[36px] rounded-[8px] bg-mg-brand px-3 text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {enviando ? 'Registrando…' : 'Registrar reconfirmação'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAberto(null)
                        setErro(null)
                      }}
                      className="min-h-[36px] rounded-[8px] border border-mg-line px-3 text-[12px]"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {foraDaFase.length > 0 && (
        <p className="mt-3 rounded-[10px] border border-mg-line bg-mg-bg p-2.5 text-[11px] text-mg-muted">
          {foraDaFase.length === 1 ? 'O item de' : 'Os itens de'} custo e preço fica
          {foraDaFase.length === 1 ? '' : 'm'} fora desta fase: não há o que conferir de preço
          ainda. Continua visível para não parecer aprovado.
        </p>
      )}
    </div>
  )
}
