import pb from '@/lib/pocketbase/client'

// T2.20 — solução técnica da oportunidade (SPEC-2-008, CA-2-14).
//
// A solução é um conjunto ORDENADO de itens: composição + versão + justificativa
// de seleção. Quem decide se um item pode entrar é o servidor (versão
// utilizável, mesma família, justificativa de 10 a 1000). A tela apresenta e
// coleta; ela não recalcula vigência nem estado.

export type SolutionItem = {
  order: number
  composition_version_id: string
  code: string
  version: number
  family: string
  output_unit: string
  justification: string
  /** T2.21: quantidade produzida pelo item. Ausente é pendência, não zero. */
  quantity?: string | null
  quantity_unit?: string | null
}

export type SolutionSnapshotEntry = {
  code: string
  version: number
  family: string
  status: string
  outputUnit: string
  source: string
  fixtureRef: string
  precision: string
  rounding: string
  tolerance: string
  validFrom: string
  validUntil: string
  inputs: string
  resources: string
  formulaAst: string
  homologatedAt: string
}

export type Solution = {
  id: string
  family: string
  status: 'rascunho' | 'confirmado' | 'congelado'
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

export type SaveSolutionResponse = {
  id: string
  opportunityId: string
  family: string
  status: string
  itemCount: number
  items: SolutionItem[]
  created: string
}

/** Erro de gravação com o item e o campo que a tela precisa destacar. */
export type SolutionError = {
  error: string
  reason: string
  field?: string
  position?: number
  expected?: unknown
  received?: unknown
  status?: string
}

/** Item que a tela envia: só o id da versão e a justificativa de seleção. */
export type SolutionItemPayload = {
  composition_version_id: string
  justification: string
  /** Quantidade produzida pelo item (T2.21). Ausente é pendência, não zero. */
  quantity?: string | null
  quantity_unit?: string | null
}

export const getSolution = (opportunityId: string) =>
  pb.send<SolutionResponse>(
    `/backend/v1/dimensioning-solutions?opportunity=${encodeURIComponent(opportunityId)}`,
    { method: 'GET' },
  )

/**
 * Grava a solução. O servidor valida cada item contra a versão REAL (não a
 * lista que a tela viu) — entre a leitura e a gravação a versão pode ter sido
 * inativada. Sempre grava em `rascunho`: confirmar é T2.7, congelar é T2.9.
 */
export const saveSolution = (input: {
  opportunity_id: string
  family: string
  items: SolutionItemPayload[]
}) =>
  pb.send<SaveSolutionResponse>('/backend/v1/dimensioning-solutions', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' },
  })

export const deleteSolution = (id: string) =>
  pb.send<{ deleted: boolean; id: string }>(`/backend/v1/dimensioning-solutions/${id}`, {
    method: 'DELETE',
  })
