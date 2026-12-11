// T2.35 - SEGUNDA COMPOSICAO COM RECURSO REPETIDO (SPEC-2-005; UX-005-SINT-05).
//
// POR QUE ESTA MIGRATION EXISTE
// O cenario SINT-05 pede "pelo menos duas composicoes com recurso repetido" para
// provar a CONSOLIDACAO: o mesmo recurso somando entre duas parcelas. A fixture
// de prova (`prova interna`) tem UMA composicao, e o `DEMO-T26-CALCULO` da 0070
// e da familia `demo-t26`, com outro recurso. Sem uma segunda composicao na
// MESMA familia e usando o MESMO recurso, a soma exata nao tem como ser
// exercitada por quem faz o teste humano - e o SINT-05 nao fecha.
//
// O QUE ELA CRIA
// `DEMO-T26-CALCULO-B`: mesma familia e MESMO recurso (`R-AREIA`, kg), com
// coeficiente diferente de proposito (2.25 contra 1.5). Assim a consolidacao
// tem o que somar e o resultado e conferivel de cabeca:
//
//   COMP A: 1000 m2 x 1.5  = 1500 kg
//   COMP B: 1000 m2 x 2.25 = 2250 kg
//   TOTAL :                  3750 kg   (uma linha, recurso R-AREIA)
//
// Se a tela mostrasse duas linhas de R-AREIA, ou 1500, ou 2250, a prova falha.
//
// POR QUE COEFICIENTE DIFERENTE, E NAO O MESMO
// Com coeficientes iguais, somar 1500 + 1500 = 3000 tambem estaria "certo" e um
// defeito que pegasse so UMA das parcelas (devolvesse 1500) seria indistinguivel
// de um empate. Coeficientes diferentes fazem cada parcela unica: 1500, 2250 e
// 3750 sao todos numeros distintos, entao o valor errado denuncia QUAL defeito
// aconteceu.
//
// ESCOPO: massa de PROVA, identificada como tal (`source` e `fixture_ref`
// dizem isso em texto). Nao substitui a composicao real `COMP-TESTE-01`, nao
// toca nela e nao altera nenhum dado de oportunidade.
//
// REMOCAO: a reversao apaga esta composicao e o item de catalogo dela. Nada mais.
migrate(
  (app) => {
    // Autor: o ambiente tem um usuario por papel; created_by/owner_id sao
    // obrigatorios (achado de 02/12/2026).
    let autor = null
    const candidatos = ['admin', 'engenharia', 'gestao', 'comercial']
    for (let i = 0; i < candidatos.length && !autor; i++) {
      try {
        autor = app.findFirstRecordByData('users', 'role', candidatos[i])
      } catch (_) {
        autor = null
      }
    }
    if (!autor) {
      const qualquer = app.findRecordsByFilter('users', '', 'created', 1, 0)
      autor = qualquer.length > 0 ? qualquer[0] : null
    }
    if (!autor) return

    const CODIGO = 'DEMO-T26-CALCULO-B'
    const NOME_ITEM = 'DEMO-T26-B item da composicao de consolidacao'

    let existente = null
    try {
      existente = app.findFirstRecordByData('composition_versions', 'code', CODIGO)
    } catch (_) {
      existente = null
    }
    if (existente) return

    let item = null
    try {
      item = app.findFirstRecordByData('catalog_items', 'name', NOME_ITEM)
    } catch (_) {
      item = null
    }
    if (!item) {
      const catalogo = app.findCollectionByNameOrId('catalog_items')
      const novo = new Record(catalogo)
      novo.set('name', NOME_ITEM)
      novo.set('family', 'demo-t26')
      novo.set(
        'description',
        'Segunda composicao da familia demo-t26, com o MESMO recurso da DEMO-T26-CALCULO (R-AREIA). Existe para provar a consolidacao do SINT-05 (T2.35).',
      )
      novo.set('item_type', 'servico')
      novo.set('unit', 'm2')
      novo.set('status', 'homologado')
      novo.set('source', 'DEMO-T26-B - massa de prova da consolidacao (T2.35)')
      novo.set('valid_from', '2026-01-01 00:00:00.000Z')
      novo.set('valid_until', '2027-12-31 00:00:00.000Z')
      novo.set('created_by', autor.id)
      app.save(novo)
      item = novo
    }

    // Mesmo formato de AST da 0070: {type, operands}, literal com unidade.
    // Coeficiente 2.25 (a outra composicao usa 1.5).
    const ast = {
      type: 'mul',
      operands: [
        { type: 'input', name: 'area' },
        { type: 'literal', value: '2.25', unit: '1' },
      ],
    }
    const inputs = [{ name: 'area', unit: 'm2', required: true, min: '', max: '' }]
    // MESMO id de recurso da DEMO-T26-CALCULO: e o ponto do cenario.
    const resources = [{ id: 'R-AREIA', unit: 'kg', coefficient: '2.25', source: 'demonstracao' }]

    const colecao = app.findCollectionByNameOrId('composition_versions')
    const nova = new Record(colecao)
    nova.set('catalog_item_id', item.id)
    nova.set('code', CODIGO)
    nova.set('family', 'demo-t26')
    nova.set('version', 1)
    nova.set('status', 'homologado')
    nova.set('output_unit', 'm2')
    nova.set('inputs', JSON.stringify(inputs))
    nova.set('resources', JSON.stringify(resources))
    nova.set('formula_ast', JSON.stringify(ast))
    nova.set('source', 'DEMO-T26-B - massa de prova da consolidacao (T2.35)')
    nova.set('valid_from', '2026-01-01 00:00:00.000Z')
    nova.set('valid_until', '2027-12-31 00:00:00.000Z')
    nova.set('owner_id', autor.id)
    nova.set('fixture_ref', 'DEMO-T26-CALCULO-B')
    nova.set('precision', '2')
    nova.set('rounding', 'half-up')
    nova.set('tolerance', '0')
    nova.set('created_by', autor.id)
    nova.set('homologated_by', autor.id)
    nova.set('homologated_at', new Date().toISOString())
    app.save(nova)
  },
  (app) => {
    // Reversao: apaga SO a segunda composicao e o item dela.
    try {
      const c = app.findFirstRecordByData('composition_versions', 'code', 'DEMO-T26-CALCULO-B')
      app.delete(c)
    } catch (_) {
      // ausente
    }
    try {
      const i = app.findFirstRecordByData(
        'catalog_items',
        'name',
        'DEMO-T26-B item da composicao de consolidacao',
      )
      app.delete(i)
    } catch (_) {
      // ausente
    }
  },
)
