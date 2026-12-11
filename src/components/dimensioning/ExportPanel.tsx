import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  History,
  ShieldCheck,
} from 'lucide-react'
import { exportarMemoriaTecnica, type ExportacaoResultado } from '@/services/dimensioningExport'
import { getErrorMessage } from '@/lib/pocketbase/errors'

// T2.23 — exportar a memória técnica da versão congelada (SPEC-2-008; CA-2-16).
//
// O QUE ESTE PAINEL ENTREGA, e por que quatro arquivos num ZIP só:
//   memoria-tecnica.json = o documento completo (para quem precisa do detalhe)
//   quantitativos.csv    = "o insumo está certo?"      (uma linha por item × recurso)
//   passos.csv           = "de onde veio esse número?"  (uma linha por passo)
//   ajustes.csv          = "quem mudou o quê, e por quê?" (uma linha por ajuste)
// Os CSVs vêm juntos porque são as conferências humanas, e obrigar a baixar
// quatro vezes faria algumas delas não acontecerem.
//
// 🔴 O ajustes.csv nasceu de um achado do Paulo (08/12/2026): "o arquivo em excel
// nao colocou o historico de quem fez a mudanca". O histórico existia SÓ no JSON,
// e com o autor como ID cru — quem conferia pela planilha não via nem que o valor
// tinha sido alterado, nem por quem. Histórico de alteração é memória técnica.
//
// POR QUE SÓ A VERSÃO CONGELADA
// Rascunho é opinião; congelado é o documento que alguém aprovou. O botão só
// aparece quando há versão congelada — e o servidor recusa mesmo por chamada
// direta, porque esconder o botão não é impedir.
//
// POR QUE O HASH APARECE NA TELA
// A promessa do CA-2-16 é "hash verificável". Mostrar o hash junto do arquivo
// baixado é o que permite a pessoa conferir depois com `sha256sum`. Ele vem do
// RECIBO — não de um cabeçalho de resposta, que o navegador não enxerga por CORS.
type Props = {
  opportunityId: string
  versaoCongelada: number
}

export default function ExportPanel({ opportunityId, versaoCongelada }: Props) {
  const [baixando, setBaixando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<ExportacaoResultado | null>(null)

  const exportar = async () => {
    setBaixando(true)
    setErro(null)
    try {
      const r = await exportarMemoriaTecnica(opportunityId)
      setFeito(r)
    } catch (e: unknown) {
      const msg = e instanceof Error && e.message ? e.message : getErrorMessage(e)
      setErro(msg)
    } finally {
      setBaixando(false)
    }
  }

  return (
    <div className="rounded-[12px] border border-mg-line bg-mg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="flex items-center gap-2 text-[14px] font-bold text-mg-ink">
          <ShieldCheck className="h-4 w-4 text-mg-ok" aria-hidden="true" />
          Exportar memória técnica
        </h4>
        <span className="rounded-full border border-mg-line px-2 py-0.5 text-[11px] text-mg-muted">
          versão congelada {versaoCongelada}
        </span>
      </div>

      <p className="mt-1 text-[12px] text-mg-muted">
        Baixa a memória da versão congelada num ZIP com quatro arquivos conferíveis e um recibo com
        o hash de cada um. É memória técnica — não é proposta comercial e não leva custo nem preço.
      </p>

      <ul className="mt-3 grid gap-1.5 text-[12px] text-mg-ink">
        <li className="flex items-start gap-2">
          <FileJson className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mg-muted" aria-hidden="true" />
          <span>
            <b>memoria-tecnica.json</b> — o documento completo: itens, composições, entradas,
            recursos, passos, ajustes e a confirmação.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <FileSpreadsheet
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mg-muted"
            aria-hidden="true"
          />
          <span>
            <b>quantitativos.csv</b> — uma linha por item e recurso: confere o insumo sem planilha.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <FileSpreadsheet
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mg-muted"
            aria-hidden="true"
          />
          <span>
            <b>passos.csv</b> — uma linha por passo do cálculo: mostra de onde saiu cada número.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <History className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mg-muted" aria-hidden="true" />
          <span>
            <b>ajustes.csv</b> — o histórico: quem ajustou, de quanto para quanto, por quê e quando.
          </span>
        </li>
      </ul>

      <button
        type="button"
        onClick={() => void exportar()}
        disabled={baixando}
        className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-[8px] bg-mg-brand px-3.5 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        {baixando ? 'Gerando o arquivo…' : 'Baixar memória técnica (ZIP)'}
      </button>

      {erro && (
        <div
          className="mt-3 rounded-[10px] border border-mg-crit bg-mg-crit-bg p-2.5 text-[12px] text-mg-crit"
          role="alert"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Não foi possível exportar
          </p>
          <p className="mt-0.5">{erro}</p>
          <p className="mt-1 opacity-80">Nenhum arquivo foi baixado.</p>
        </div>
      )}

      {feito && !erro && (
        <div className="mt-3 rounded-[10px] border border-mg-ok bg-mg-ok-bg p-2.5 text-[12px] text-mg-ink">
          <p className="flex items-center gap-1.5 font-semibold text-mg-ok">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Arquivo gerado
          </p>
          <p className="mt-1 break-all">
            <b>{feito.nomeArquivo}</b> · {Math.round(feito.bytes / 1024)} KB · versão{' '}
            {feito.versao || versaoCongelada}
          </p>
          <p className="mt-1 text-mg-muted">
            {feito.itens} item(ns) · {feito.recursos} recurso(s) · {feito.passos} passo(s) · recibo
            registrado
          </p>
          {feito.hash && (
            <div className="mt-1.5">
              <p className="text-mg-muted">SHA-256 do conteúdo (confira com sha256sum):</p>
              <code className="mt-0.5 block break-all rounded-[6px] border border-mg-line bg-mg-surface px-2 py-1 font-mono text-[11px]">
                {feito.hash}
              </code>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
