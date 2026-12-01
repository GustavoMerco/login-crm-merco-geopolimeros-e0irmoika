// T2.19 - CASOS DE REFERENCIA do modelo da familia (C5 da SPEC-2-007).
//
// Um caso guarda, para UMA VERSAO EXATA do modelo (code + version), os dados de
// visita de uma planilha e as quantidades que ela produziu. E o que permite
// homologar com prova em vez de opiniao (CA-2-13).
//
// Por que model_version e nao relation com o registro do modelo: o caso vale
// para a VERSAO EXATA, e o indice unico (code, version) da 0053 garante que ela
// nao muda por baixo.
migrate(
  (app) => {
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id

    const casos = new Collection({
      name: 'budget_reference_cases',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    })

    casos.fields.add(new TextField({ name: 'model_code', required: true, max: 64 }))
    casos.fields.add(
      new NumberField({ name: 'model_version', onlyInt: true, min: 1, required: true }),
    )
    casos.fields.add(new TextField({ name: 'label', required: true, max: 160 }))
    casos.fields.add(
      new SelectField({
        name: 'origem',
        values: ['planilha_teste', 'proposta_real'],
        maxSelect: 1,
        required: true,
      }),
    )
    casos.fields.add(new TextField({ name: 'fonte', required: true, max: 400 }))
    casos.fields.add(new JSONField({ name: 'inputs', maxSize: 200000 }))
    casos.fields.add(new JSONField({ name: 'expected', maxSize: 400000 }))
    casos.fields.add(
      new SelectField({
        name: 'status',
        values: ['pendente', 'aprovado', 'reprovado'],
        maxSelect: 1,
        required: true,
      }),
    )
    casos.fields.add(new JSONField({ name: 'last_run', maxSize: 400000 }))
    casos.fields.add(new DateField({ name: 'last_run_at' }))
    casos.fields.add(
      new RelationField({
        name: 'created_by',
        collectionId: usersId,
        maxSelect: 1,
        cascadeDelete: false,
        required: true,
      }),
    )
    casos.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
    casos.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))

    casos.addIndex(
      'idx_budget_ref_code_version_label',
      true,
      'model_code, model_version, label',
      '',
    )
    casos.addIndex('idx_budget_ref_code_version', false, 'model_code, model_version', '')

    app.save(casos)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('budget_reference_cases'))
  },
)
