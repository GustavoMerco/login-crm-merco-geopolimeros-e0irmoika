import pb from '@/lib/pocketbase/client'

export type CompositionInput = {
  name: string
  unit: string
  required?: boolean
  min?: string
  max?: string
}

export type CompositionResource = {
  id: string
  unit: string
  coefficient: string
  source: string
}

export type CompositionRecord = {
  id: string
  catalog_item_id: string
  code: string
  family: string
  version: number
  status: 'rascunho' | 'homologado' | 'inativo'
  output_unit: string
  inputs: string
  resources: string
  formula_ast: string
  source: string
  valid_from: string
  valid_until: string
  owner_id: string
  fixture_ref: string
  precision: string
  rounding: string
  tolerance: string
  created_by: string
  homologated_by: string
  homologated_at: string
  inactive_reason: string
  created: string
}

export type CompositionInputPayload = {
  name: string
  unit: string
  /** Opcionais homologados (o hook aceita e não exige). */
  required?: boolean
  min?: string
  max?: string
}

export type CompositionResourcePayload = {
  id: string
  unit: string
  coefficient: string
  source: string
}

export type CreateCompositionInput = {
  catalog_item_id: string
  code: string
  output_unit: string
  source: string
  fixture_ref: string
  precision: string
  rounding: 'normal' | 'up' | 'down'
  tolerance: string
  valid_from: string
  valid_until: string
  owner_id: string
  inputs: CompositionInputPayload[]
  resources: CompositionResourcePayload[]
  formula_ast: Record<string, unknown>
}

export type ReviseCompositionInput = Omit<
  CreateCompositionInput,
  'catalog_item_id' | 'owner_id'
> & {
  id: string
}

export type CompositionListItem = {
  id: string
  code: string
  family: string
  version: number
  status: 'rascunho' | 'homologado' | 'inativo'
  outputUnit: string
  inputsCount: number
  resourcesCount: number
  source: string
  validFrom: string
  validUntil: string
  fixtureRef: string
  created: string
}

export const getCompositions = () =>
  pb.send<{ items: CompositionListItem[] }>('/backend/v1/compositions', { method: 'GET' })

export const createComposition = (input: CreateCompositionInput) =>
  pb.send<{ id: string; version: number; status: string }>('/backend/v1/compositions', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' },
  })

export const reviseComposition = (input: ReviseCompositionInput) =>
  pb.send<{ id: string; version: number; status: string }>('/backend/v1/compositions/revise', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' },
  })

// ---------- T2.4: homologar e listar versões utilizáveis ----------

export type ReferenceCaseSummary = {
  id: string
  label: string
  status: 'pendente' | 'aprovado' | 'reprovado'
  lastRunAt?: string
  origem?: string
}

export type UsableComposition = {
  id: string
  code: string
  family: string
  version: number
  outputUnit: string
  source: string
  fixtureRef: string
  validFrom: string
  validUntil: string
  homologatedAt: string
  inputsCount: number
  resourcesCount: number
  referenceCase: ReferenceCaseSummary | null
}

export type UsableCompositionResponse = {
  today: string
  family: string | null
  count: number
  items: UsableComposition[]
  /** Homologadas da família que estão fora de vigência, com o motivo. */
  outOfWindow: Array<{
    id: string
    code: string
    version: number
    validFrom: string
    validUntil: string
    reason: 'vencida' | 'ainda_nao_vigente' | 'vigencia_incompleta'
  }>
}

export type HomologateResponse = {
  id: string
  code: string
  version: number
  family: string
  status: string
  homologatedAt: string
  referenceCase: ReferenceCaseSummary
  previousInactivated: { id: string; version: number } | null
}

/** Erro de homologação com o que a tela precisa mostrar (campo/lista). */
export type HomologateError = {
  error: string
  reason: string
  field?: string
  missing?: Array<{ field: string; label: string; reason: string }>
  cases?: Array<{ id: string; label: string; status: string }>
}

/**
 * Lista SOMENTE versões utilizáveis: homologada + família + vigente hoje.
 * Rascunho, inativo e vencido não vêm — é o critério da T2.4, não um filtro de
 * apresentação. `outOfWindow` traz o que existe mas está fora, com o motivo.
 */
export const getUsableCompositions = (family?: string) =>
  pb.send<UsableCompositionResponse>(
    '/backend/v1/compositions/usable' + (family ? `?family=${encodeURIComponent(family)}` : ''),
    { method: 'GET' },
  )

/**
 * Homologa a versão. O servidor exige contrato completo e caso de referência
 * APROVADO na versão exata (CA-2-13) — a tela não decide isso.
 */
export const homologateComposition = (id: string, referenceCaseId: string) =>
  pb.send<HomologateResponse>('/backend/v1/compositions/homologate', {
    method: 'POST',
    body: JSON.stringify({ id, reference_case_id: referenceCaseId }),
    headers: { 'Content-Type': 'application/json' },
  })
