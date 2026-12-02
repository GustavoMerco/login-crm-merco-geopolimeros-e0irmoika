import { pb } from './pocketbase'

// T2.22 — painel de pendências da solução (SPEC-2-008, CA-2-15).
//
// A lista NÃO é montada no cliente: o servidor deriva do estado real e devolve
// o que bloqueia. Aqui só transportamos. Se a tela pudesse mandar a lista,
// bastaria enviar [] para destravar a confirmação.
export type Pendency = {
  kind: string
  field: string
  itemIndex: number
  message: string
  owner: string
  blocks: boolean
  originRoute: string
  openedAt?: string
}

export type PendencyPanel = {
  opportunityId: string
  runId: string | null
  status: string | null
  today: string
  total: number
  blocking: number
  warnings: number
  canConfirm: boolean
  pendencies: Pendency[]
  message?: string
  tracking?: { created: number; closed: number }
}

/** Rótulo legível do tipo. O código sozinho não diz nada ao engenheiro. */
export const PENDENCY_LABEL: Record<string, string> = {
  parametro_ausente: 'Parâmetro ausente',
  valor_fora_da_faixa: 'Valor fora da faixa',
  unidade_divergente: 'Unidade divergente',
  composicao_inativa: 'Composição inativa',
  composicao_vencida: 'Composição vencida',
  sem_homologacao: 'Sem homologação',
  gate_fechado: 'Prontidão fechada',
  reconfirmacao_aberta: 'Reconfirmação em aberto',
}

export function pendencyLabel(kind: string): string {
  return PENDENCY_LABEL[kind] ?? kind
}

/** Data de abertura em formato brasileiro curto, tolerante a ISO ou vazio. */
export function formatOpenedAt(iso?: string): string {
  if (!iso) return '—'
  const dia = String(iso).slice(0, 10)
  const [ano, mes, d] = dia.split('-')
  if (!ano || !mes || !d) return '—'
  return `${d}/${mes}/${ano}`
}

export const getPendencies = async (opportunityId: string): Promise<PendencyPanel> => {
  const resposta = await pb.send<PendencyPanel>('/backend/v1/dimensioning-pendencies', {
    method: 'GET',
    query: { opportunity: opportunityId },
  })
  return resposta
}
