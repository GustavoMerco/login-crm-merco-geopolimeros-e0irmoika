import pb from '@/lib/pocketbase/client'

// T2.20 — montar a solução técnica (SPEC-2-008). Tipos da leitura e da gravação.

export type SolutionItem = {
  order: number
  code: string
  version: number
  composition_version_id: string
  output_unit: string
  justification: string
  quantity: string
  [chave: string]: unknown
}

export type SolutionSnapshotEntry = {
  code?: string
  version?: number
  status?: string
  inputs?: unknown
  resources?: unknown
  formulaAst?: unknown
  outputUnit?: string
  precision?: unknown
  rounding?: string
  [chave: string]: unknown
}

// T2.9 - o congelado vem do servidor como cópia, não como referência: a tela
// mostra o que ficou gravado, nunca o que o catálogo diz hoje (CA-2-07).
export type FrozenSolution = {
  congeladoEm: string
  versao: number
  familia: string
  itens: SolutionItem[]
  ajustes: Array<{
    path: string
    original: string
    novo: string
    unit: string
    reason: string
    author: string
    created: string
  }>
  confirmacao?: {
    confirmadoEm?: string
    confirmadoPor?: string
    justificativa?: string
    versaoConfirmada?: number
  }
}

// T2.10 - o que uma versão nova precisa reconfirmar. Vem do SERVIDOR: a tela
// não pode inferir que algo já foi conferido.
export type ReconfirmacaoItem = {
  kind: string
  label: string
  field: string
  status: string
  stale: boolean
  message: string
  owner: string
  originRoute?: string
}

export type Solution = {
  id: string
  family: string
  status: 'rascunho' | 'confirmado' | 'congelado'
  confirmVersion?: number
  frozen?: FrozenSolution | null
  /** Decidido pelo servidor: congelado não se edita. */
  readOnly?: boolean
  /** T2.10 - run de origem, quando esta versão nasceu de um clone. */
  clonedFrom?: string
  clonedAt?: string
  reconfirmations?: ReconfirmacaoItem[]
  items: SolutionItem[]
  itemCount: number
  snapshot: Record<string, SolutionSnapshotEntry>
  createdBy: string
  updatedBy: string
  updated: string
}

export type SolutionResponse = {
  opportunityId: string
  solution: Solution | null
  items: SolutionItem[]
  runCount?: number
}

export type SolutionError = {
  mensagem: string
  reason?: string
  pendencias?: Array<{ kind: string; field: string; message: string }>
  status?: string
}

export type SolutionItemPayload = {
  composition_version_id: string
  code: string
  version: number
  output_unit: string
  family: string
  justification: string
  quantity: string
  order: number
}

export const getSolution = (opportunityId: string) =>
  pb.send<SolutionResponse>('/backend/v1/dimensioning-solutions', {
    method: 'GET',
    query: { opportunity: opportunityId },
  })

export const saveSolution = (input: {
  opportunityId: string
  family: string
  items: SolutionItemPayload[]
}) =>
  pb.send<{ runId: string; status: string; items: number; family: string }>(
    '/backend/v1/dimensioning-solutions',
    {
      method: 'POST',
      body: {
        opportunity_id: input.opportunityId,
        family: input.family,
        items: input.items,
      },
    },
  )
