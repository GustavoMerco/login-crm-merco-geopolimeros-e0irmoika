import pb from '@/lib/pocketbase/client'

// T2.7 — confirmar tecnicamente a versão calculada (SPEC-2-003; CA-2-05).
//
// Confirmar é o ato do Engenheiro que ASSUME o cálculo. O servidor exige a
// versão que a tela viu (`expected_version`): se a solução mudou entre abrir e
// clicar, ele recusa em vez de confirmar algo que ninguém conferiu.
export type ConfirmacaoResultado = {
  confirmed: boolean
  runId: string
  opportunityId: string
  status: string
  version: number
  items: number
  confirmedAt: string
  memory: Array<{
    code: string
    version: number
    resultado: { valor: string; unidade: string }
  }>
}

export type ConfirmacaoPendencia = {
  kind: string
  field: string
  message: string
}

export const confirmarSolucao = (input: {
  opportunityId: string
  justification: string
  expectedVersion: number
}) =>
  pb.send<ConfirmacaoResultado>('/backend/v1/dimensioning/confirm', {
    method: 'POST',
    body: {
      opportunity_id: input.opportunityId,
      justification: input.justification,
      expected_version: input.expectedVersion,
    },
  })
