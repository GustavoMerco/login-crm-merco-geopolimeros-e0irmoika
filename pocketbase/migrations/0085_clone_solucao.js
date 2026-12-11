// T2.10 - CLONAR PARA NOVO RASCUNHO (SPEC-2-004; CA-2-08).
//
// POR QUE O CLONE EXISTE
// A T2.9 fez o congelamento valer: o documento nao muda mais. Mas a vida muda -
// o cliente pede ajuste, uma composicao e homologada numa v2, um prazo vence.
// Sem clone, a unica saida seria descongelar, e isso apagaria a prova do que foi
// aprovado. Com clone, o congelado fica intacto e o novo nasce ao lado.
//
// O QUE O CLONE **NAO** HERDA (CA-2-08), e por que cada um importa:
//   - confirmed_at / confirmed_by / confirm_reason -> a assinatura e de quem
//     confirmou AQUELE conteudo, naquele dia. Herdar seria reaproveitar a
//     assinatura de ontem para o conteudo de hoje.
//   - confirm_version -> volta a 0. Se viesse com a versao do original, uma tela
//     antiga passaria a ser "valida" para o clone.
//   - confirm_memory -> e a memoria do calculo do ORIGINAL. O clone precisa ser
//     recalculado; carregar a memoria alheia faria a confirmacao parecer feita.
//   - frozen_at/by/version/snapshot -> clone nao nasce congelado. Congelado e o
//     resultado de uma decisao, nao um ponto de partida.
//
// O QUE ELE COPIA: os itens da solucao e o snapshot das composicoes. E o conteudo
// tecnico que continuou valendo - o que muda e a assinatura, nao a engenharia.
//
// `clone_key` E UNICO: o REG-P2-004 exige "unico clone" e 409 para payload
// divergente na mesma chave. Um indice unico na colecao e o que transforma boa
// intencao em garantia - sem ele, duas requisicoes simultaneas criariam dois.
migrate(
  (app) => {
    const runs = app.findCollectionByNameOrId('dimensioning_runs')

    const jaTem = (nome) => {
      try {
        return !!runs.fields.getByName(nome)
      } catch (_) {
        return false
      }
    }

    if (!jaTem('cloned_from')) {
      runs.fields.add(
        new RelationField({
          name: 'cloned_from',
          collectionId: runs.id,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
    }
    if (!jaTem('cloned_at')) {
      runs.fields.add(new DateField({ name: 'cloned_at' }))
    }
    if (!jaTem('clone_key')) {
      // 120 e o suficiente para um uuid ou uma chave legivel.
      runs.fields.add(new TextField({ name: 'clone_key', max: 120 }))
    }
    if (!jaTem('reconfirmation_items')) {
      // A lista do que precisa ser reconfirmado. Fica no run porque e ela que o
      // guard da T2.22 le como `reconfirmacao_aberta`.
      runs.fields.add(new JSONField({ name: 'reconfirmation_items', maxSize: 200000 }))
    }

    app.save(runs)

    // Indice unico na chave: parcial (so onde a chave existe), porque solucao
    // normal nao tem clone_key e varias podem ter o campo vazio.
    try {
      runs.indexes = runs.indexes.concat([
        'CREATE UNIQUE INDEX `idx_run_clone_key` ON `dimensioning_runs` (clone_key) WHERE clone_key != ""',
      ])
      app.save(runs)
    } catch (_) {
      // indice ja existente em reaplicacao
    }
  },
  (app) => {
    const runs = app.findCollectionByNameOrId('dimensioning_runs')
    for (const nome of ['cloned_from', 'cloned_at', 'clone_key', 'reconfirmation_items']) {
      try {
        const campo = runs.fields.getByName(nome)
        if (campo) runs.fields.removeById(campo.id)
      } catch (_) {
        // ausente
      }
    }
    try {
      runs.indexes = runs.indexes.filter((i) => i.indexOf('idx_run_clone_key') === -1)
    } catch (_) {
      // sem indice
    }
    app.save(runs)
  },
)
