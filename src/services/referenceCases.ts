import pb from '@/lib/pocketbase/client'
import type { ItemEsperado } from '@/lib/referenceCase'

// T2.19 - casos de referencia do modelo da familia (C5 da SPEC-2-007).
//
// Um caso guarda, para UMA VERSAO EXATA do modelo, os dados de visita de uma
// planilha e as quantidades que ela produziu. O servidor recalcula e compara
// (CA-2-13); a homologacao do modelo usa esse resultado.

export type ReferenceCaseStatus = 'pendente' | 'aprovado' | 'reprovado'

export type ReferenceCaseItem = {
  label: string
  esperado: string
  obtido: string
  diferenca: string
  tolerancia: string
  unidadeEsperada: string
  unidadeObtida: string
  situacao: 'dentro' | 'fora' | 'ausente' | 'nao_calculado' | 'unidade_divergente'
  motivo?: string
}

export type ReferenceCaseRun = {
  caso: { id: string; label: string; origens: string }
  modelo: { code: string; version: number }
  inputs: Record<string, string>
  itens: ReferenceCaseItem[]
  dentro: number
  fora: number
  ausentes: number
  naoCalculados: number
  unidadesDivergentes: number
  aprovado: boolean
  resumo: string
  executadoEm: string
}

export type ReferenceCaseRecord = {
  id: string
  model_code: string
  model_version: number
  label: string
  origem: 'planilha_teste' | 'proposta_real'
  fonte: string
  inputs: Record<string, string>
  expected: ItemEsperado[]
  status: ReferenceCaseStatus
  last_run: ReferenceCaseRun | null
  last_run_at: string
  created: string
}

export type ReferenceCaseListItem = Pick<
  ReferenceCaseRecord,
  'id' | 'model_code' | 'model_version' | 'label' | 'origem' | 'status' | 'last_run_at'
>

export const getReferenceCases = (modelCode: string, modelVersion: number) =>
  pb.send<{ items: ReferenceCaseListItem[] }>(
    `/backend/v1/budget-reference-cases?code=${encodeURIComponent(modelCode)}&version=${modelVersion}`,
    { method: 'GET' },
  )

export const getReferenceCase = (id: string) =>
  pb.send<ReferenceCaseRecord>(
    `/backend/v1/budget-reference-cases/${encodeURIComponent(id)}`,
    { method: 'GET' },
  )

export const runReferenceCase = (id: string) =>
  pb.send<ReferenceCaseRun>(
    `/backend/v1/budget-reference-cases/${encodeURIComponent(id)}/run`,
    { method: 'POST' },
  )
