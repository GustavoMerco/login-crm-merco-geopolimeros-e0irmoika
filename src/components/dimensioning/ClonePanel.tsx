import { useState } from 'react'
import { CopyPlus, AlertTriangle, CheckCircle2 } from 'lucide-react'
import {
  clonarSolucao,
  chaveDoClone,
  type CloneResultado,
  type ReconfirmacaoItem,
} from '@/services/dimensioningClone'
import { getErrorMessage } from '@/lib/pocketbase/errors'

// T2.10 — criar nova versão a partir de uma solução existente (SPEC-2-004).
//
// Esta é a resposta para "preciso mexer num congelado". O congelado não se
// reabre — ele é a prova do que foi aprovado. O caminho é gerar uma versão nova
// ao lado, e é isso que este painel faz.
//
// O QUE A TELA PRECISA DEIXAR CLARO, e é o ponto inteiro da task:
//   a versão nova NÃO nasce aprovada.
//
// Se ela nascesse aprovada, alguém congelaria de novo reaproveitando a assinatura
// de ontem para um conteúdo que ninguém conferiu hoje. Por isso o painel diz, em
// texto, que a aprovação anterior não acompanha — e lista o que precisa ser
// reconfirmado antes de qualquer coisa.
type Props = {
  opportunityId: string
  /** O run congelado de onde a próxima versão vai nascer. */
  fromRunId: string
  /** Quantos itens entram na versão nova. */
  itens: number
  aoClonar: (resultado: CloneResultado) => void
}

const ROTULO_KIND: Record<string, string> = {
  custo: 'Custos e preço',
  documento: 'Documentos',
  prazo: 'Prazos',
  premissa: 'Premissas',
}

export default function ClonePanel({ opportunityId, fromRunId, itens, aoClonar }: Props) {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [resultado, setResultado] = useState<CloneResultado | null>(null)

  const clonar = async () => {
    setEnviando(true)
    setErro(null)
    try {
      const r = await clonarSolucao({
        opportunityId,
        // Chave derivada do caso, não aleatória: clicar duas vezes devolve a
        // MESMA versão nova em vez de criar uma segunda.
        cloneKey: chaveDoClone(opportunityId, fromRunId),
      })
      setResultado(r)
      aoClonar(r)
    } catch (e: unknown) {
      setErro(getErrorMessage(e))
    } finally {
      setEnviando(false)
    }
  }

  if (resultado) {
    const pendentes = resultado.reconfirmations ?? []
    return (
      <div
        className="mt-4 rounded-[12px] border border-mg-brand bg-mg-brand/5 p-4 text-[13px]"
        role="status"
      >
        <p className="font-semibold text-mg-ink">
          {resultado.idempotent
            ? 'Esta já era a versão nova deste caso.'
            : 'Versão nova criada em rascunho.'}
        </p>
        <p className="mt-1 text-mg-muted">
          Ela ainda <strong>não está confirmada</strong>: a aprovação anterior não acompanha a
          versão nova. Recalcule, confira as reconfirmações e confirme tecnicamente antes de
          congelar.
        </p>
        {pendentes.length > 0 && (
          <div className="mt-3">
            <p className="text-[12px] font-semibold text-mg-ink">
              Reconfirmações pendentes ({pendentes.filter((p) => p.status === 'pendente').length})
            </p>
            <ListaReconfirmacoes itens={pendentes} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="mt-4 rounded-[12px] border border-mg-line bg-mg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[14px] font-bold text-mg-ink">Precisa mexer nesta versão?</h4>
        <span className="text-[12px] text-mg-muted">versão congelada</span>
      </div>

      <p className="mt-1 text-[12px] text-mg-muted">
        Uma versão congelada não é reaberta: ela fica como o registro do que foi aprovado. Para
        mudar algo, crie uma versão nova a partir dela — o original continua intacto.
      </p>

      <dl className="mt-3 grid gap-2 rounded-[10px] border border-mg-line bg-mg-bg p-3 text-[12px]">
        <div className="flex justify-between gap-3">
          <dt className="text-mg-muted">Itens que serão copiados</dt>
          <dd className="font-semibold text-mg-ink">{itens}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-mg-muted">Aprovação anterior</dt>
          <dd className="font-semibold text-mg-crit">não acompanha</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-mg-muted">Vai precisar reconfirmar</dt>
          <dd className="font-semibold text-mg-ink">custos, documentos, prazos, premissas</dd>
        </div>
      </dl>

      {erro && (
        <div
          className="mt-3 rounded-[10px] border border-mg-crit bg-mg-crit-bg p-3 text-[12px] text-mg-crit"
          role="alert"
        >
          {erro}
        </div>
      )}

      <button
        type="button"
        onClick={clonar}
        disabled={enviando}
        className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-mg-brand px-4 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        <CopyPlus className="h-4 w-4" aria-hidden="true" />
        {enviando ? 'Criando versão nova…' : 'Criar nova versão a partir desta'}
      </button>
    </div>
  )
}

/** Lista das reconfirmações, com o que já está desatualizado em destaque. */
export function ListaReconfirmacoes({ itens }: { itens: ReconfirmacaoItem[] }) {
  if (itens.length === 0) return null
  return (
    <ul className="mt-2 grid gap-2">
      {itens.map((p, i) => (
        <li
          key={i}
          className={
            'rounded-[10px] border p-2.5 text-[12px] ' +
            (p.stale
              ? 'border-mg-crit bg-mg-crit-bg text-mg-crit'
              : 'border-mg-line bg-mg-surface text-mg-ink')
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            {p.stale ? (
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
            )}
            <span className="font-semibold">{ROTULO_KIND[p.kind] ?? p.kind}</span>
            {p.label && p.label !== ROTULO_KIND[p.kind] && (
              <span className="text-mg-muted">— {p.label}</span>
            )}
            <span className="ml-auto rounded-full border border-current px-2 py-0.5 text-[11px]">
              {p.status === 'pendente' ? 'pendente' : p.status}
            </span>
          </div>
          <p className="mt-1 leading-snug">{p.message}</p>
          {p.owner && <p className="mt-0.5 text-[11px] opacity-75">responsável: {p.owner}</p>}
        </li>
      ))}
    </ul>
  )
}
