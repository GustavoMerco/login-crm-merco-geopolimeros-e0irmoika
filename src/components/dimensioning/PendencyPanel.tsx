import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  formatOpenedAt,
  getPendencies,
  pendencyLabel,
  type Pendency,
  type PendencyPanel,
} from '@/services/dimensioningPendencies'

// T2.22 — painel de pendências da solução (SPEC-2-008, CA-2-15; UX-F2-008).
//
// A lista vem do servidor: ele deriva do estado real e diz o que bloqueia.
// Esta tela não inventa nem filtra pendência — mostrar "sem pendência" quando
// existe uma é o pior defeito possível aqui, porque libera a confirmação de
// um trabalho incompleto.
type Props = {
  opportunityId: string
  /** Chamado quando a contagem muda: a aba pode avisar o card. */
  onStatus?: (painel: PendencyPanel) => void
}

export function PendencyPanelView({ opportunityId, onStatus }: Props) {
  const [painel, setPainel] = useState<PendencyPanel | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const resposta = await getPendencies(opportunityId)
      setPainel(resposta)
      setErro(null)
      onStatus?.(resposta)
    } catch (e: unknown) {
      const mensagem =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: unknown }).message)
          : 'Não foi possível carregar as pendências.'
      setErro(mensagem)
      setPainel(null)
    } finally {
      setCarregando(false)
    }
  }, [opportunityId, onStatus])

  useEffect(() => {
    void carregar()
  }, [carregar])

  if (carregando) {
    return (
      <div className="rounded-xl border border-mg-line bg-white p-4">
        <p className="text-[13px] text-mg-muted">Conferindo pendências…</p>
      </div>
    )
  }

  if (erro) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4">
        <p className="text-[13px] font-semibold text-red-800">Não foi possível conferir as pendências</p>
        <p className="mt-1 text-[13px] text-red-700">{erro}</p>
        <button
          type="button"
          onClick={() => void carregar()}
          className="mt-3 text-[13px] font-semibold text-red-800 underline"
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  if (!painel) return null

  // Solução ainda não montada: não é erro, é o começo.
  if (!painel.runId) {
    return (
      <div className="rounded-xl border border-mg-line bg-white p-4">
        <p className="text-[13px] font-semibold text-mg-ink">Pendências para confirmar</p>
        <p className="mt-1 text-[13px] text-mg-muted">
          Monte a solução com ao menos uma composição para ver o que falta antes de confirmar.
        </p>
      </div>
    )
  }

  const bloqueiam = painel.pendencies.filter((p) => p.blocks)
  const avisam = painel.pendencies.filter((p) => !p.blocks)

  return (
    <div className="rounded-xl border border-mg-line bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] font-semibold text-mg-ink">Pendências para confirmar</p>
        <button
          type="button"
          onClick={() => void carregar()}
          className="min-h-[44px] px-2 py-2 text-[12px] font-semibold text-mg-brand underline"
        >
          Atualizar
        </button>
      </div>

      {painel.total === 0 ? (
        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
          Nenhuma pendência. A solução pode seguir para confirmação técnica.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[13px] text-mg-muted">
            {bloqueiam.length > 0
              ? `${bloqueiam.length} pendência(s) impedem confirmar ou congelar.`
              : 'Nada impede confirmar; há avisos abaixo.'}
            {avisam.length > 0 ? ` ${avisam.length} aviso(s).` : ''}
          </p>

          {bloqueiam.length > 0 && (
            <ul className="mt-3 divide-y divide-mg-line">
              {bloqueiam.map((p, i) => (
                <Linha key={`b-${p.kind}-${p.field}-${i}`} pendencia={p} />
              ))}
            </ul>
          )}

          {avisam.length > 0 && (
            <div className="mt-3">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-mg-muted">
                Avisos (não impedem)
              </p>
              <ul className="mt-1 divide-y divide-mg-line">
                {avisam.map((p, i) => (
                  <Linha key={`a-${p.kind}-${p.field}-${i}`} pendencia={p} aviso />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Linha({ pendencia, aviso = false }: { pendencia: Pendency; aviso?: boolean }) {
  const temRota = pendencia.originRoute && pendencia.originRoute.startsWith('/')
  return (
    <li className="flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-mg-ink">
          {pendencyLabel(pendencia.kind)}
          {pendencia.field && pendencia.field !== 'items' && pendencia.field !== 'gate' ? (
            <span className="ml-1 font-normal text-mg-muted">· {pendencia.field}</span>
          ) : null}
          {aviso ? (
            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
              aviso
            </span>
          ) : null}
        </p>
        <p className="mt-0.5 text-[13px] text-mg-muted">{pendencia.message}</p>
        <p className="mt-0.5 text-[12px] text-mg-muted">
          Responsável: <span className="font-medium text-mg-ink">{pendencia.owner}</span>
          {' · '}
          Aberta em {formatOpenedAt(pendencia.openedAt)}
        </p>
      </div>
      {temRota && (
        <Link
          to={pendencia.originRoute}
          className="shrink-0 text-[13px] font-semibold text-mg-brand underline"
        >
          Abrir origem
        </Link>
      )}
    </li>
  )
}
