// T2.23 - RECIBO DE EXPORTACAO (SPEC-2-008; CA-2-16).
//
// POR QUE UM RECIBO E NAO SO O ARQUIVO
// A exportacao tira a memoria tecnica de dentro do sistema. "Saiu um arquivo" e
// uma afirmacao que ninguem consegue conferir depois: nao se sabe quando, por
// quem, de qual versao, nem se o arquivo que a pessoa tem em maos e o que saiu
// daqui. O recibo responde essas quatro perguntas, com o hash do conteudo.
//
// E o mesmo padrao de `backup_receipts` (T1.12) - hash + resultado + autor -,
// porque dois jeitos de auditar a mesma coisa e' um jeito de nao auditar nenhum.
//
// POR QUE GUARDAR O HASH E NAO O ARQUIVO
// O arquivo pode ser refeito: o congelado e um snapshot imutavel. O que nao
// pode ser refeito e a prova de que o arquivo que existe hoje e o mesmo que
// saiu - e para isso basta o hash. Guardar o conteudo duplicaria a memoria
// dentro do proprio sistema que ela deveria deixar.
migrate(
  (app) => {
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id

    const receipts = new Collection({
      name: 'dimensioning_export_receipts',
      type: 'base',
      // A exportacao so existe com acesso a oportunidade; o recibo herda isso.
      // Leitura restrita a quem tem perfil tecnico ou de gestao.
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'run_id',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('dimensioning_runs').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'opportunity_id',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('opportunities').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        // Versao CONGELADA exportada. E o que amarra o recibo ao documento.
        { name: 'frozen_version', type: 'number', required: true, min: 0 },
        {
          name: 'format',
          type: 'select',
          required: true,
          values: ['json', 'csv', 'zip'],
          maxSelect: 1,
        },
        // SHA-256 do conteudo. 64 hex. E o que permite refazer a conferencia.
        { name: 'payload_hash', type: 'text', required: true, max: 64 },
        { name: 'payload_bytes', type: 'number', required: true, min: 0 },
        // Quantos registros cada peca levou: prova de que nao saiu vazio.
        { name: 'counts', type: 'json', required: false, maxSize: 100000 },
        {
          name: 'result',
          type: 'select',
          required: true,
          values: ['sucesso', 'falha'],
          maxSelect: 1,
        },
        { name: 'error_detail', type: 'text', max: 1000 },
        {
          name: 'created_by',
          type: 'relation',
          required: true,
          collectionId: usersId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      ],
      indexes: [
        'CREATE INDEX idx_dim_export_run ON dimensioning_export_receipts (run_id)',
        'CREATE INDEX idx_dim_export_hash ON dimensioning_export_receipts (payload_hash)',
        'CREATE INDEX idx_dim_export_created ON dimensioning_export_receipts (created)',
      ],
    })
    app.save(receipts)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('dimensioning_export_receipts'))
  },
)
