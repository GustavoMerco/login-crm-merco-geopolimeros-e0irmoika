import { useCallback, useEffect, useState } from 'react'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import {
  getReferenceCase,
  getReferenceCases,
  runReferenceCase,
  type ReferenceCaseListItem,
  type ReferenceCaseRecord,
  type ReferenceCaseRun,
} from '@/services/referenceCases'
import { Button, Notice, Panel } from '@/components/crm/ui'

// T2.19 (UX-F2-007) — conferência do modelo contra a planilha antes de homologar.
//
// Mostra esperado × obtido × diferença por item, na VERSÃO EXATA do modelo. O
// cálculo e a comparação são do servidor: esta tela não recalcula nada, só
// apresenta o veredito e o motivo de cada divergência (CA-2-13).

const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-mg-muted'
const numero = 'font-mono tabular-nums'
const campo =
  'mt-1 min-h-[40px] w-full rounded-lg border border-mg-line bg-mg-surface px-2 text-[13px] outline-none focus:border-mg-brand focus:ring-2 focus:ring-mg-brand/15'

const CORES: Record<string, string> = {
  dentro: 'text-mg-brand',
  fora: 'text-mg-crit',
  ausente: 'text-mg-crit',
  nao_calculado: 'text-mg-crit',
  unidade_divergente: 'text-mg-crit',
}

const ROTULO_SITUACAO: Record<string, string> = {
  dentro: 'Dentro',
  fora: 'Fora',
  ausente: 'Ausente',
  nao_calculado: 'Não calculado',
  unidade_divergente: 'Unidade divergente',
}

export function ReferenceCasePanel({
  modelCode,
  modelVersion,
}: {
  modelCode: string
  modelVersion: number
}) {
  const [lista, setLista] = useState<ReferenceCaseListItem[]>([])
  const [caso, setCaso] = useState<ReferenceCaseRecord | null>(null)
  const [saida, setSaida] = useState<ReferenceCaseRun | null>(null)
  const [erroLista, setErroLista] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [rodando, setRodando] = useState(false)

  const carregarLista = useCallback(async () => {
    try {
      setLista((await getReferenceCases(modelCode, modelVersion)).items)
      setErroLista(null)
    } catch (err: unknown) {
      setLista([])
      setErroLista(getErrorMessage(err))
    }
  }, [modelCode, modelVersion])

  useEffect(() => {
    void carregarLista()
  }, [carregarLista])

  const abrir = async (id: string) => {
    setErro(null)
    setSaida(null)
    if (!id) {
      setCaso(null)
      return
    }
    try {
      const registro = await getReferenceCase(id)
      setCaso(registro)
      setSaida(registro.last_run ?? null)
    } catch (err: unknown) {
      setErro(getErrorMessage(err))
    }
  }

  const executar = async () => {
    if (!caso) return
    setErro(null)
    setRodando(true)
    try {
      const resultado = await runReferenceCase(caso.id)
      setSaida(resultado)
      await carregarLista()
    } catch (err: unknown) {
      setErro(getErrorMessage(err))
    } finally {
      setRodando(false)
    }
  }

  return (
    <Panel title="Conferência contra a planilha (antes de homologar)">
      <p className="text-sm leading-relaxed text-mg-muted">
        O modelo só pode ser homologado quando o servidor recalcula um caso de referência nesta
        versão exata e todas as diferenças ficam dentro da tolerância declarada. O caso real
        assinado é a T2.28.
      </p>

      {erroLista && (
        <div className="mt-3">
          <Notice tone="crit">{erroLista}</Notice>
        </div>
      )}

      <div className="mt-3">
        <label className={labelClass}>Caso de referência desta versão</label>
        <select
          className={campo}
          value={caso?.id ?? ''}
          onChange={(event) => void abrir(event.target.value)}
        >
          <option value="">Escolha…</option>
          {lista.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label} — {item.status}
            </option>
          ))}
        </select>
        {lista.length === 0 && !erroLista && (
          <p className="mt-2 text-[13px] text-mg-muted">
            Nenhum caso cadastrado para {modelCode} v{modelVersion}.
          </p>
        )}
      </div>

      {caso && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="primary" disabled={rodando} onClick={executar}>
              {rodando ? 'Conferindo…' : 'Conferir contra a planilha'}
            </Button>
            <span className="text-[13px] text-mg-muted">
              {caso.model_code} v{caso.model_version} ·{' '}
              {caso.origem === 'planilha_teste' ? 'planilha de teste' : 'proposta real'}
            </span>
          </div>

          <p className="mt-2 text-[12px] text-mg-muted">{caso.fonte}</p>

          {erro && (
            <div className="mt-3">
              <Notice tone="crit">{erro}</Notice>
            </div>
          )}

          {saida && (
            <div className="mt-4 space-y-3">
              <div
                className={
                  saida.aprovado
                    ? 'rounded-lg border border-mg-brand/40 bg-mg-brand/5 p-3'
                    : 'rounded-lg border border-mg-crit/40 bg-mg-crit/5 p-3'
                }
              >
                <p className="font-semibold text-mg-ink">
                  {saida.aprovado ? 'Dentro da tolerância' : 'Divergência encontrada'}
                </p>
                <p className="mt-1 text-[13px] text-mg-muted">{saida.resumo}</p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-mg-line text-left">
                      <th className="py-2 pr-3 font-semibold text-mg-muted">Item</th>
                      <th className="py-2 pr-3 text-right font-semibold text-mg-muted">Planilha</th>
                      <th className="py-2 pr-3 text-right font-semibold text-mg-muted">Calculado</th>
                      <th className="py-2 pr-3 text-right font-semibold text-mg-muted">Diferença</th>
                      <th className="py-2 pr-3 text-right font-semibold text-mg-muted">Tolerância</th>
                      <th className="py-2 font-semibold text-mg-muted">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {saida.itens.map((item) => (
                      <tr key={item.label} className="border-b border-mg-line/60">
                        <td className="py-2 pr-3 text-mg-ink">{item.label}</td>
                        <td className={`py-2 pr-3 text-right ${numero}`}>
                          {item.esperado || '—'}
                          {item.unidadeEsperada && item.unidadeEsperada !== '1'
                            ? ` ${item.unidadeEsperada}`
                            : ''}
                        </td>
                        <td className={`py-2 pr-3 text-right ${numero}`}>
                          {item.obtido || '—'}
                          {item.unidadeObtida && item.unidadeObtida !== '1'
                            ? ` ${item.unidadeObtida}`
                            : ''}
                        </td>
                        <td className={`py-2 pr-3 text-right ${numero}`}>{item.diferenca || '—'}</td>
                        <td className={`py-2 pr-3 text-right ${numero}`}>{item.tolerancia}</td>
                        <td className={`py-2 ${CORES[item.situacao] ?? ''}`}>
                          {ROTULO_SITUACAO[item.situacao] ?? item.situacao}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {saida.itens.some((i) => i.motivo) && (
                <ul className="space-y-1 text-[12px] text-mg-muted">
                  {saida.itens
                    .filter((i) => i.motivo)
                    .map((i) => (
                      <li key={i.label}>
                        <strong className="text-mg-ink">{i.label}:</strong> {i.motivo}
                      </li>
                    ))}
                </ul>
              )}

              <p className="text-[11px] text-mg-muted">
                Executado em {new Date(saida.executadoEm).toLocaleString('pt-BR')} · o resultado fica
                registrado no caso e na auditoria.
              </p>
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}
