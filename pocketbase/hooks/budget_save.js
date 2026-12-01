// T2.18 - POST /backend/v1/budget-models  (grava o modelo como NOVA VERSAO)
//
// NOME DO ARQUIVO: `budget_save.js`. Nao usar `budget_models_create.js`: hook
// cujo nome repete o prefixo da rota passa no QA e NAO registra rota (404 no
// preview, provado em 01/12/2026). Um arquivo = uma rota, zero require.
//
// REGRA DE VERSAO (indice unico code+version da 0053): gravar NUNCA sobrescreve.
// Cria a proxima versao do mesmo `code` como rascunho, deixa as anteriores no
// historico e marca as anteriores homologadas como `inativo` para nao existirem
// duas homologadas do mesmo codigo. Modelo inativo nao pode ser editado.
//
// Precedencia de permissao em `modelos` (matriz role_permissions da 0051):
//   criar modelo novo      -> can_create
//   gravar nova versao     -> can_edit
//   admin                  -> sempre
// A checagem e recusada explicitamente quando a linha da matriz nao existe:
// ausencia de permissao nao vira permissao.

routerAdd(
  'POST',
  '/backend/v1/budget-models',
  (e) => {
    const body = e.requestInfo().body || {}
    const auditLogs = $app.findCollectionByNameOrId('audit_logs')

    const auditar = (txApp, action, outcome, details) => {
      const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', action)
      audit.set('resource', 'budget_models')
      audit.set('outcome', outcome)
      audit.set('details', details)
      audit.set('retention_days', 365)
      txApp.save(audit)
    }

    const recusar = (motivo, mensagem, campo) => {
      $app.runInTransaction((txApp) => {
        auditar(txApp, 'budget_model_save_rejected', 'failure', {
          reason: motivo,
          source: 'server_budget_save',
        })
      })
      if (campo) {
        return e.json(400, { error: mensagem, reason: motivo, field: campo })
      }
      return e.badRequestError(mensagem)
    }

    const role = e.auth.getString('role')
    const ehAdmin = role === 'admin'

    // ---------- 1) forma do corpo ----------
    const code = typeof body.code === 'string' ? body.code.trim() : ''
    if (!/^[a-z0-9_-]{2,64}$/.test(code)) {
      return recusar(
        'code_invalid',
        'Informe o codigo do modelo: 2 a 64 caracteres, minusculas, numeros, hifen ou sublinhado.',
        'code',
      )
    }

    const family = typeof body.family === 'string' ? body.family.trim() : ''
    if (!family) return recusar('family_required', 'Informe a familia do modelo.', 'family')

    const source = typeof body.source === 'string' ? body.source.trim() : ''
    if (!source) {
      return recusar(
        'source_required',
        'Informe a origem do modelo (planilha ou norma de onde as regras vieram).',
        'source',
      )
    }

    const fields = Array.isArray(body.fields) ? body.fields : []
    const items = Array.isArray(body.items) ? body.items : []
    if (fields.length === 0) {
      return recusar('fields_required', 'Defina pelo menos um campo da visita.', 'fields')
    }
    if (items.length === 0) return recusar('items_required', 'Defina pelo menos um item.', 'items')

    // ---------- 2) validacao dos campos ----------
    const nomes = {}
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i] || {}
      const nome = typeof f.name === 'string' ? f.name.trim() : ''
      if (!nome) {
        return recusar('field_name_required', 'Todo campo precisa de nome.', 'fields[' + i + '].name')
      }
      const chave = nome.toLowerCase()
      if (nomes[chave]) {
        return recusar(
          'field_duplicated',
          'Campo repetido: ' + nome + '. Cada campo da visita precisa de nome unico.',
          'fields[' + i + '].name',
        )
      }
      nomes[chave] = true
      const unidade = typeof f.unit === 'string' ? f.unit.trim() : ''
      if (!unidade) {
        return recusar(
          'field_unit_required',
          'Informe a unidade do campo ' + nome + ' (use 1 se for contagem).',
          'fields[' + i + '].unit',
        )
      }
      if (f.required !== true && f.required !== false) {
        return recusar(
          'field_required_invalid',
          'Diga se ' + nome + ' e obrigatorio (sim ou nao).',
          'fields[' + i + '].required',
        )
      }
    }

    // ---------- 3) validacao dos itens ----------
    for (let j = 0; j < items.length; j++) {
      const it = items[j] || {}
      const label = typeof it.label === 'string' ? it.label.trim() : ''
      if (!label) {
        return recusar('item_label_required', 'Todo item precisa de nome.', 'items[' + j + '].label')
      }
      const outUnit = typeof it.output_unit === 'string' ? it.output_unit.trim() : ''
      if (!outUnit) {
        return recusar(
          'item_unit_required',
          'Informe a unidade do item ' + label + ' (use 1 se for contagem).',
          'items[' + j + '].output_unit',
        )
      }
      const precisao = Number(it.precision)
      if (!isFinite(precisao) || precisao < 0 || precisao > 12 || Math.floor(precisao) !== precisao) {
        return recusar(
          'item_precision_invalid',
          'As casas decimais de ' + label + ' devem ser inteiras entre 0 e 12.',
          'items[' + j + '].precision',
        )
      }
      const arred = it.rounding
      if (arred !== 'half-up' && arred !== 'half-even' && arred !== 'down' && arred !== 'up') {
        return recusar(
          'item_rounding_invalid',
          'Arredondamento desconhecido em ' + label + '.',
          'items[' + j + '].rounding',
        )
      }
      // A regra em si e validada na hora de calcular (que ja recusa o que nao
      // compila, com o motivo no item). Aqui so garantimos que veio alguma.
      const regra = it.rule
      if (!regra || typeof regra !== 'object') {
        return recusar(
          'item_rule_required',
          'Monte a regra de quantidade de ' + label + '.',
          'items[' + j + '].rule',
        )
      }
    }

    // ---------- 4) qual versao essa gravacao cria ----------
    let atual = null
    try {
      atual = $app.findFirstRecordByData('budget_models', 'code', code)
    } catch (_) {
      atual = null
    }

    // Versao mais alta daquele codigo (pode haver historico completo).
    let maiorVersao = 0
    let existentes = []
    try {
      existentes = $app.findRecordsByFilter(
        'budget_models',
        "code = '" + code.replace(/'/g, "''") + "'",
        '-version',
        200,
        0,
      )
      for (let k = 0; k < existentes.length; k++) {
        const v = existentes[k].getInt('version')
        if (v > maiorVersao) maiorVersao = v
      }
    } catch (_) {
      existentes = []
    }

    const ehNovaVersao = existentes.length > 0

    // ---------- 5) permissao pela matriz ----------
    if (!ehAdmin) {
      const modulo = 'modelos'
      let permitido = false
      let motivoMatriz = ''
      try {
        const linhas = $app.findRecordsByFilter(
          'role_permissions',
          "role = '" + role.replace(/'/g, "''") + "' && module = '" + modulo + "'",
          '',
          1,
          0,
        )
        if (linhas.length === 0) {
          motivoMatriz = 'sem_linha_na_matriz'
        } else {
          permitido = ehNovaVersao ? linhas[0].getBool('can_edit') : linhas[0].getBool('can_create')
          if (!permitido) motivoMatriz = ehNovaVersao ? 'sem_can_edit' : 'sem_can_create'
        }
      } catch (_) {
        motivoMatriz = 'matriz_indisponivel'
      }
      if (!permitido) {
        $app.runInTransaction((txApp) => {
          auditar(txApp, 'budget_model_save_rejected', 'failure', {
            reason: 'forbidden_' + motivoMatriz,
            code: code,
            role: role,
            source: 'server_budget_save',
          })
        })
        return e.forbiddenError(
          ehNovaVersao
            ? 'Seu perfil nao tem permissao de editar em Modelos (matriz de permissoes).'
            : 'Seu perfil nao tem permissao de criar em Modelos (matriz de permissoes).',
        )
      }
    }

    // ---------- 6) modelo inativo nao se edita ----------
    if (atual && atual.getString('status') === 'inativo') {
      return recusar(
        'model_inactive',
        'Este modelo esta inativo: reative outra versao em vez de gravar uma nova.',
        'code',
      )
    }

    // ---------- 7) grava ----------
    const novaVersao = maiorVersao + 1
    let criadoId = ''
    $app.runInTransaction((txApp) => {
      const collection = txApp.findCollectionByNameOrId('budget_models')
      const record = new Record(collection)
      record.set('code', code)
      record.set('family', family)
      record.set('version', novaVersao)
      record.set('status', 'rascunho')
      record.set('source', source)
      record.set('fields', fields)
      record.set('items', items)
      record.set('created_by', e.auth.id)
      txApp.save(record)
      criadoId = record.id

      // Uma so versao homologada por codigo: as anteriores homologadas viram
      // inativas quando uma versao nova nasce.
      let inativadas = 0
      for (let m = 0; m < existentes.length; m++) {
        if (existentes[m].getString('status') === 'homologado') {
          const anterior = txApp.findRecordById('budget_models', existentes[m].id)
          anterior.set('status', 'inativo')
          txApp.save(anterior)
          inativadas = inativadas + 1
        }
      }

      auditar(txApp, 'budget_model_saved', 'success', {
        code: code,
        version: novaVersao,
        familia: family,
        campos: fields.length,
        itens: items.length,
        substituiu_homologada: inativadas,
        source: 'server_budget_save',
      })
    })

    return e.json(201, {
      id: criadoId,
      code: code,
      version: novaVersao,
      status: 'rascunho',
      aviso:
        'Gravado como rascunho na versao ' +
        novaVersao +
        '. A homologacao e da T2.19: nada entra em uso so por ser gravado.',
    })
  },
  $apis.requireAuth(),
)
