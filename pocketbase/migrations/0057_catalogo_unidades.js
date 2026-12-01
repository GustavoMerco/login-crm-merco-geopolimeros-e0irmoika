// T2.18 - cadastro tecnico completo de unidades.
//
// A 0056 homologou as 7 unidades que os modelos semeados usam. Esta migration
// completa o cadastro com o resto do vocabulario que as planilhas da Mercogeo
// operam, para a Engenharia nao comecar com um cadastro pela metade:
//   area (m2, cm2, mm2) · volume (m3, l, ml) · massa (kg, g, t)
//   massa/area (kg/m2) · massa/volume (kg/m3) · comprimento (m, cm, mm, km)
//   tempo (h, dia) · adimensional e contagem (1, un, und, unid, pc)
//
// A dimensao de cada unidade e DERIVADA DO PROPRIO CODIGO por
// lib/budget_rule.js::dimensaoDe(). Se a constante abaixo divergir do codigo, a
// migration ABORTA: e melhor falhar alto do que gravar unidade classificada
// errado, porque a negativa de dimensao (fatia 3) usa exatamente essa tabela.
//
// Regras de convivencia com o que ja existe:
//   - nao existe        -> cria homologada
//   - existe 'rascunho' -> homologa
//   - existe 'inativo'  -> NAO toca (foi decisao humana) e nao recria
//   - existe 'homologado' -> NAO toca (pode ter sido ajustada na tela)
//
// Idempotente: rodar duas vezes nao muda nada.
migrate(
  (app) => {
    const RULE = require(`${__hooks}/lib/budget_rule.js`)
    const unitsCollection = app.findCollectionByNameOrId('units')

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

    const CATALOGO = [
      { code: '1', name: 'Adimensional' },
      { code: 'un', name: 'Unidade (contagem)' },
      { code: 'und', name: 'Unidade (contagem)' },
      { code: 'unid', name: 'Unidade (contagem)' },
      { code: 'pc', name: 'Peca (contagem)' },
      { code: 'm', name: 'Metro' },
      { code: 'cm', name: 'Centimetro' },
      { code: 'mm', name: 'Milimetro' },
      { code: 'km', name: 'Quilometro' },
      { code: 'm2', name: 'Metro quadrado' },
      { code: 'cm2', name: 'Centimetro quadrado' },
      { code: 'mm2', name: 'Milimetro quadrado' },
      { code: 'm3', name: 'Metro cubico' },
      { code: 'l', name: 'Litro' },
      { code: 'ml', name: 'Mililitro' },
      { code: 'kg', name: 'Quilograma' },
      { code: 'g', name: 'Grama' },
      { code: 't', name: 'Tonelada' },
      { code: 'kg/m2', name: 'Quilograma por metro quadrado' },
      { code: 'kg/m3', name: 'Quilograma por metro cubico' },
      { code: 'h', name: 'Hora' },
      { code: 'dia', name: 'Dia' },
    ]

    let criadas = 0
    let homologadas = 0

    for (const unidade of CATALOGO) {
      const dimensao = RULE.dimensaoDe(unidade.code)
      if (!dimensao) {
        throw new Error(
          'Unidade ' + unidade.code + ' nao tem dimensao derivavel do codigo; ' +
            'corrija dimensaoDe() antes de cadastra-la.',
        )
      }

      let existente = null
      try {
        existente = app.findFirstRecordByData('units', 'code', unidade.code)
      } catch (_) {
        existente = null
      }

      if (existente) {
        if (existente.getString('status') === 'rascunho') {
          existente.set('status', 'homologado')
          existente.set('dimension', dimensao)
          existente.set('homologated_by', autor.id)
          existente.set('homologated_at', new Date().toISOString())
          app.save(existente)
          homologadas++
        }
        continue
      }

      const record = new Record(unitsCollection)
      record.set('code', unidade.code)
      record.set('name', unidade.name)
      record.set('dimension', dimensao)
      record.set('status', 'homologado')
      record.set('created_by', autor.id)
      record.set('homologated_by', autor.id)
      record.set('homologated_at', new Date().toISOString())
      app.save(record)
      criadas++
    }

    console.log(
      'T2.18 unidades: ' + criadas + ' criadas, ' + homologadas + ' homologadas.',
    )
  },
  (app) => {
    // Reversao conservadora: as unidades podem estar em uso por composicoes e
    // modelos. Desfazer apagaria dado referenciado; fica a cargo de quem for
    // reverter, unidade por unidade.
  },
)
