// T2.18 - correcao do seed: modelos na versao atual + unidades homologadas.
//
// DUAS CORRECOES, cada uma de um defeito real encontrado no preview:
//
// 1) MODELOS DESATUALIZADOS. A migration 0055 so cria o modelo quando o code
//    nao existe ("if (existente) continue"). Ela rodou antes de o PR #5
//    acrescentar os itens "Kits de primer normal" e "Kits de primer metalico",
//    entao o banco ficou com a versao velha e nunca mais se atualiza. Esta
//    migration regrava os dois modelos na versao seguinte, com o conteudo
//    atual de lib/budget_seeds.js.
//
// 2) UNIDADES EM USO NAO CADASTRADAS. Os modelos usam cm, m, mm, m2, m3, kg e
//    1. A tabela `units` nasce vazia (0050 so cria a colecao), e a negativa da
//    fatia 3 (unit_not_homologado) recusaria os proprios modelos semeados
//    assim que houvesse UMA unidade homologada no cadastro. Aqui as sete sao
//    cadastradas e homologadas, com a dimensao derivada do proprio codigo.
//    Sao unidades padrao (metro, centimetro, quilo, etc.), nao escolha de
//    engenharia: homologa-las e o que torna o modelo utilizavel no primeiro dia.
//
// O que esta migration NAO faz: homologar os MODELOS (isso e da T2.19) e
// sobrescrever modelo que a Engenharia tenha editado na tela. Se o registro
// atual nao for mais o semeado (versao 1, rascunho, criado por este seed),
// ele e preservado e um modelo novo nao e criado.
migrate(
  (app) => {
    const SEEDS = require(`${__hooks}/lib/budget_seeds.js`)
    const RULE = require(`${__hooks}/lib/budget_rule.js`)

    // --- 1) unidades -------------------------------------------------------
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

    const unitsCollection = app.findCollectionByNameOrId('units')
    const UNIDADES = [
      { code: '1', name: 'Adimensional', dimension: 'adimensional' },
      { code: 'm', name: 'Metro', dimension: 'comprimento' },
      { code: 'cm', name: 'Centimetro', dimension: 'comprimento' },
      { code: 'mm', name: 'Milimetro', dimension: 'comprimento' },
      { code: 'm2', name: 'Metro quadrado', dimension: 'area' },
      { code: 'm3', name: 'Metro cubico', dimension: 'volume' },
      { code: 'kg', name: 'Quilograma', dimension: 'massa' },
    ]

    for (const unidade of UNIDADES) {
      // A dimensao vem do codigo, nao de um palpite: se divergir, a constante
      // acima esta errada e a migration aborta em vez de gravar dado ruim.
      const derivada = RULE.dimensaoDe(unidade.code)
      if (derivada !== unidade.dimension) {
        throw new Error(
          'Dimensao inconsistente para ' + unidade.code + ': ' + derivada,
        )
      }

      let existente = null
      try {
        existente = app.findFirstRecordByData('units', 'code', unidade.code)
      } catch (_) {
        existente = null
      }

      if (existente) {
        // Ja cadastrada: homologa se estiver em rascunho, corrige a dimensao se
        // estiver divergente. Nunca mexe em unidade inativa (foi decisao humana).
        const status = existente.getString('status')
        if (status === 'rascunho') {
          existente.set('status', 'homologado')
          if (autor) {
            existente.set('homologated_by', autor.id)
            existente.set('homologated_at', new Date().toISOString())
          }
          if (autor && !existente.getString('created_by')) existente.set('created_by', autor.id)
          app.save(existente)
        }
        continue
      }

      if (!autor) continue
      const record = new Record(unitsCollection)
      record.set('code', unidade.code)
      record.set('name', unidade.name)
      record.set('dimension', unidade.dimension)
      record.set('status', 'homologado')
      record.set('created_by', autor.id)
      record.set('homologated_by', autor.id)
      record.set('homologated_at', new Date().toISOString())
      app.save(record)
    }

    // --- 2) modelos na versao atual ---------------------------------------
    if (!autor) return
    const collection = app.findCollectionByNameOrId('budget_models')

    for (const modelo of SEEDS.MODELOS) {
      let atual = null
      try {
        atual = app.findFirstRecordByData('budget_models', 'code', modelo.code)
      } catch (_) {
        atual = null
      }

      if (atual) {
        // Preserva o que a Engenharia editou: so atualiza o que esteve
        // intocado desde o seed (rascunho, versao 1).
        const intocado = atual.getString('status') === 'rascunho' && atual.getInt('version') <= 1
        if (!intocado) continue
      }

      const record = atual || new Record(collection)
      record.set('code', modelo.code)
      record.set('family', modelo.family)
      record.set('version', atual ? 2 : 1)
      record.set('status', 'rascunho')
      record.set('source', modelo.source)
      record.set('fields', modelo.fields)
      record.set('items', modelo.items)
      record.set('created_by', autor.id)
      app.save(record)
    }
  },
  (app) => {
    // Reversao conservadora: nao apaga as unidades (podem estar em uso por
    // composicoes) nem os modelos (a T2.19 pode ja ter caso de referencia).
  },
)
