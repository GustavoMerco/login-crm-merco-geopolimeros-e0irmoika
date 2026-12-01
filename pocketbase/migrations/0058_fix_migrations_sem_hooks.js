// T2.18 - FIX: `__hooks` NAO EXISTE EM MIGRATIONS.
//
// Defeito encontrado no preview por outro assistente: as migrations 0055, 0056 e
// 0057 faziam
//     const SEEDS = require(`${__hooks}/lib/budget_seeds.js`)
// e falhavam no pod com `ReferenceError: __hooks is not defined`. `__hooks` so
// existe no contexto dos hooks (JSVM), nao no das migrations. A 0055 do GitHub,
// na verdade, nunca rodou como estava: o modelo que apareceu no preview veio da
// versao inline que foi para o Skip.
//
// Correcao: uma migration nova nao reescreve as anteriores (migration publicada
// nao se edita). Esta aqui consolida o estado final e passa a ser a fonte da
// verdade:
//   - cria os modelos `geotecnia` e `poliureia` com a arvore COMPLETA inline
//     (sem require), na versao que lib/budget_seeds.js produz hoje;
//   - emenda o select `dimension` da colecao `units` para aceitar
//     `massa/volume`, que a 0050 nao previu (sem isso a 0057 nem gravaria
//     `kg/m3`);
//   - e idempotente: registro existente em rascunho e atualizado, homologado ou
//     editado pela tela e preservado.
//
// A arvore inline e um espelho de budget_seeds.js; src/lib/budgetSeed.test.ts e
// src/lib/budgetInlineSeeds.test.ts garantem que os dois nao divergem.
migrate(
  (app) => {
    // --- 1) select `dimension` precisa aceitar massa/volume -----------------
    const units = app.findCollectionByNameOrId('units')
    const campo = units.fields.getByName('dimension')
    if (campo) {
      const valores = campo.values || []
      if (valores.indexOf('massa/volume') === -1) {
        campo.values = valores.concat(['massa/volume'])
        app.save(units)
      }
    }

    // --- 2) modelos, com a arvore de regras inline -------------------------
    let autor = null
    try {
      autor = app.findFirstRecordByData('users', 'role', 'admin')
    } catch (_) {
      autor = null
    }
    if (!autor) {
      const qualquer = app.findRecordsByFilter('users', '', '', 1, 0)
      autor = qualquer.length > 0 ? qualquer[0] : null
    }
    if (!autor) return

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

    const GEO_FIELDS = [
      { name: 'area', unit: 'm2', required: true, min: '', max: '' },
      { name: 'altura_cm', unit: 'cm', required: true, min: '', max: '' },
      { name: 'num_estacas', unit: '1', required: false, min: '', max: '' },
      { name: 'prof_estaca', unit: 'm', required: false, min: '', max: '' },
      { name: 'area_batidas', unit: 'm2', required: false, min: '', max: '' },
      { name: 'altura_batidas_cm', unit: 'cm', required: false, min: '', max: '' },
    ]

    const NIVELAMENTO = rup(
      op(
        'div',
        op(
          'mul',
          op('mul', fld('area'), op('mul', fld('altura_cm'), lit('0.01', 'm/cm'))),
          lit('75', 'kg/m3'),
        ),
        lit('450', 'kg'),
      ),
      0,
    )

    const ESTACAS = rup(
      op('div', op('mul', fld('num_estacas'), fld('prof_estaca')), lit('36', 'm')),
      0,
    )

    const RAIZ_BATIDAS = rdown(
      op('div', { kind: 'sqrt', operand: fld('area_batidas') }, lit('1.5', 'm2')),
      0,
    )
    const BATIDAS = op('mul', RAIZ_BATIDAS, RAIZ_BATIDAS)

    const SOLUCAO = rup(
      op(
        'mul',
        op(
          'mul',
          op(
            'div',
            op('div', op('mul', BATIDAS, lit('50', '1')), lit('4600', '1')),
            lit('10', '1'),
          ),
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

    const POLI_KG = op('mul', op('mul', fld('area'), fld('espessura_mm')), lit('1.1', 'kg/m2.mm'))

    const POLI_ITEMS = [
      { label: 'Poliureia (kg)', output_unit: 'kg', precision: 2, rounding: 'half-up', rule: POLI_KG },
      {
        label: 'Kits de poliureia',
        output_unit: '1',
        precision: 0,
        rounding: 'up',
        rule: rup(op('div', POLI_KG, lit('369', 'kg')), 0),
      },
      {
        label: 'Primer normal (kg)',
        output_unit: 'kg',
        precision: 2,
        rounding: 'half-up',
        rule: op('mul', fld('area_primer_normal'), lit('0.4', 'kg/m2')),
      },
      {
        label: 'Kits de primer normal',
        output_unit: '1',
        precision: 0,
        rounding: 'up',
        rule: rup(
          op('div', op('mul', fld('area_primer_normal'), lit('0.4', 'kg/m2')), lit('15', 'kg')),
          0,
        ),
      },
      {
        label: 'Primer metalico (kg)',
        output_unit: 'kg',
        precision: 2,
        rounding: 'half-up',
        rule: op('div', fld('area_primer_metalico'), lit('18', 'm2/kg')),
      },
      {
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

    const collection = app.findCollectionByNameOrId('budget_models')

    for (const modelo of MODELOS) {
      let atual = null
      try {
        atual = app.findFirstRecordByData('budget_models', 'code', modelo.code)
      } catch (_) {
        atual = null
      }

      if (atual) {
        // Preserva o que a Engenharia editou ou homologou na tela.
        const status = atual.getString('status')
        if (status !== 'rascunho') continue
        atual.set('fields', modelo.fields)
        atual.set('items', modelo.items)
        atual.set('source', modelo.source)
        atual.set('family', modelo.family)
        app.save(atual)
        continue
      }

      const record = new Record(collection)
      record.set('code', modelo.code)
      record.set('family', modelo.family)
      record.set('version', 1)
      record.set('status', 'rascunho')
      record.set('source', modelo.source)
      record.set('fields', modelo.fields)
      record.set('items', modelo.items)
      record.set('created_by', autor.id)
      app.save(record)
    }
  },
  (app) => {
    // Sem reversao destrutiva: modelos e unidades podem estar em uso.
  },
)
