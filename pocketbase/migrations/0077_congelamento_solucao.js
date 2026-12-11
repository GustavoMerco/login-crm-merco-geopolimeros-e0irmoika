// T2.9 - CONGELAR A VERSAO RECONFIRMADA (SPEC-2-004; CA-2-07).
//
// O QUE E CONGELAR, e o que NAO e
// Congelar e o oposto de salvar. Salvar diz "isto e o que eu quero agora";
// congelar diz "isto e o que FICOU, e nao muda mais". A partir daqui a solucao
// vira memoria: nao se calcula, nao se ajusta, nao se confirma de novo. Mudar
// exige nova versao (o caminho da T2.10, clonar).
//
// POR QUE `frozen_snapshot` E UMA COPIA E NAO UMA REFERENCIA
// O CA-2-07 diz: "composicao nova nao muda orcamento/snapshot congelado".
// Se o congelado apontasse para as versoes vivas do catalogo, homologar uma v2
// no dia seguinte mudaria o documento - e o registro do que foi aprovado
// deixaria de ser verdade. Por isso os campos gravam o CONTEUDO INTEIRO no
// momento do congelamento: itens, snapshot das composicoes, memoria do calculo
// (entradas, AST, passos, resultados) e os ajustes com autor e data.
//
// POR QUE GRAVAR TAMBEM A CONFIRMACAO
// Congela-se o que foi CONFIRMADO. Sem quem confirmou, quando e por que, o
// snapshot diria "isto ficou" sem dizer quem respondeu por isso - e a
// confirmacao ficaria so numa tela, nao no documento.
//
// IDEMPOTENCIA: congelar duas vezes a mesma versao nao regrava nada. A rota
// devolve o mesmo frozen_at e o mesmo conteudo; `frozen_version` e a trava.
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

    if (!jaTem('frozen_at')) {
      runs.fields.add(new DateField({ name: 'frozen_at' }))
    }
    if (!jaTem('frozen_by')) {
      runs.fields.add(
        new RelationField({
          name: 'frozen_by',
          collectionId: app.findCollectionByNameOrId('users').id,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
    }
    if (!jaTem('freeze_reason')) {
      runs.fields.add(new TextField({ name: 'freeze_reason', max: 2000 }))
    }
    if (!jaTem('frozen_version')) {
      runs.fields.add(new NumberField({ name: 'frozen_version', min: 0 }))
    }
    if (!jaTem('frozen_snapshot')) {
      // 400 KB, o mesmo teto do composition_snapshot: o congelado carrega a
      // solucao inteira, a memoria do calculo e os ajustes.
      runs.fields.add(new JSONField({ name: 'frozen_snapshot', maxSize: 400000 }))
    }

    app.save(runs)
  },
  (app) => {
    // Voltar atras de um congelamento e PERDER a prova do que foi aprovado.
    // O down remove os campos mesmo assim (e o contrato de migration), mas o
    // conteudo congelado nao e reconstruivel depois: so resta o backup.
    const runs = app.findCollectionByNameOrId('dimensioning_runs')
    for (const nome of [
      'frozen_at',
      'frozen_by',
      'freeze_reason',
      'frozen_version',
      'frozen_snapshot',
    ]) {
      try {
        const campo = runs.fields.getByName(nome)
        if (campo) runs.fields.removeById(campo.id)
      } catch (_) {
        // ausente
      }
    }
    app.save(runs)
  },
)
