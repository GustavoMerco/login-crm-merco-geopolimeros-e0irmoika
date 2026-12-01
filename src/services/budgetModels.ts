import pb from '@/lib/pocketbase/client'
import type { BudgetExpr, BudgetItem, FamilyField } from '@/lib/budgetBlocks'

// T2.18 (fatia 2) - modelo de orcamento da familia (campos da visita + regras
// de quantidade por item). O calculo nao grava nada: e sempre simulado.

export type BudgetModelListItem = {
  id: string
  code: string
  family: string
  version: number
  status: 'rascunho' | 'homologado' | 'inativo'
  source: string
  created: string
}

export type BudgetModelRecord = BudgetModelListItem & {
  fields: FamilyField[]
  items: BudgetItem[]
}

export type SaveBudgetModelInput = {
  code: string
  family: string
  source: string
  fields: FamilyField[]
  items: Array<{
    label: string
    output_unit: string
    precision: number
    rounding: BudgetItem['rounding']
    rule: BudgetExpr
  }>
}

export type BudgetStep = {
  passo: number
  operacao: string
  a: { valor: string; unidade: string; origem: string }
  b: { valor: string; unidade: string; origem: string }
  resultado: { valor: string; unidade: string }
  exato: boolean
}

export type BudgetItemResult = {
  label: string
  ok: boolean
  status?: 'calculado' | 'nao_informado' | 'falha'
  mensagem?: string
  faltando?: string[]
  erro?: string
  codigo?: string
  campo?: string
  resultado?: { valor: string; unidade: string }
  bruto?: string
  precisao?: number
  arredondamento?: string
  passos?: BudgetStep[]
}

export type BudgetCalculation = {
  modo: 'simulacao'
  aprovacao: false
  aviso: string
  modelo: { id: string; code: string; version: number }
  itens: BudgetItemResult[]
  falhas: number
  calculados: number
  naoInformados: number
  total: number
  calculadoEm: string
}

export const getBudgetModels = () =>
  pb.send<{ items: BudgetModelListItem[] }>('/backend/v1/budget-models', { method: 'GET' })

export const getBudgetModel = (id: string) =>
  pb.send<BudgetModelRecord>(`/backend/v1/budget-models/${encodeURIComponent(id)}`, {
    method: 'GET',
  })

export const saveBudgetModel = (input: SaveBudgetModelInput) =>
  pb.send<{ id: string; version: number; status: string }>('/backend/v1/budget-models', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' },
  })

export const calculateBudget = (modelId: string, values: Record<string, string>) =>
  pb.send<BudgetCalculation>('/backend/v1/budget-models/calculate', {
    method: 'POST',
    body: JSON.stringify({ model_id: modelId, values }),
    headers: { 'Content-Type': 'application/json' },
  })
