import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Lock } from 'lucide-react'
import { confirmarSolucao, type ConfirmacaoPendencia } from '@/services/dimensioningConfirm'
import { getErrorMessage } from '@/lib/pocketbase/errors'

// T2.7 — confirmar tecnicamente a versão calculada (SPEC-2-003; CA-2-05).
//
// Confirmar é o ato do Engenheiro que ASSUME o cálculo. Por isso a tela mostra
// a memória antes do botão e exige justificativa: ninguém confirma o que não viu.
//
// A versão (`expectedVersion`) vem da resposta do cálculo, não de um estado que
// a tela mantém. Se a solução mudar entre abrir e clicar, o servidor recusa com
// `stale_solution` — e a tela diz para revisar em vez de fingir que confirmou.
type Props = {
  opportunityId: string
  /** Versão devolvida pelo cálculo. Sem ela não há o que confirmar. */
  versao: number
  /** Quantidade de itens calculados, para o resumo. */
  itens: number
  /** Chamado quando a confirmação foi aceita, para a tela pai atualizar o estado. */
  aoConfirmar: () => void
}

type ErroConfirmacao = {
  mensagem: string
  reason?: string
  pendencias?: ConfirmacaoPendencia[]
}

const MIN = 20
const MAX = 2000

export default function ConfirmPanel({ opportunityId, versao, itens, aoConfirmar }: Props) {
  const [justificativa, setJustificativa] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<ErroConfirmacao | null>(null)
  const [confirmado, setConfirmado] = useState(false)

  const tamanho = justificativa.trim().length
  const valida = tamanho >= MIN && tamanho <= MAX

  const confirmar = async () => {
    setEnviando(true)
    setErro(null)
    try {
      await confirmarSolucao({
        opportunityId,
        justification: justificativa,
        expectedVersion: versao,
      })
      setConfirmado(true)
      aoConfirmar()
    } catch (e: unknown) {
      const data = (e as { data?: Record<string, unknown> })?.data ?? {}
      setErro({
        mensagem: getErrorMessage(e),
        reason: typeof data.reason === 'string' ? data.reason : undefined,
        pendencias: Array.isArray(data.pendencies)
          ? (data.pendencies as ConfirmacaoPendencia[])
          : undefined,
      })
    } finally {
      setEnviando(false)
    }
  }

  if (confirmado) {
    return (
      <div
        className="mt-4 rounded-[12px] border border-mg-ok bg-mg-ok-bg p-4 text-[13px] text-mg-ok"
        role="status"
      >
        <div className="flex items-start gap-2">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Solução confirmada tecnicamente.</p>
            <p className="mt-1">
              Você assumiu o cálculo de {itens} {itens === 1 ? 'item' : 'itens'}. A justificativa
              e a memória ficaram registradas em auditoria.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-4 rounded-[12px] border border-mg-line bg-mg-surface-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[14px] font-bold text-mg-ink">Confirmar tecnicamente</h4>
        <span className="text-[12px] text-mg-muted">versão {versao}</span>
      </div>
      <p className="mt-1 text-[12px] text-mg-muted">
        Confira a memória acima antes de confirmar. Ao confirmar você assume este cálculo: a
        justificativa, a memória e quem confirmou ficam em auditoria.
      </p>

      <label className="mt-3 block text-[12px] font-semibold text-mg-ink">
        Justificativa da confirmação *
        <textarea
          value={justificativa}
          onChange={(e) => setJustificativa(e.target.value)}
          rows={3}
          placeholder="O que você conferiu e por que assume o resultado."
          className={
            'mt-1.5 w-full rounded-[10px] border bg-mg-surface px-3 py-2 text-[14px] outline-none focus:ring-4 ' +
            (tamanho > 0 && !valida
              ? 'border-mg-crit focus:border-mg-crit focus:ring-mg-crit/15'
              : 'border-mg-line focus:border-mg-brand focus:ring-mg-brand/15')
          }
        />
      </label>
      <p className={'mt-1 text-[11px] ' + (tamanho > 0 && !valida ? 'text-mg-crit' : 'text-mg-muted')}>
        {tamanho} de {MIN}–{MAX} caracteres.
        {tamanho > 0 && tamanho < MIN ? ' Escreva um pouco mais.' : ''}
      </p>

      {erro && (
        <div
          className="mt-3 rounded-[10px] border border-mg-crit bg-mg-crit-bg p-3 text-[12px] text-mg-crit"
          role="alert"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">{erro.mensagem}</p>
              {erro.reason === 'stale_solution' && (
                <p className="mt-1">
                  Recalcule e confira a memória de novo antes de confirmar. Confirmar o que você
                  não viu seria pior do que recusar.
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

      <button
        type="button"
        onClick={() => void confirmar()}
        disabled={!valida || enviando}
        className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-mg-brand px-4 text-[14px] font-semibold text-white disabled:opacity-50"
      >
        <Lock aria-hidden="true" className="h-4 w-4" />
        {enviando ? 'Confirmando…' : 'Confirmar tecnicamente'}
      </button>
      <p className="mt-2 text-[11px] text-mg-muted">
        Se a solução mudar depois que você abriu a tela, o servidor recusa e pede revisão.
      </p>
    </div>
  )
}
