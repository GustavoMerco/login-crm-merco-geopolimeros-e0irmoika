// T2.18 (fatia 2) - modelos de orcamento das familias, derivados da planilha
// real da Mercogeo (NR2026XXX - GEOTECNIA - 2027 CBS, aba ORCAMENTARIA).
//
// Fonte de cada regra (celulas da aba ORCAMENTARIA):
//   V2  nivelamento   = ROUNDUP(J3*(J4/100)*75/450, 0)
//   V6  estacas       = ROUNDUP((J7*J8)/36, 0)
//   S10 batidas       = ROUNDDOWN((SQRT(J9)/1.5),0)^2
//   T10               = S10*50
//   V10 preenchimento = ROUNDUP(((T10/4600)/10)*J10, 0)
//   V15 poliureia kg  = J15*J16*1.1
//   W15 tambores      = ROUNDUP(V15/375, 0)
//   V16 primer normal = J17*0.4
//   V17 primer metal. = J18/18
//
// AS UNIDADES CARREGAM A CONVERSAO. O motor (T2.5) faz analise dimensional e
// NAO converte unidade implicita: por isso a conversao cm->m entra como literal
// com unidade "m/cm" e o rendimento entra com a unidade que o torna correto.
// Ex.: area(m2) x altura_cm(cm) x 0.01(m/cm) x 75(kg/m3) / 450(kg) -> "1".
//
// ---------------------------------------------------------------------------
// REVISAO DE 10/12/2026 (decisoes do Paulo na T2.28)
//
// 1) OS DOIS BLOCOS TEM KITS DE PESOS DIFERENTES:
//      BLOCO A geotecnia  = kit de 450 kg  (POL 200 + ISO 250, PRODUTOS!G10+G11)
//      BLOCO B poliureia  = tambor de 416 kg (220 + 196, PRODUTOS!G21+G22)
//    Nenhuma conta de geotecnia usa 416; nenhuma de poliureia usa 450.
//
// 2) O DIVISOR DO TAMBOR DE POLIUREIA SAIU DE 369 PARA 375.
//    O "410" da planilha era aproximacao do kit real de 416 kg:
//      416 x 10% = 41,6 -> truncado 41 -> 416 - 41 = 375 kg uteis
//    A planilha fazia 410 - 41 = 369, 6 kg a menos por tambor: em 124 de 495
//    combinacoes de area x espessura comprava um tambor a mais.
//
// 3) AS TRES COMPOSICOES DO BLOCO A SAO INDEPENDENTES.
//    O J11 da planilha soma V2+V6+V10, mas numa proposta real pode existir so
//    estaca, so preenchimento, so nivelamento, ou duas delas. Por isso cada uma
//    e um MODELO proprio, com as SUAS entradas obrigatorias: nao existe mais um
//    "modelo geotecnia" unico com seis campos onde um obrigatorio derruba os
//    outros. O J11 nao e um item do sistema - e a soma que o orcamento faz
//    quando as tres entram na mesma proposta.
// ---------------------------------------------------------------------------

const lit = (value, unit) => ({ kind: 'number', value: value, unit: unit })
const fld = (name) => ({ kind: 'field', field: name })
const op = (o, left, right) => ({ kind: 'op', op: o, left: left, right: right })
const rup = (operand, places) => ({
  kind: 'round',
  op: 'roundUp',
  places: places === undefined ? '0' : String(places),
  operand: operand,
})
const rdown = (operand, places) => ({
  kind: 'round',
  op: 'roundDown',
  places: places === undefined ? '0' : String(places),
  operand: operand,
})

// ===========================================================================
// BLOCO A - GEOTECNIA (kit de 450 kg)
// ===========================================================================

// --- A1: NIVELAMENTO (V2) --------------------------------------------------
// area x (altura/100) x 75 kg/m3 / 450 kg por kit
const NIVELAMENTO_FIELDS = [
  { name: 'area', unit: 'm2', required: true, min: '1', max: '50000' },
  { name: 'altura_cm', unit: 'cm', required: true, min: '1', max: '100' },
]

const NIVELAMENTO = rup(
  op(
    'div',
    op('mul', op('mul', fld('area'), op('mul', fld('altura_cm'), lit('0.01', 'm/cm'))), lit('75', 'kg/m3')),
    lit('450', 'kg'),
  ),
  0,
)

// --- A2: ESTAQUEAMENTO (V6) -----------------------------------------------
// A planilha faz ROUNDUP((J7*J8)/36): numero de estacas x profundidade. O Paulo
// pediu (10/12) a entrada em METRO LINEAR: assim a estaca de 6 m deixa de
// depender das celulas V7/V8 (que nao existem na planilha) e o calculo nao cai
// em zero silencioso. Matematicamente e a mesma conta: (n x prof) = metros.
const ESTAQUEAMENTO_FIELDS = [
  { name: 'metros_estaca', unit: 'm', required: true, min: '1', max: '10000' },
]

const ESTAQUEAMENTO = rup(op('div', fld('metros_estaca'), lit('36', 'm')), 0)

// --- A3: PREENCHIMENTO (S10/T10/V10) --------------------------------------
// batidas = (truncar(raiz(area)/1.5))^2 ; o motor nao tem potencia, entao o
// quadrado e a multiplicacao do valor por ele mesmo.
const PREENCHIMENTO_FIELDS = [
  { name: 'area', unit: 'm2', required: true, min: '1', max: '50000' },
  { name: 'batidas', unit: '1', required: true, min: '1', max: '20' },
]

const RAIZ_BATIDAS = rdown(op('div', { kind: 'sqrt', operand: fld('area') }, lit('1.5', 'm2')), 0)
const BATIDAS = op('mul', RAIZ_BATIDAS, RAIZ_BATIDAS)

// V10: ROUNDUP(((batidas*50)/4600/10)*n_batidas, 0)
// A planilha nao rastreia unidade nesta conta (batidas x 50 / 4600 / 10 x
// contagem); o resultado e uma CONTAGEM. O fator "1/1" abaixo diz isso, em vez
// de fingir que uma altura em cm se cancela sozinha.
const PREENCHIMENTO = rup(
  op(
    'mul',
    op('div', op('div', op('mul', BATIDAS, lit('50', '1')), lit('4600', '1')), lit('10', '1')),
    fld('batidas'),
  ),
  0,
)

const GEOTECNIA_ITENS = [
  {
    code: 'geotecnia-nivelamento',
    label: 'Kits de nivelamento',
    source_cell: 'V2',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: NIVELAMENTO,
  },
  {
    code: 'geotecnia-estaqueamento',
    label: 'Kits de estaca',
    source_cell: 'V6',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: ESTAQUEAMENTO,
  },
  {
    code: 'geotecnia-preenchimento',
    label: 'Kits de preenchimento',
    source_cell: 'V10',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: PREENCHIMENTO,
  },
]

// ===========================================================================
// BLOCO B - POLIUREIA (tambor de 416 kg, 375 uteis)
// ===========================================================================

const POLI_FIELDS = [
  { name: 'area', unit: 'm2', required: true, min: '1', max: '50000' },
  { name: 'espessura_mm', unit: 'mm', required: true, min: '0.5', max: '10' },
  { name: 'area_primer_normal', unit: 'm2', required: false, min: '0', max: '50000' },
  { name: 'area_primer_metalico', unit: 'm2', required: false, min: '0', max: '50000' },
]

// V15: kg de poliureia = area x espessura(mm) x 1.1 kg/(m2.mm)
const POLI_KG = op('mul', op('mul', fld('area'), fld('espessura_mm')), lit('1.1', 'kg/m2.mm'))

const POLI_ITEMS = [
  { label: 'Poliureia (kg)', source_cell: 'V15', output_unit: 'kg', precision: 2, rounding: 'half-up', rule: POLI_KG },
  {
    // W15: ROUNDUP(kg / 375 kg uteis por tambor). 416 comprados - 41 de perda.
    label: 'Tambores de poliureia',
    source_cell: 'W15',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', POLI_KG, lit('375', 'kg')), 0),
  },
  {
    // V16: primer normal = area x 0.4 kg/m2
    label: 'Primer normal (kg)',
    source_cell: 'V16',
    output_unit: 'kg',
    precision: 2,
    rounding: 'half-up',
    rule: op('mul', fld('area_primer_normal'), lit('0.4', 'kg/m2')),
  },
  {
    // W16: ROUNDUP(kg de primer normal / (balde 10 kg + lata 5 kg)).
    label: 'Embalagens de primer normal',
    source_cell: 'W16',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', op('mul', fld('area_primer_normal'), lit('0.4', 'kg/m2')), lit('15', 'kg')), 0),
  },
  {
    // V17: primer metalico = area / 18 m2/kg
    label: 'Primer metalico (kg)',
    source_cell: 'V17',
    output_unit: 'kg',
    precision: 2,
    rounding: 'half-up',
    rule: op('div', fld('area_primer_metalico'), lit('18', 'm2/kg')),
  },
  {
    // W17: ROUNDUP(kg / (5,4 kg lado A + 0,76 kg lado B)). Zero da zero.
    label: 'Embalagens de primer metalico',
    source_cell: 'W17',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', op('div', fld('area_primer_metalico'), lit('18', 'm2/kg')), lit('6.16', 'kg')), 0),
  },
]

// ===========================================================================
// MODELOS
// ===========================================================================

const FONTE = 'Planilha NR2026XXX - GEOTECNIA - 2027 CBS (aba ORCAMENTARIA, colunas J e V)'

// Um modelo por COMPOSICAO do bloco A: o orcamento pode ter so uma delas.
const MODELOS = [
  {
    code: 'geotecnia-nivelamento',
    family: 'geotecnia',
    source: FONTE + ' - celula V2',
    fields: NIVELAMENTO_FIELDS,
    items: [
      {
        code: 'geotecnia-nivelamento',
        label: 'Kits de nivelamento',
        source_cell: 'V2',
        output_unit: '1',
        precision: 0,
        rounding: 'up',
        rule: NIVELAMENTO,
      },
    ],
  },
  {
    code: 'geotecnia-estaqueamento',
    family: 'geotecnia',
    source: FONTE + ' - celula V6',
    fields: ESTAQUEAMENTO_FIELDS,
    items: [
      {
        code: 'geotecnia-estaqueamento',
        label: 'Kits de estaca',
        source_cell: 'V6',
        output_unit: '1',
        precision: 0,
        rounding: 'up',
        rule: ESTAQUEAMENTO,
      },
    ],
  },
  {
    code: 'geotecnia-preenchimento',
    family: 'geotecnia',
    source: FONTE + ' - celulas S10/T10/V10',
    fields: PREENCHIMENTO_FIELDS,
    items: [
      {
        code: 'geotecnia-preenchimento',
        label: 'Kits de preenchimento',
        source_cell: 'V10',
        output_unit: '1',
        precision: 0,
        rounding: 'up',
        rule: PREENCHIMENTO,
      },
    ],
  },
  {
    // O bloco B fica junto num modelo so porque a proposta de impermeabilizacao
    // leva os quatro recursos juntos (poliureia + os dois primers + premera).
    code: 'poliureia',
    family: 'poliureia',
    source: FONTE + ' - celulas V15/W15/V16/W16/V17/W17/W18',
    fields: POLI_FIELDS,
    items: POLI_ITEMS,
  },
]

module.exports = {
  MODELOS: MODELOS,
  NIVELAMENTO_FIELDS: NIVELAMENTO_FIELDS,
  ESTAQUEAMENTO_FIELDS: ESTAQUEAMENTO_FIELDS,
  PREENCHIMENTO_FIELDS: PREENCHIMENTO_FIELDS,
  POLI_FIELDS: POLI_FIELDS,
}
