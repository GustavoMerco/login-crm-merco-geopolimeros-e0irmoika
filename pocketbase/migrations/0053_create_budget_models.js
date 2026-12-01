// T2.18 (fatia 2) - modelos de orcamento da familia.
// Migration aditiva: cria apenas a colecao nova. Nenhuma colecao existente e
// alterada (regra da fatia 2). CRUD direto negado: tudo passa pelas rotas
// /backend/v1/budget-models*, que conferem papel e matriz role_permissions.
migrate(
  (app) => {
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id

    const models = new Collection({
      name: 'budget_models',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    })

    models.fields.add(new TextField({ name: 'code', required: true, max: 64 }))
    models.fields.add(new TextField({ name: 'family', required: true, max: 120 }))
    models.fields.add(new NumberField({ name: 'version', onlyInt: true, min: 1 }))
    models.fields.add(
      new SelectField({
        name: 'status',
        values: ['rascunho', 'homologado', 'inativo'],
        maxSelect: 1,
        required: true,
      }),
    )
    models.fields.add(new TextField({ name: 'source', required: true, max: 200 }))
    models.fields.add(new JSONField({ name: 'fields', maxSize: 200000 }))
    models.fields.add(new JSONField({ name: 'items', maxSize: 400000 }))
    models.fields.add(
      new RelationField({
        name: 'created_by',
        collectionId: usersId,
        maxSelect: 1,
        cascadeDelete: false,
        required: true,
      }),
    )
    models.fields.add(
      new RelationField({
        name: 'homologated_by',
        collectionId: usersId,
        maxSelect: 1,
        cascadeDelete: false,
        required: false,
      }),
    )
    models.fields.add(new DateField({ name: 'homologated_at' }))
    models.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
    models.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))

    models.addIndex('idx_budget_models_code_version', true, 'code, version', '')
    models.addIndex('idx_budget_models_family_status', false, 'family, status', '')

    app.save(models)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('budget_models'))
  },
)
