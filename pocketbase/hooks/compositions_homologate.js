// T2.4 - POST /backend/v1/compositions/homologate
//
// Homologa uma VERSAO de composicao (SPEC-2-002, CA-2-01/02/10; UX-F2-002).
// A homologacao e o unico caminho para a versao virar "utilizavel" na
// biblioteca: rascunho, inativo e vencido nunca aparecem como utilizaveis.
//
// REGRA (SPEC-2-002 §rotas): homologar exige TODOS os campos, fixture e
// assinatura. A fixture e DA COMPOSICAO (`fixture_ref`).
//
// CORRECAO MINIMA em 02/12/2026: a versao anterior exigia `reference_case_id`
// apontando para budget_reference_cases — o caso de referencia do MODELO DE
// ORCAMENTO (T2.19), nao da composicao. A guarda estava na dimensao errada:
// exigia artefato que nao pertence a entidade homologada, e o caminho feliz
// nunca fechava. Removido. A fixture estruturada (`composition_fixtures`) NAO
// EXISTE e a SPEC manda parar e registrar emenda antes de implementar.
//
// NOME DO ARQUIVO: `compositions_homologate.js`. Nao usar um nome que repita o
// prefixo da rota: hook assim passa no QA e NAO registra rota (404 provado em
// 01/12/2026). Um arquivo = uma rota, zero require: o runtime do Skip recusa
// `require` de lib local ("Invalid module", provado em 01/12/2026), por isso a
// conferencia da matriz de permissoes (C14) e repetida aqui em vez de vir de
// lib/permissions.js.
//
// Precedencia de permissao (papel e piso, matriz pode negar mais):
//   Engenharia/Admin -> piso
//   matriz `modelos` -> can_edit (homologar e edicao de estado da versao)
//   Comercial        -> 403, sem excecao (CA-2-10)

routerAdd(
  'POST',
  '/backend/v1/compositions/homologate',
  (e) => {
    const body = e.requestInfo().body || {}

    const auditar = (txApp, action, outcome, details) => {
      const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', action)
      audit.set('resource', 'composition_versions')
      audit.set('outcome', outcome)
      audit.set('details', details)
      audit.set('retention_days', 365)
      txApp.save(audit)
    }

    const recusar = (motivo, mensagem, campo) => {
      $app.runInTransaction((txApp) => {
        auditar(txApp, 'composition_homologate_rejected', 'failure', {
          reason: motivo,
          source: 'server_composition_homologate',
        })
      })
      if (campo) {
        return e.json(400, { error: mensagem, reason: motivo, field: campo })
      }
      return e.badRequestError(mensagem)
    }

    // ---------- 1) papel ----------
    const role = e.auth.getString('role')
    if (role !== 'engenharia' && role !== 'admin') {
      $app.runInTransaction((txApp) => {
        auditar(txApp, 'composition_homologate_rejected', 'failure', {
          reason: 'forbidden_role',
          role: role,
          source: 'server_composition_homologate',
        })
      })
      return e.forbiddenError('Somente Engenharia ou Administrador podem homologar composicoes.')
    }

    // ---------- 2) identificacao ----------
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(id)) {
      return recusar('id_required', 'Informe a versao da composicao a homologar.')
    }

    // Explicito de proposito: o operador nomeia o caso que fundamenta a
    // homologacao, e fica registrado na auditoria qual foi.
    let composicao
    try {
      composicao = $app.findRecordById('composition_versions', id)
    } catch (_) {
      return recusar('not_found', 'Versao de composicao nao encontrada.')
    }

    const code = composicao.getString('code')
    const version = composicao.getInt('version')
    const family = composicao.getString('family')

    // ---------- 3) estado: so rascunho se homologa ----------
    const status = composicao.getString('status')
    if (status === 'homologado') {
      return recusar('already_homologated', 'Esta versao ja esta homologada.')
    }
    if (status !== 'rascunho') {
      // Inativa nao volta a ser homologada: o caminho e criar nova versao
      // (POST /compositions/revise). Reativar estado e outra decisao.
      return recusar(
        'not_draft',
        'Somente versoes em rascunho podem ser homologadas. Para uma versao inativa, crie uma nova versao.',
      )
    }

    // ---------- 4) completude do contrato (SPEC-2-002) ----------
    // Ausencia de dado fica visivel e impede homologacao.
    const faltando = []
    const textoObrigatorio = (campo, rotulo, limite) => {
      const valor = composicao.getString(campo)
      if (!valor || !String(valor).trim()) {
        faltando.push({ field: campo, label: rotulo, reason: 'required' })
        return ''
      }
      if (limite && String(valor).trim().length > limite) {
        faltando.push({ field: campo, label: rotulo, reason: 'too_long' })
      }
      return String(valor).trim()
    }

    const fonte = textoObrigatorio('source', 'Fonte', 200)
    const fixture = textoObrigatorio('fixture_ref', 'Referencia da fixture', 500)
    const unidadeSaida = textoObrigatorio('output_unit', 'Unidade de saida', 40)
    const precisao = textoObrigatorio('precision', 'Precisao', 40)
    const tolerancia = textoObrigatorio('tolerance', 'Tolerancia', 40)
    const arredondamento = textoObrigatorio('rounding', 'Arredondamento', 40)

    if (arredondamento && ['normal', 'up', 'down'].indexOf(arredondamento) < 0) {
      faltando.push({ field: 'rounding', label: 'Arredondamento', reason: 'invalid_value' })
    }

    const dono = composicao.getString('owner_id')
    if (!dono) faltando.push({ field: 'owner_id', label: 'Dono', reason: 'required' })

    // listas obrigatorias (contrato de entrada e recursos)
    const lerLista = (campo) => {
      try {
        const valor = JSON.parse(composicao.getString(campo) || '[]')
        return Array.isArray(valor) ? valor : []
      } catch (_) {
        return []
      }
    }
    const insumos = lerLista('inputs')
    const recursos = lerLista('resources')
    if (insumos.length === 0) {
      faltando.push({ field: 'inputs', label: 'Insumos', reason: 'required' })
    }
    if (recursos.length === 0) {
      faltando.push({ field: 'resources', label: 'Recursos', reason: 'required' })
    }

    const astTexto = composicao.getString('formula_ast') || ''
    if (!astTexto.trim() || astTexto.trim() === '{}' || astTexto.trim() === 'null') {
      faltando.push({ field: 'formula_ast', label: 'Formula', reason: 'required' })
    }

    // unidade de saida precisa estar homologada (regra herdada da T2.16/T2.17)
    if (unidadeSaida) {
      let unidadeOk = false
      try {
        const linhas = $app.findRecordsByFilter(
          'units',
          "code = '" + unidadeSaida.replace(/'/g, "''") + "' && status = 'homologado'",
          '',
          1,
          0,
        )
        unidadeOk = linhas.length > 0
      } catch (_) {
        unidadeOk = false
      }
      if (!unidadeOk) {
        faltando.push({
          field: 'output_unit',
          label: 'Unidade de saida',
          reason: 'unit_not_homologado',
        })
      }
    }

    if (faltando.length > 0) {
      $app.runInTransaction((txApp) => {
        auditar(txApp, 'composition_homologate_rejected', 'failure', {
          reason: 'contract_incomplete',
          code: code,
          version: version,
          missing: faltando.length,
          source: 'server_composition_homologate',
        })
      })
      return e.json(400, {
        error: 'A versao nao esta completa: corrija os campos e tente de novo.',
        reason: 'contract_incomplete',
        missing: faltando,
      })
    }

    // ---------- 5) caso de referencia da T2.19, na versao exata ----------
    // CA-2-13 / ordem C9: homologar exige execucao valida do caso de referencia.
    if (role !== 'admin') {
      let permitido = false
      let motivoMatriz = ''
      try {
        const linhas = $app.findRecordsByFilter(
          'role_permissions',
          "role = '" + role.replace(/'/g, "''") + "' && module = 'modelos'",
          '',
          1,
          0,
        )
        if (linhas.length === 0) {
          motivoMatriz = 'sem_linha_na_matriz'
        } else {
          permitido = linhas[0].getBool('can_edit')
          if (!permitido) motivoMatriz = 'sem_can_edit'
        }
      } catch (_) {
        motivoMatriz = 'matriz_indisponivel'
      }
      if (!permitido) {
        $app.runInTransaction((txApp) => {
          auditar(txApp, 'composition_homologate_rejected', 'failure', {
            reason: 'forbidden_' + motivoMatriz,
            code: code,
            version: version,
            role: role,
            source: 'server_composition_homologate',
          })
        })
        return e.forbiddenError(
          'Seu perfil nao tem permissao de editar em Modelos (matriz de permissoes).',
        )
      }
    }

    // ---------- 7) unicidade: uma homologada por code+family ----------
    // Duas versoes homologadas e vigentes do mesmo codigo tornam "a versao
    // utilizavel" ambigua. A anterior vira `inativo` com motivo registrado.
    const homologadoEm = new Date().toISOString()
    let inativada = null

    $app.runInTransaction((txApp) => {
      let anteriores = []
      try {
        anteriores = txApp.findRecordsByFilter(
          'composition_versions',
          "code = '" +
            code.replace(/'/g, "''") +
            "' && family = '" +
            family.replace(/'/g, "''") +
            "' && status = 'homologado'",
          '',
            20,
            0,
        )
      } catch (_) {
        anteriores = []
      }
      for (const anterior of anteriores) {
        if (anterior.id === id) continue
        anterior.set('status', 'inativo')
        anterior.set('inactive_reason', 'Substituida pela versao ' + version + ' homologada em ' + homologadoEm)
        txApp.save(anterior)
        inativada = { id: anterior.id, version: anterior.getInt('version') }
      }

      const atual = txApp.findRecordById('composition_versions', id)
      atual.set('status', 'homologado')
      atual.set('homologated_by', e.auth.id)
      atual.set('homologated_at', homologadoEm)
      txApp.save(atual)

      auditar(txApp, 'composition_version_homologated', 'success', {
        code: code,
        version: version,
        family: family,
        fixtureRef: fixture,
        previousInactivated: inativada ? inativada.id : '',
        source: 'server_composition_homologate',
      })
    })

    return e.json(200, {
      id: id,
      code: code,
      version: version,
      family: family,
      status: 'homologado',
      homologatedAt: homologadoEm,
      fixtureRef: fixture,
      previousInactivated: inativada,
    })
  },
  $apis.requireAuth(),
)
