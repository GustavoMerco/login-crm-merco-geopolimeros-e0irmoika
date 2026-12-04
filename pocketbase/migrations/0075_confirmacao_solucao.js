// T2.7 - CONFIRMACAO TECNICA DA VERSAO CALCULADA (SPEC-2-003; CA-2-05).
//
// A SPEC-2-003 diz: "confirmacao tecnica auditada e obrigatoria". Confirmar e o
// ato do Engenheiro que assume o calculo - nao e "salvar", nao e "aprovar o
// calculo automaticamente" e nao pode ser implicito.
//
// O QUE ESTA MIGRATION GUARDA, e por que cada campo existe:
//   - confirmed_at      quando alguem assumeu aquela versao
//   - confirmed_by      quem assumiu (auditoria: nao basta "foi confirmado")
//   - confirm_reason    a justificativa da confirmacao (CA-2-05 exige registro)
//   - confirm_version   a versao da solucao que foi confirmada
//   - confirm_memory    o snapshot da memoria do calculo no momento do aceite
//
// `confirm_memory` e o ponto sutil: o engenheiro confirma o que VIU calculado.
// Sem gravar a memoria junto, uma composicao alterada depois deixaria a
// confirmacao apontando para um resultado que ninguem aprovou. E o mesmo motivo
// pelo qual a T2.20 grava `composition_snapshot` em vez de so o id.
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

    if (!jaTem('confirmed_at')) {
      runs.fields.add(new DateField({ name: 'confirmed_at' }))
    }
    if (!jaTem('confirmed_by')) {
      runs.fields.add(
        new RelationField({
          name: 'confirmed_by',
          collectionId: app.findCollectionByNameOrId('users').id,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
    }
    if (!jaTem('confirm_reason')) {
      runs.fields.add(new TextField({ name: 'confirm_reason', max: 2000 }))
    }
    if (!jaTem('confirm_version')) {
      runs.fields.add(new NumberField({ name: 'confirm_version', min: 0 }))
    }
    if (!jaTem('confirm_memory')) {
      runs.fields.add(new JSONField({ name: 'confirm_memory', maxSize: 400000 }))
    }

    app.save(runs)
  },
  (app) => {
    const runs = app.findCollectionByNameOrId('dimensioning_runs')
    for (const nome of [
      'confirmed_at',
      'confirmed_by',
      'confirm_reason',
      'confirm_version',
      'confirm_memory',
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
