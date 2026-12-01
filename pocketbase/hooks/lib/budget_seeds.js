// T2.18 (fatia 2) - modelos de orcamento das familias, derivados da planilha
// real da Mercogeo (NR2026XXX - GEOTECNIA - 2027 CBS, aba ORCAMENTARIA).
//
// Fonte de cada regra (celulas da aba ORCAMENTARIA):
//   V2  nivelamento   = ROUNDUP(J3*(J4/100)*75/450, 0)
//   V6  estacas       = ROUNDUP((J7*J8)/36, 0)
//   S10 batidas       = ROUNDDOWN((SQRT(J9)/1.5),0)^2
//   T10               = S10*50
//   V10 solucao       = ROUNDUP(((T10/4600)/10)*J10, 0)
//   V15 poliureia kg  = J15*J16*1.1
//   W15 kits          = ROUNDUP(V15/(410-41), 0)
//   V16 primer normal = J17*0.4
//   V17 primer metal. = J18/18
//
// AS UNIDADES CARREGAM A CONVERSAO. O motor (T2.5) faz analise dimensional e
// NAO converte unidade implicita: por isso a conversao cm->m entra como literal
// com unidade "m/cm" e o rendimento entra com a unidade que o torna correto.
// Ex.: area(m2) x altura_cm(cm) x 0.01(m/cm) x 75(kg/m3) / 450(kg) -> "1".

const GEO_FIELDS = [
  { name: 'area', unit: 'm2', required: true, min: '', max: '' },
  { name: 'altura_cm', unit: 'cm', required: true, min: '', max: '' },
  { name: 'num_estacas', unit: '1', required: false, min: '', max: '' },
  { name: 'prof_estaca', unit: 'm', required: false, min: '', max: '' },
  { name: 'area_batidas', unit: 'm2', required: false, min: '', max: '' },
  { name: 'altura_batidas_cm', unit: 'cm', required: false, min: '', max: '' },
]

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

// V2: kits de nivelamento. area x (altura/100) x 75 kg/m3 / 450 kg por kit.
const NIVELAMENTO = rup(
  op(
    'div',
    op('mul', op('mul', fld('area'), op('mul', fld('altura_cm'), lit('0.01', 'm/cm'))), lit('75', 'kg/m3')),
    lit('450', 'kg'),
  ),
  0,
)

// V6: kits de estaca. (n x prof) / 36 m por kit.
const ESTACAS = rup(op('div', op('mul', fld('num_estacas'), fld('prof_estaca')), lit('36', 'm')), 0)

// S10: batidas = (truncar(raiz(area)/1.5))^2 ; o motor nao tem potencia, entao
// o quadrado e a multiplicacao do valor por ele mesmo.
const RAIZ_BATIDAS = rdown(op('div', { kind: 'sqrt', operand: fld('area_batidas') }, lit('1.5', 'm2')), 0)
const BATIDAS = op('mul', RAIZ_BATIDAS, RAIZ_BATIDAS)

// V10: solucao = truncar? nao: ROUNDUP(((batidas*50)/4600/10)*altura_batidas, 0)
// A planilha nao rastreia unidade nesta conta (batidas x 50 / 4600 / 10 x altura);
// o resultado e uma CONTAGEM. O fator "1/cm" abaixo diz isso explicitamente, em
// vez de fingir que a altura em cm se cancela sozinha.
const SOLUCAO = rup(
  op(
    'mul',
    op(
      'mul',
      op('div', op('div', op('mul', BATIDAS, lit('50', '1')), lit('4600', '1')), lit('10', '1')),
      fld('altura_batidas_cm'),
    ),
    lit('1', '1/cm'),
  ),
  0,
)

const GEO_ITEMS = [
  { label: 'Kits de nivelamento', output_unit: '1', precision: 0, rounding: 'up', rule: NIVELAMENTO },
  { label: 'Kits de estaca', output_unit: '1', precision: 0, rounding: 'up', rule: ESTACAS },
  { label: 'Batidas', output_unit: '1', precision: 0, rounding: 'down', rule: BATIDAS },
  { label: 'Kits de solucao', output_unit: '1', precision: 0, rounding: 'up', rule: SOLUCAO },
  // Caso de referencia da T2.19 (planilha de teste): 1.000 m2 com 10 cm.
  {
    label: 'Furos',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', fld('area'), lit('1.5', 'm2')), 0),
  },
  {
    label: 'Injecao',
    output_unit: 'm3',
    precision: 2,
    rounding: 'half-up',
    rule: op('mul', fld('area'), op('mul', fld('altura_cm'), lit('0.01', 'm/cm'))),
  },
  {
    label: 'Fechamentos de furo',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', fld('area'), lit('1.5', 'm2')), 0),
  },
  { label: 'Limpeza', output_unit: 'm2', precision: 2, rounding: 'half-up', rule: fld('area') },
]

const POLI_FIELDS = [
  { name: 'area', unit: 'm2', required: true, min: '', max: '' },
  { name: 'espessura_mm', unit: 'mm', required: true, min: '', max: '' },
  { name: 'area_primer_normal', unit: 'm2', required: false, min: '', max: '' },
  { name: 'area_primer_metalico', unit: 'm2', required: false, min: '', max: '' },
]

// V15: kg de poliureia = area x espessura(mm) x 1.1 kg/(m2.mm)
const POLI_KG = op(
  'mul',
  op('mul', fld('area'), fld('espessura_mm')),
  lit('1.1', 'kg/m2.mm'),
)

const POLI_ITEMS = [
  { label: 'Poliureia (kg)', output_unit: 'kg', precision: 2, rounding: 'half-up', rule: POLI_KG },
  {
    // W15: ROUNDUP(kg / (410-41) kg por kit)
    label: 'Kits de poliureia',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(op('div', POLI_KG, lit('369', 'kg')), 0),
  },
  {
    // V16: primer normal = area x 0.4 kg/m2
    label: 'Primer normal (kg)',
    output_unit: 'kg',
    precision: 2,
    rounding: 'half-up',
    rule: op('mul', fld('area_primer_normal'), lit('0.4', 'kg/m2')),
  },
  {
    // W16: ROUNDUP(kg de primer normal / (balde 10 kg + lata 5 kg)).
    // Conferido na proposta Blue Tree: 79,6 kg -> 6 kits.
    label: 'Kits de primer normal',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(
      op(
        'div',
        op('mul', fld('area_primer_normal'), lit('0.4', 'kg/m2')),
        lit('15', 'kg'),
      ),
      0,
    ),
  },
  {
    // V17: primer metalico = area / 18 m2/kg
    label: 'Primer metalico (kg)',
    output_unit: 'kg',
    precision: 2,
    rounding: 'half-up',
    rule: op('div', fld('area_primer_metalico'), lit('18', 'm2/kg')),
  },
  {
    // W17: ROUNDUP(kg / (5,4 kg lado A + 0,76 kg lado B)). Zero da zero kit.
    label: 'Kits de primer metalico',
    output_unit: '1',
    precision: 0,
    rounding: 'up',
    rule: rup(
      op(
        'div',
        op('div', fld('area_primer_metalico'), lit('18', 'm2/kg')),
        lit('6.16', 'kg'),
      ),
      0,
    ),
  },
]

const MODELOS = [
  {
    code: 'geotecnia',
    family: 'geotecnia',
    source: 'Planilha NR2026XXX - GEOTECNIA - 2027 CBS (aba ORCAMENTARIA, colunas J e V)',
    fields: GEO_FIELDS,
    items: GEO_ITEMS,
  },
  {
    code: 'poliureia',
    family: 'poliureia',
    source: 'Planilha NR2026XXX - GEOTECNIA - 2027 CBS (aba ORCAMENTARIA, colunas J e V)',
    fields: POLI_FIELDS,
    items: POLI_ITEMS,
  },
]

module.exports = { MODELOS: MODELOS, GEO_FIELDS: GEO_FIELDS, POLI_FIELDS: POLI_FIELDS }
