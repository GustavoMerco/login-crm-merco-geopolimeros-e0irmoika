// T2.21 — consolidação de quantitativos (SPEC-2-008, CA-2-14; UX-F2-008).
//
// Soma por `resource_id` + unidade, em DECIMAL EXATO. Nada de float: 0.1 + 0.2
// em double dá 0.30000000000000004 e a planilha do engenheiro diria 0.30.
// A aritmética é feita sobre inteiros escalados (o mesmo caminho da T2.19),
// porque é o único jeito de a soma fechar com o que ele confere à mão.
//
// REGRAS QUE ESTA FUNÇÃO GARANTE (e os testes travam):
//   - recurso repetido entre composições SOMA;
//   - mesmo recurso em UNIDADES DIFERENTES não soma: fica separado com aviso.
//     Somar 1,5 kg com 1,5 m seria erro silencioso e caro (Risco da SPEC-2-008).
//   - toda parcela é rastreável: item -> composição -> passo -> valor;
//   - ausência de quantidade é PENDÊNCIA, nunca zero (a SPEC é explícita);
//   - horas por cargo somam; equipe = ceil(horas / (prazo × jornada)) (C15);
//   - sem custo, sem preço, sem BDI.

export type Parcela = {
  /** Item da solução (1-based, a ordem de execução). */
  item: number
  composition: string
  version: number
  /** Quantidade que multiplicou o coeficiente (o passo que produziu o valor). */
  quantity: string
  quantityUnit: string
  coefficient: string
  /** Valor da parcela, já arredondado na precisão do item. */
  value: string
}

export type RecursoConsolidado = {
  resource_id: string
  unit: string
  /** Soma exata das parcelas DESTA unidade. */
  total: string
  parcelas: Parcela[]
}

export type RecursoDivergente = {
  resource_id: string
  /** Uma entrada por unidade encontrada — nunca somadas entre si. */
  porUnidade: Array<{ unit: string; total: string; items: number[] }>
  aviso: string
}

export type Pendencia = {
  tipo: 'quantidade_ausente' | 'unidade_divergente' | 'coeficiente_invalido'
  item: number
  composition: string
  campo: string
  mensagem: string
}

export type ItemParaConsolidar = {
  order: number
  code: string
  version: number
  /** Quantidade produzida pelo item (saída da composição). Ausente = pendência. */
  quantity?: string | null
  quantity_unit?: string | null
  resources: Array<{ id: string; unit: string; coefficient: string }>
  /** Horas por cargo declaradas na composição (planilha FUNC.), se houver. */
  hours_by_role?: Array<{ role: string; hours: string }> | null
}

export type ConsolidationResult = {
  items: Array<{
    order: number
    code: string
    version: number
    quantity: string
    quantityUnit: string
  }>
  resources: RecursoConsolidado[]
  divergent: RecursoDivergente[]
  pendencias: Pendencia[]
  hours: Array<{ role: string; totalHours: string; items: number[] }>
  team: {
    /** Nulo quando não há prazo/jornada declarados: não se inventa equipe. */
    people: number | null
    totalHours: string
    deadlineDays: number | null
    shiftHours: number | null
    formula: string
  }
  /** Verdade explícita: consolidação não é cálculo aprovado nem custo. */
  noCost: true
  ok: boolean
}

// ---------- decimal exato sobre inteiros ----------

/** Converte "12.345" em inteiro escalado, com a escala junto. Sem float. */
function parseScaled(raw: string): { int: bigint; scale: number } | null {
  const texto = String(raw ?? '').trim().replace(/\s/g, '')
  if (!texto) return null
  // aceita "-", dígitos, ponto ou vírgula decimal
  const normalizado = texto.replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(normalizado)) return null
  const negativo = normalizado.startsWith('-')
  const semSinal = negativo ? normalizado.slice(1) : normalizado
  const [inteiro, fracao = ''] = semSinal.split('.')
  if (fracao.length > 12) return null
  const digits = (inteiro || '0') + fracao
  const valor = BigInt(digits === '' ? '0' : digits)
  return { int: negativo ? -valor : valor, scale: fracao.length }
}

/** Formata inteiro escalado de volta em texto decimal, sem notação científica. */
function formatScaled(int: bigint, scale: number): string {
  if (scale === 0) return int.toString()
  const negativo = int < BigInt(0)
  const abs = negativo ? -int : int
  const digitos = abs.toString().padStart(scale + 1, '0')
  const corte = digitos.length - scale
  const inteiro = digitos.slice(0, corte)
  const fracao = digitos.slice(corte).replace(/0+$/, '')
  const corpo = fracao ? `${inteiro}.${fracao}` : inteiro
  return negativo ? `-${corpo}` : corpo
}

/** Leva dois escalados para a mesma escala (o maior). */
function alinhar(
  a: { int: bigint; scale: number },
  b: { int: bigint; scale: number },
): { a: bigint; b: bigint; scale: number } {
  const escala = Math.max(a.scale, b.scale)
  const subir = (v: { int: bigint; scale: number }) =>
    v.int * BigInt(10) ** BigInt(escala - v.scale)
  return { a: subir(a), b: subir(b), scale: escala }
}

/** Soma exata de duas strings decimais. Lança se alguma não for numérica. */
export function somaDecimal(a: string, b: string): string {
  const pa = parseScaled(a)
  const pb = parseScaled(b)
  if (!pa || !pb) throw new Error('Valor decimal inválido: ' + a + ' / ' + b)
  const { a: ai, b: bi, scale } = alinhar(pa, pb)
  return formatScaled(ai + bi, scale)
}

/** Multiplicação exata de duas strings decimais. */
export function multiplicaDecimal(a: string, b: string): string {
  const pa = parseScaled(a)
  const pb = parseScaled(b)
  if (!pa || !pb) throw new Error('Valor decimal inválido: ' + a + ' / ' + b)
  return formatScaled(pa.int * pb.int, pa.scale + pb.scale)
}

/** Arredonda meio para cima na quantidade de casas pedida. */
export function arredondaDecimal(valor: string, casas: number): string {
  const p = parseScaled(valor)
  if (!p) throw new Error('Valor decimal inválido: ' + valor)
  if (casas === p.scale) return formatScaled(p.int, p.scale)
  if (casas > p.scale) {
    return formatScaled(p.int * BigInt(10) ** BigInt(casas - p.scale), casas)
  }
  const divisor = BigInt(10) ** BigInt(p.scale - casas)
  const sinal = p.int < BigInt(0) ? BigInt(-1) : BigInt(1)
  const abs = p.int < BigInt(0) ? -p.int : p.int
  const quociente = abs / divisor
  const resto = abs % divisor
  const subiu = resto * BigInt(2) >= divisor ? BigInt(1) : BigInt(0)
  return formatScaled(sinal * (quociente + subiu), casas)
}

// ---------- consolidação ----------

const PADRAO_CASAS = 2

/**
 * Consolida os itens da solução.
 *
 * `quantities` são as quantidades produzidas por item (o resultado de cada
 * composição). Enquanto a T2.6 não calcula no servidor, elas chegam prontas —
 * mas a regra de soma e rastreabilidade é a mesma, e é ela que vale.
 */
export function consolidar(entrada: {
  items: ItemParaConsolidar[]
  deadlineDays?: number | null
  shiftHours?: number | null
  casas?: number
}): ConsolidationResult {
  const casas = entrada.casas ?? PADRAO_CASAS
  const pendencias: Pendencia[] = []
  const itensConsolidados: ConsolidationResult['items'] = []

  // recurso -> unidade -> parcelas
  const porRecurso = new Map<string, Map<string, { parcelas: Parcela[]; total: string }>>()
  const horasPorCargo = new Map<string, { total: string; items: number[] }>()

  for (const item of entrada.items) {
    const quantidadeBruta = item.quantity === null || item.quantity === undefined ? '' : String(item.quantity).trim()

    // ausência é PENDÊNCIA, não zero: zero inventaria um quantitativo que
    // ninguém mediu, e a proposta sairia com menos material do que o real.
    if (quantidadeBruta === '') {
      pendencias.push({
        tipo: 'quantidade_ausente',
        item: item.order,
        composition: item.code,
        campo: 'quantity',
        mensagem: `O item ${item.order} (${item.code} v${item.version}) ainda não tem quantidade. Informe a quantidade produzida para consolidar.`,
      })
      continue
    }

    const quantidade = parseScaled(quantidadeBruta)
    if (!quantidade) {
      pendencias.push({
        tipo: 'quantidade_ausente',
        item: item.order,
        composition: item.code,
        campo: 'quantity',
        mensagem: `A quantidade do item ${item.order} (${item.code}) não é um número válido.`,
      })
      continue
    }

    itensConsolidados.push({
      order: item.order,
      code: item.code,
      version: item.version,
      quantity: formatScaled(quantidade.int, quantidade.scale),
      quantityUnit: item.quantity_unit ?? '',
    })

    // recursos: cada um multiplica o coeficiente pela quantidade do item
    for (const recurso of item.resources) {
      const coeficiente = parseScaled(recurso.coefficient)
      if (!coeficiente) {
        pendencias.push({
          tipo: 'coeficiente_invalido',
          item: item.order,
          composition: item.code,
          campo: 'resources.coefficient',
          mensagem: `O coeficiente do recurso ${recurso.id} no item ${item.order} não é numérico.`,
        })
        continue
      }

      const valorBruto = formatScaled(
        quantidade.int * coeficiente.int,
        quantidade.scale + coeficiente.scale,
      )
      const valor = arredondaDecimal(valorBruto, casas)

      const parcela: Parcela = {
        item: item.order,
        composition: item.code,
        version: item.version,
        quantity: formatScaled(quantidade.int, quantidade.scale),
        quantityUnit: item.quantity_unit ?? '',
        coefficient: formatScaled(coeficiente.int, coeficiente.scale),
        value: valor,
      }

      let porUnidade = porRecurso.get(recurso.id)
      if (!porUnidade) {
        porUnidade = new Map()
        porRecurso.set(recurso.id, porUnidade)
      }
      const chaveUnidade = recurso.unit
      const existente = porUnidade.get(chaveUnidade)
      if (existente) {
        existente.total = somaDecimal(existente.total, valor)
        existente.parcelas.push(parcela)
      } else {
        porUnidade.set(chaveUnidade, { parcelas: [parcela], total: valor })
      }
    }

    // horas por cargo (planilha FUNC.): somam por cargo, não por composição
    for (const hora of item.hours_by_role ?? []) {
      const valorHoras = parseScaled(hora.hours)
      if (!valorHoras) continue
      const atual = horasPorCargo.get(hora.role)
      if (atual) {
        atual.total = somaDecimal(atual.total, hora.hours)
        if (atual.items.indexOf(item.order) < 0) atual.items.push(item.order)
      } else {
        horasPorCargo.set(hora.role, { total: formatScaled(valorHoras.int, valorHoras.scale), items: [item.order] })
      }
    }
  }

  // separa o que somou do que divergiu (mesmo recurso, unidades diferentes)
  const resources: RecursoConsolidado[] = []
  const divergent: RecursoDivergente[] = []

  for (const [resourceId, porUnidade] of porRecurso) {
    if (porUnidade.size === 1) {
      const [unidade, dados] = [...porUnidade.entries()][0]
      resources.push({
        resource_id: resourceId,
        unit: unidade,
        total: dados.total,
        parcelas: dados.parcelas,
      })
    } else {
      // NÃO somar unidades diferentes: 1,5 kg + 1,5 m = nada.
      const unidades = [...porUnidade.entries()].map(([unit, dados]) => ({
        unit,
        total: dados.total,
        items: dados.parcelas.map((p) => p.item),
      }))
      divergent.push({
        resource_id: resourceId,
        porUnidade: unidades,
        aviso: `O recurso ${resourceId} aparece em ${unidades.length} unidades diferentes (${unidades
          .map((u) => u.unit)
          .join(', ')}). Ficou separado por unidade: somar unidades diferentes inventaria um número que não existe.`,
      })
      pendencias.push({
        tipo: 'unidade_divergente',
        item: 0,
        composition: '',
        campo: 'resources.unit',
        mensagem: `O recurso ${resourceId} tem unidades diferentes entre os itens. Ajuste o contrato da composição em nova versão.`,
      })
    }
  }

  // ordem estável: por recurso, para a tela não dançar entre recálculos
  resources.sort((a, b) => a.resource_id.localeCompare(b.resource_id))
  divergent.sort((a, b) => a.resource_id.localeCompare(b.resource_id))

  const hours = [...horasPorCargo.entries()]
    .map(([role, dados]) => ({ role, totalHours: dados.total, items: dados.items }))
    .sort((a, b) => a.role.localeCompare(b.role))

  // equipe (C15): pessoas = ceil(horas / (prazo × jornada)). Sem prazo ou sem
  // jornada não existe número: null e a fórmula à mostra, nunca um chute.
  let totalHoras = '0'
  for (const h of hours) totalHoras = somaDecimal(totalHoras, h.totalHours)

  const prazo = entrada.deadlineDays ?? null
  const jornada = entrada.shiftHours ?? null
  let pessoas: number | null = null
  let formula = 'Informe o prazo (dias) e a jornada (horas/dia) para calcular a equipe.'

  if (prazo !== null && jornada !== null && prazo > 0 && jornada > 0) {
    // pessoas = ceil(horas ÷ (prazo × jornada)).
    // Tudo em milésimos inteiros: horas escaladas e jornada × 1000. Float aqui
    // arredondaria para baixo em 2,9999 e a equipe sairia com 2 em vez de 3 —
    // num prazo apertado isso vira atraso real.
    const horas = parseScaled(totalHoras)
    if (horas) {
      const MIL = BigInt(1000)
      // horas em milésimos
      const horasMil =
        horas.scale <= 3
          ? horas.int * BigInt(10) ** BigInt(3 - horas.scale)
          : horas.int / BigInt(10) ** BigInt(horas.scale - 3)
      const jornadaMil = BigInt(Math.round(jornada * 1000))
      const capacidadeMil = BigInt(prazo) * jornadaMil
      if (capacidadeMil > BigInt(0)) {
        const inteiro = horasMil / capacidadeMil
        const resto = horasMil % capacidadeMil
        const paraCima = resto > BigInt(0) ? BigInt(1) : BigInt(0)
        pessoas = Number(inteiro + paraCima)
        formula = `pessoas = ceil(${totalHoras} h ÷ (${prazo} dias × ${jornada} h/dia)) = ${pessoas}`
      }
    }
  }

  return {
    items: itensConsolidados,
    resources,
    divergent,
    pendencias,
    hours,
    team: {
      people: pessoas,
      totalHours: totalHoras,
      deadlineDays: prazo,
      shiftHours: jornada,
      formula,
    },
    noCost: true,
    ok: pendencias.length === 0,
  }
}
