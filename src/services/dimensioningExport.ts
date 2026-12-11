import pb from '@/lib/pocketbase/client'

// T2.23 — baixar a memória técnica da versão congelada (SPEC-2-008; CA-2-16).
//
// Por que não é `pb.send` como as outras rotas: a resposta é BINÁRIA (um ZIP).
// O SDK devolve JSON; aqui precisamos do corpo cru para salvar o arquivo.
//
// Por que o download é feito por um Blob e um <a download>: abrir a URL direto
// numa aba nova perderia o token de sessão (o Authorization vai por cabeçalho,
// não por cookie) e o navegador mostraria o erro em vez de baixar.
//
// 🔴 POR QUE O HASH VEM DO RECIBO, E NÃO DE UM CABEÇALHO DA RESPOSTA
// A primeira versão lia `X-Content-SHA256` e `X-Frozen-Version` dos cabeçalhos.
// Funcionava por curl e NÃO no navegador: o backend está em outro domínio
// (`...shrd02.internal.goskip.dev`), e por CORS o JavaScript só enxerga os
// cabeçalhos que o servidor declara em `Access-Control-Expose-Headers` — os
// nossos não estavam lá. O sintoma era silencioso: a tela dizia "arquivo
// gerado" e mostrava "versão 0" sem hash.
//
// O recibo no banco é a fonte da verdade de qualquer jeito: ele é o que fica
// registrado e auditável. A tela mostra o recibo, não um cabeçalho de transporte.
export type ExportacaoResultado = {
  nomeArquivo: string
  bytes: number
  hash: string
  versao: number
  itens: number
  recursos: number
  passos: number
}

type ReciboRemoto = {
  id: string
  frozen_version: number
  payload_hash: string
  payload_bytes: number
  counts?: {
    itens?: number
    recursos?: number
    passos?: number
  }
}

/** Lê o recibo mais recente da oportunidade (é a prova auditável da exportação). */
export async function lerUltimoRecibo(opportunityId: string): Promise<ReciboRemoto | null> {
  try {
    const resposta = await pb.collection('dimensioning_export_receipts').getList(1, 1, {
      filter: `opportunity_id = "${opportunityId}"`,
      sort: '-created',
    })
    const item = (resposta.items?.[0] as unknown as ReciboRemoto) || null
    return item
  } catch {
    // Sem leitura do recibo a exportação ainda vale; a tela só não mostra o hash.
    return null
  }
}

export async function exportarMemoriaTecnica(opportunityId: string): Promise<ExportacaoResultado> {
  const url =
    pb.buildURL('/backend/v1/dimensioning/export') +
    '?opportunity=' +
    encodeURIComponent(opportunityId)

  const resposta = await fetch(url, {
    headers: { Authorization: pb.authStore.token },
  })

  if (!resposta.ok) {
    // O servidor manda { error, reason } em JSON. Se não vier JSON (erro de
    // proxy, por exemplo), a mensagem não pode ser "erro desconhecido": o
    // usuário precisa saber se tente de novo ou se algo está errado no dado.
    let mensagem = 'Não foi possível exportar a memória técnica.'
    try {
      const corpo = await resposta.json()
      if (corpo?.error) mensagem = String(corpo.error)
    } catch {
      if (resposta.status >= 500) {
        mensagem = `O servidor falhou ao gerar o arquivo (${resposta.status}). Nada foi baixado — tente de novo.`
      }
    }
    throw new Error(mensagem)
  }

  const blob = await resposta.blob()

  // Um arquivo vazio não pode ser entregue como sucesso: seria um "baixou" que
  // não prova nada, e o usuário só descobriria ao abrir.
  if (blob.size === 0) {
    throw new Error('O servidor respondeu sem conteúdo. Nada foi baixado — tente de novo.')
  }

  // Nome do arquivo: o `Content-Disposition` também não passa pelo CORS, então
  // monta-se o nome aqui, com o mesmo padrão do servidor.
  const nomeArquivo = `memoria-tecnica-${opportunityId}.zip`

  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = nomeArquivo
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)

  // Os números vêm do RECIBO que o servidor acabou de gravar — não de
  // cabeçalhos nem de suposição da tela.
  const recibo = await lerUltimoRecibo(opportunityId)

  return {
    nomeArquivo,
    bytes: blob.size,
    hash: recibo?.payload_hash || '',
    versao: recibo?.frozen_version ?? 0,
    itens: recibo?.counts?.itens ?? 0,
    recursos: recibo?.counts?.recursos ?? 0,
    passos: recibo?.counts?.passos ?? 0,
  }
}
