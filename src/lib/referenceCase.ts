// T2.19 — CASO DE REFERÊNCIA do modelo da família (CA-2-13, SPEC-2-007).
//
// O modelo só pode ser homologado depois que o servidor executa, NA VERSÃO
// EXATA, um caso de referência com os dados de uma planilha e as quantidades que
// ela produziu, e TODAS as diferenças ficam dentro da tolerância declarada por
// item. A divergência é exibida e auditada.
//
// QUEM DECIDE é o servidor (pocketbase/hooks/budget_reference_run.js); este
// módulo é a regra do lado do cliente, provada igual em
// src/lib/referenceCaseParity.test.ts. Não mudar um sem o outro.
//
// Aritmética decimal escalada em inteiros, nunca float: comparar 0.3 com
// "0.1+0.2" em double reprovaria com tolerância zero por 5.5e-17.

export type ItemEsperado = {
  label: string
  valor: string
  unidade: string
  /** Tolerância ABSOLUTA na unidade do item. Ausente = '0' (igualdade exata). */
  tolerancia?: string
}

/** Situação de cada item na conferência. */
export type SituacaoItem =
  | 'dentro'
  | 'fora'
  | 'ausente'
  | 'nao_calculado'
  | 'unidade_divergente'

export type ConferenciaItem = {
  label: string
  esperado: string
  obtido: string
  /** obtido − esperado, com o sinal. Vazio quando não há número para comparar. */
  diferenca: string
  tolerancia: string
  unidadeEsperada: string
  unidadeObtida: string
  situacao: SituacaoItem
  /** Texto para a tela quando a situação não é "dentro". */
  motivo?: string
}

export type Conferencia = {
  itens: ConferenciaItem[]
  dentro: number
  fora: number
  ausentes: number
  naoCalculados: number
  unidadesDivergentes: number
  /** Só aprova com itens esperados E todos dentro da tolerância. */
  aprovado: boolean
  /** Uma linha pronta para auditoria e para o recibo. */
  resumo: string
}

type ResultadoCalculo = {
  label: string
  ok: boolean
  status?: string
  resultado?: { valor: string; unidade: string }
  erro?: string
  mensagem?: string
}

const CASAS_MAX = 12

/** Tolerância declarada; vazio significa igualdade exata. */
export function toleranciaPadrao(raw: string | undefined | null): string {
  const texto = normalizarNumero(String(raw ?? ''))
  if (!texto || !/^-?\d+(\.\d+)?$/.test(texto)) return '0'
  return semSinal(texto)
}

function semSinal(valor: string): string {
  return valor.charAt(0) === '-' ? valor.slice(1) : valor
}

/**
 * Número em forma canônica decimal.
 * Aceita "1.000,25" (pt-BR), "100,50" e " 667 ". Devolve '' quando não é número.
 */
export function normalizarNumero(raw: string): string {
  let texto = String(raw ?? '').trim()
  if (!texto) return ''

  // pt-BR: ponto como milhar e vírgula como decimal ("1.000,25").
  if (texto.indexOf(',') >= 0) {
    texto = texto.replace(/\./g, '').replace(',', '.')
  }

  if (!/^-?\d*(\.\d*)?$/.test(texto)) return ''

  // Remove zeros à esquerda do inteiro, mas PRESERVA a precisão que veio
  // digitada: "100,50" vira "100.50" e não "100.5". Isso importa na tela, que
  // mostra a coluna do esperado como a planilha escreve (UX-F2-007).
  let sinal = ''
  if (texto.charAt(0) === '-') {
    sinal = '-'
    texto = texto.slice(1)
  }
  const partes = texto.split('.')
  let inteiro = partes[0]
  const fracao = partes.length > 1 ? partes[1] : ''
  inteiro = inteiro.replace(/^0+(?=\d)/, '')
  if (inteiro === '') inteiro = '0'

  const soZeros = /^0*$/.test(inteiro) && /^0*$/.test(fracao)
  if (soZeros) return '0'

  return `${sinal}${fracao ? `${inteiro}.${fracao}` : inteiro}`
}

/** Inteiro escalado na quantidade de casas informada. */
function escalar(valor: string, casas: number): string {
  const negativo = valor.charAt(0) === '-'
  const corpo = negativo ? valor.slice(1) : valor
  const partes = corpo.split('.')
  const inteiro = partes[0]
  const fracao = partes.length > 1 ? partes[1] : ''
  const preenchida = (fracao + '0'.repeat(casas)).slice(0, casas)
  const digitos = (inteiro + preenchida).replace(/^0+(?=\d)/, '') || '0'
  return negativo && digitos !== '0' ? `-${digitos}` : digitos
}

/** Compara dois inteiros escalados (mesmas casas). Devolve -1, 0 ou 1. */
function compararEscalados(a: string, b: string): number {
  const negA = a.charAt(0) === '-'
  const negB = b.charAt(0) === '-'
  if (negA !== negB) return negA ? -1 : 1
  const absA = negA ? a.slice(1) : a
  const absB = negB ? b.slice(1) : b
  let resultado = 0
  if (absA.length !== absB.length) {
    resultado = absA.length < absB.length ? -1 : 1
  } else if (absA !== absB) {
    resultado = absA < absB ? -1 : 1
  }
  return negA ? -resultado : resultado
}

/** Soma em inteiros escalados (só dois, que é o que a conferência usa). */
function somarEscalados(a: string, b: string): string {
  const negA = a.charAt(0) === '-'
  const negB = b.charAt(0) === '-'
  const absA = negA ? a.slice(1) : a
  const absB = negB ? b.slice(1) : b

  const somar = (x: string, y: string): string => {
    let i = x.length - 1
    let j = y.length - 1
    let vai = 0
    let saida = ''
    while (i >= 0 || j >= 0 || vai > 0) {
      const d = (i >= 0 ? Number(x.charAt(i)) : 0) + (j >= 0 ? Number(y.charAt(j)) : 0) + vai
      saida = String(d % 10) + saida
      vai = d >= 10 ? 1 : 0
      i--
      j--
    }
    return saida.replace(/^0+(?=\d)/, '') || '0'
  }

  const subtrair = (x: string, y: string): string => {
    let i = x.length - 1
    let j = y.length - 1
    let empresta = 0
    let saida = ''
    while (i >= 0) {
      let d = Number(x.charAt(i)) - (j >= 0 ? Number(y.charAt(j)) : 0) - empresta
      if (d < 0) {
        d += 10
        empresta = 1
      } else {
        empresta = 0
      }
      saida = String(d) + saida
      i--
      j--
    }
    return saida.replace(/^0+(?=\d)/, '') || '0'
  }

  if (negA === negB) {
    const s = somar(absA, absB)
    const zero = /^0+$/.test(s)
    return negA && !zero ? `-${s}` : s
  }
  const cmp = compararEscalados(absA, absB)
  if (cmp === 0) return '0'
  if (cmp > 0) {
    const d = subtrair(absA, absB)
    return negA ? `-${d}` : d
  }
  const d = subtrair(absB, absA)
  return negA ? d : `-${d}`
}

/** Devolve o inteiro escalado como decimal novamente. */
function desescalar(digitos: string, casas: number): string {
  const negativo = digitos.charAt(0) === '-'
  let corpo = negativo ? digitos.slice(1) : digitos
  corpo = corpo.padStart(casas + 1, '0')
  const corte = corpo.length - casas
  const inteiro = corpo.slice(0, corte) || '0'
  const fracao = casas > 0 ? corpo.slice(corte) : ''
  const texto = fracao ? `${inteiro}.${fracao}` : inteiro
  return normalizarNumero(negativo ? `-${texto}` : texto)
}

function casasDe(valor: string): number {
  const ponto = valor.indexOf('.')
  return ponto < 0 ? 0 : valor.length - ponto - 1
}

/** Diferença decimal exata `a - b`, já normalizada. */
export function diferencaDecimal(a: string, b: string): string {
  const casas = Math.min(CASAS_MAX, Math.max(casasDe(a), casasDe(b)))
  return desescalar(somarEscalados(escalar(a, casas), escalar(negativo(b), casas)), casas)
}

function negativo(valor: string): string {
  if (valor === '0' || valor === '') return '0'
  return valor.charAt(0) === '-' ? valor.slice(1) : `-${valor}`
}

/** `|a - b|` comparado à tolerância, tudo em decimal exato. */
export function dentroDaTolerancia(obtido: string, esperado: string, tolerancia: string): boolean {
  const diferenca = diferencaDecimal(obtido, esperado)
  const absoluta = semSinal(diferenca)
  const tol = toleranciaPadrao(tolerancia)
  const casas = Math.min(CASAS_MAX, Math.max(casasDe(absoluta), casasDe(tol)))
  return compararEscalados(escalar(absoluta, casas), escalar(tol, casas)) <= 0
}

/** Normaliza o código de unidade para comparar ("m²" == "m2"). */
function unidadeCanonica(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/²/g, '2')
    .replace(/³/g, '3')
    .replace(/\s+/g, '')
}

/**
 * Confere o esperado da planilha contra o obtido pelo cálculo do servidor.
 * Nunca aprova por omissão: item esperado sem resultado é divergência.
 */
export function compararCaso(
  esperados: ItemEsperado[],
  obtidos: ResultadoCalculo[],
): Conferencia {
  const porLabel = new Map<string, ResultadoCalculo>()
  for (const r of obtidos) porLabel.set(String(r.label ?? '').trim(), r)

  const itens: ConferenciaItem[] = []
  let dentro = 0
  let fora = 0
  let ausentes = 0
  let naoCalculados = 0
  let unidadesDivergentes = 0

  for (const esperado of esperados) {
    const label = String(esperado.label ?? '').trim()
    const valorEsperado = normalizarNumero(esperado.valor)
    const unidadeEsperada = unidadeCanonica(esperado.unidade)
    const tolerancia = toleranciaPadrao(esperado.tolerancia)
    const obtido = porLabel.get(label)

    const base: ConferenciaItem = {
      label,
      esperado: valorEsperado,
      obtido: '',
      diferenca: '',
      tolerancia,
      unidadeEsperada,
      unidadeObtida: '',
      situacao: 'ausente',
    }

    if (!obtido) {
      ausentes++
      itens.push({ ...base, motivo: 'O cálculo não devolveu este item.' })
      continue
    }

    if (!obtido.ok) {
      naoCalculados++
      const motivo = obtido.erro || obtido.mensagem || 'O item não foi calculado por este modelo.'
      itens.push({ ...base, situacao: 'nao_calculado', motivo })
      continue
    }

    const valorObtido = normalizarNumero(obtido.resultado?.valor ?? '')
    const unidadeObtida = unidadeCanonica(obtido.resultado?.unidade ?? '')

    if (!valorObtido) {
      naoCalculados++
      itens.push({ ...base, situacao: 'nao_calculado', motivo: 'O resultado veio sem número.' })
      continue
    }

    // Unidade diferente reprova mesmo com número igual: 100 m3 não é 100 m2.
    if (unidadeEsperada !== unidadeObtida) {
      unidadesDivergentes++
      itens.push({
        ...base,
        obtido: valorObtido,
        unidadeObtida,
        situacao: 'unidade_divergente',
        motivo: `Esperado em ${unidadeEsperada || '(sem unidade)'}, obtido em ${
          unidadeObtida || '(sem unidade)'
        }.`,
      })
      continue
    }

    const diferenca = diferencaDecimal(valorObtido, valorEsperado)
    const ok = dentroDaTolerancia(valorObtido, valorEsperado, tolerancia)
    if (ok) dentro++
    else fora++

    itens.push({
      ...base,
      obtido: valorObtido,
      unidadeObtida,
      diferenca,
      situacao: ok ? 'dentro' : 'fora',
      motivo: ok ? undefined : `Diferença ${diferenca} acima da tolerância ${tolerancia}.`,
    })
  }

  const aprovado =
    esperados.length > 0 &&
    fora === 0 &&
    ausentes === 0 &&
    naoCalculados === 0 &&
    unidadesDivergentes === 0 &&
    dentro === esperados.length

  let resumo: string
  if (esperados.length === 0) {
    resumo = 'Nenhum item esperado: um caso sem referência não pode aprovar.'
  } else if (aprovado) {
    resumo = `${dentro} de ${esperados.length} itens dentro da tolerância.`
  } else {
    const partes: string[] = [`${dentro} de ${esperados.length} dentro`]
    if (fora > 0) partes.push(`${fora} fora`)
    if (ausentes > 0) partes.push(`${ausentes} ausente(s)`)
    if (naoCalculados > 0) partes.push(`${naoCalculados} não calculado(s)`)
    if (unidadesDivergentes > 0) partes.push(`${unidadesDivergentes} com unidade divergente`)
    resumo = partes.join(', ') + '.'
  }

  return {
    itens,
    dentro,
    fora,
    ausentes,
    naoCalculados,
    unidadesDivergentes,
    aprovado,
    resumo,
  }
}
