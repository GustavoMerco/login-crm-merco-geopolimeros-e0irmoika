import pb from '@/lib/pocketbase/client'

// T2.10 — criar nova versão a partir de uma solução existente (SPEC-2-004; CA-2-08).
//
// Clonar é a resposta para "preciso mexer num congelado". O congelado fica como
// prova do que foi aprovado; o novo nasce ao lado, em rascunho.
//
// O que o clone NÃO herda, e é o ponto da task: a aprovação. Nem quem confirmou,
// nem quando, nem a memória do cálculo original. A resposta traz
// `inheritedApproval: false` para a tela poder afirmar isso sem inferir.
//
// `cloneKey` é a identidade do PEDIDO: repetir a chamada com a mesma chave
// devolve o mesmo clone em vez de criar um segundo. Sem ela, dois cliques
// criariam duas versões do mesmo caso.
export type ReconfirmacaoItem = {
  kind: 'custo' | 'documento' | 'prazo' | 'premissa' | string
  label: string
  field: string
  status: 'pendente' | 'conferido' | string
  stale: boolean
  message: string
  owner: string
  originRoute?: string
  // preenchidos quando a reconfirmacao e registrada (autor, data e FONTE)
  confirmedBy?: string
  confirmedAt?: string
  source?: string
}

export type CloneResultado = {
  cloned: boolean
  idempotent: boolean
  runId: string
  opportunityId: string
  status: string
  clonedFrom?: string
  clonedAt?: string
  items?: number
  inheritedApproval: boolean
  reconfirmations: ReconfirmacaoItem[]
}

export const clonarSolucao = (input: { opportunityId: string; cloneKey: string }) =>
  pb.send<CloneResultado>('/backend/v1/dimensioning/clone', {
    method: 'POST',
    body: {
      opportunity_id: input.opportunityId,
      clone_key: input.cloneKey,
    },
  })

/**
 * Chave do clone derivada do próprio caso.
 *
 * Não é aleatória de propósito: se o usuário clicar duas vezes (ou a rede
 * repetir a requisição), a chave é a mesma e o servidor devolve o MESMO clone.
 * Uma chave aleatória por clique criaria duas versões para o mesmo pedido.
 *
 * Inclui o id do run de origem para que clonar uma versão depois de outra
 * (encadeado) gere chaves diferentes — clonar o mesmo original duas vezes é o
 * caso que deve ser idempotente.
 */
export const chaveDoClone = (opportunityId: string, fromRunId: string) =>
  'clone-' + opportunityId + '-' + fromRunId
