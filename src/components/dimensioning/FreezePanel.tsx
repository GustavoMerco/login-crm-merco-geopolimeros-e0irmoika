import { useState } from 'react'
import { Lock } from 'lucide-react'
import { congelarSolucao, type CongelamentoResultado } from '@/services/dimensioningFreeze'
import { getErrorMessage } from '@/lib/pocketbase/errors'

// T2.9 — congelar a versão confirmada (SPEC-2-004; CA-2-07).
//
// Esta é a última ação que existe sobre uma solução, e por isso a tela tem de
// dizer a CONSEQUÊNCIA antes, não depois. Quem clica aqui encerra a edição:
// não se calcula mais, não se ajusta mais, não se confirma de novo. Mudar passa
// a exigir uma versão nova.
//
// Três informações são obrigatórias antes do botão, e nenhuma é decoração:
//   - QUAL versão vai congelar  (a pessoa tem de reconhecer o que aprovou)
//   - O QUE fica gravado        (itens, memória, ajustes, quem confirmou)
//   - O QUE deixa de ser possível
//
// O botão fica desabilitado sem motivo de 20 caracteres: congelar sem dizer por
// quê produz um documento que ninguém explica depois.
type Props = {
  opportunityId: string
  versao: number
  itens: number
  ajustes?: number
  confirmadoPor?: string
  aoCongelar: (resultado: CongelamentoResultado) => void
}

const MIN = 20
const MAX = 2000

export default function FreezePanel({
  opportunityId,
  versao,
  itens,
  ajustes,
  confirmadoPor,
  aoCongelar,
}: Props) {
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendencias, setPendencias] = useState<Array<{ message: string }>>([])

  const limpo = motivo.trim()
  const podeCongelar = limpo.length >= MIN && limpo.length <= MAX && !enviando

  const congelar = async () => {
    setEnviando(true)
    setErro(null)
    setPendencias([])
    try {
      const r = await congelarSolucao({
        opportunityId,
        justificativa: limpo,
        expectedVersion: versao,
      })
      aoCongelar(r)
    } catch (e: unknown) {
      const data = (e as { data?: Record<string, unknown> })?.data ?? {}
      setErro(getErrorMessage(e))
      setPendencias(
        Array.isArray(data.pendencies) ? (data.pendencies as Array<{ message: string }>) : [],
      )
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="mt-4 rounded-[12px] border border-mg-line bg-mg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[14px] font-bold text-mg-ink">Congelar esta versão</h4>
        <span className="text-[12px] text-mg-muted">versão {versao}</span>
      </div>

      <p className="mt-1 text-[12px] text-mg-muted">
        Congelar encerra a edição desta solução. Ela passa a valer como o que foi aprovado, e o que
        for decidido depois exige uma versão nova.
      </p>

      <dl className="mt-3 grid gap-2 rounded-[10px] border border-mg-line bg-mg-bg p-3 text-[12px]">
        <div className="flex justify-between gap-3">
          <dt className="text-mg-muted">Versão que vai congelar</dt>
          <dd className="font-semibold text-mg-ink">{versao}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-mg-muted">Itens no documento</dt>
          <dd className="font-semibold text-mg-ink">{itens}</dd>
        </div>
        {typeof ajustes === 'number' && (
          <div className="flex justify-between gap-3">
            <dt className="text-mg-muted">Ajustes preservados</dt>
            <dd className="font-semibold text-mg-ink">{ajustes}</dd>
          </div>
        )}
        {confirmadoPor && (
          <div className="flex justify-between gap-3">
            <dt className="text-mg-muted">Confirmado por</dt>
            <dd className="font-semibold text-mg-ink">{confirmadoPor}</dd>
          </div>
        )}
      </dl>

      <p className="mt-3 rounded-[10px] border border-mg-warn bg-mg-warn-bg p-3 text-[12px] text-mg-warn">
        Depois de congelar, esta solução fica <strong>somente leitura</strong>: não se calcula, não
        se ajusta e não se confirma de novo. Mudar exige nova versão.
      </p>

      <label className="mt-3 block text-[13px] font-semibold text-mg-ink" htmlFor="motivo-congelar">
        Por que congelar agora
      </label>
      <textarea
        id="motivo-congelar"
        value={motivo}
        onChange={(ev) => setMotivo(ev.target.value)}
        placeholder="O que ficou decidido, e por que esta versão é a aprovada."
        className="mt-1.5 min-h-[88px] w-full rounded-[10px] border border-mg-line bg-mg-surface px-3 py-2 text-[14px] outline-none focus:border-mg-brand focus:ring-4 focus:ring-mg-brand/15"
      />
      <p className="mt-1 text-[11px] text-mg-muted">
        {limpo.length}/{MAX} — mínimo de {MIN} caracteres
      </p>

      {erro && (
        <div
          className="mt-3 rounded-[10px] border border-mg-crit bg-mg-crit-bg p-3 text-[12px] text-mg-crit"
          role="alert"
        >
          <p className="font-semibold">{erro}</p>
          {pendencias.length > 0 && (
            <ul className="mt-2 list-disc pl-4">
              {pendencias.map((p, i) => (
                <li key={i}>{p.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={congelar}
        disabled={!podeCongelar}
        className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-mg-brand px-4 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Lock className="h-4 w-4" aria-hidden="true" />
        {enviando ? 'Congelando…' : 'Congelar versão'}
      </button>
    </div>
  )
}
