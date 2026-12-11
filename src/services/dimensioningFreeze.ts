import pb from '@/lib/pocketbase/client'

// T2.9 — congelar a versão tecnicamente confirmada (SPEC-2-004; CA-2-07).
//
// Congelar não é salvar. Salvar diz "isto é o que eu quero agora"; congelar diz
// "isto é o que FICOU". Depois disto a solução é memória: não se calcula, não se
// ajusta, não se confirma de novo. Mudar exige nova versão.
//
// `expectedVersion` é obrigatório e não é burocracia: o servidor recusa quando a
// solução mudou entre a tela abrir e o botão ser clicado. Congelar o que ninguém
// viu seria pior do que recusar.
export type CongelamentoResultado = {
  frozen: boolean
  idempotent: boolean
  runId: string
  opportunityId: string
  status: string
  version: number
  frozenAt: string
  frozenBy: string
  reason: string
  readOnly: boolean
  items?: number
  adjustments?: number
  snapshot?: unknown
}

export type CongelamentoPendencia = {
  kind: string
  field: string
  message: string
}

export const congelarSolucao = (input: {
  opportunityId: string
  justificativa: string
  expectedVersion: number
}) =>
  pb.send<CongelamentoResultado>('/backend/v1/dimensioning/freeze', {
    method: 'POST',
    body: {
      opportunity_id: input.opportunityId,
      justification: input.justificativa,
      expected_version: input.expectedVersion,
    },
  })
