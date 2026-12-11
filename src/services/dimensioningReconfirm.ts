import pb from '@/lib/pocketbase/client'
import type { ReconfirmacaoItem } from '@/services/dimensioningClone'

// T2.10 — reconfirmar um item da versão nova (SPEC-2-004; CA-2-08).
//
// A SPEC exige "autor/data e FONTE NOVA válida". A fonte não é burocracia:
// "eu conferi" não é informação auditável. Daqui a seis meses, sem a fonte,
// ninguém sabe o que foi conferido nem contra o que.
export type ReconfirmacaoResultado = {
  reconfirmed: boolean
  idempotent: boolean
  runId: string
  opportunityId: string
  field: string
  status: string
  confirmedBy: string
  confirmedAt: string
  source: string
  reconfirmations: ReconfirmacaoItem[]
  pendingBlocking: number
}

export const reconfirmarItem = (input: { opportunityId: string; field: string; source: string }) =>
  pb.send<ReconfirmacaoResultado>('/backend/v1/dimensioning/reconfirm', {
    method: 'POST',
    body: {
      opportunity_id: input.opportunityId,
      field: input.field,
      source: input.source,
    },
  })
