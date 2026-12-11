// T2.22 - PENDENCIAS DA SOLUCAO DA OPORTUNIDADE (SPEC-2-008, CA-2-15).
//
// GET  /backend/v1/dimensioning-pendencies?opportunity=<id>
// POST /backend/v1/dimensioning-pendencies/refresh
//
// O QUE ESTA ROTA FAZ
//   Deriva a lista de pendencias do estado REAL da solucao (run + versoes +
//   parametros + gate) e mantem o rastreio de abertura/fechamento em
//   `dimensioning_pendencies`: uma pendencia que continua aberta preserva o
//   `opened_at` original; uma que deixou de existir recebe `closed_at`.
//
// O QUE ELA NAO FAZ
//   - nao confirma nem congela: a T2.7/T2.9 ligam o guard nas acoes deles.
//   - nao calcula quantitativo: isso e a T2.21, a partir do snapshot.
//   - nao recebe a lista pronta do cliente: a lista e calculada aqui, senao
//     bastaria mandar [] para destravar a confirmacao.
//
// ZERO require: o runtime do Skip recusa require de arquivo local ("Invalid
// module") e recusa declaracao no topo (pool separado do callback). O guard
// abaixo e copia LITERAL de pocketbase/hooks/lib/pending_guard.js entre os
// marcadores GUARD-BEGIN/GUARD-END; src/lib/pendingGuardInline.test.ts compara
// os dois textos e quebra a suite se divergirem.

routerAdd(
  'GET',
  '/backend/v1/dimensioning-pendencies',
  (e) => {
    // >>> GUARD-BEGIN
    const PENDING_KINDS = [
      'parametro_ausente',
      'valor_fora_da_faixa',
      'unidade_divergente',
      'composicao_inativa',
      'composicao_vencida',
      'sem_homologacao',
      'gate_fechado',
      'reconfirmacao_aberta',
    ]

    // `unidade_divergente` avisa e nao bloqueia: a T2.21 consolida separando por
    // unidade, entao o dado esta correto - e informacao para o engenheiro, nao
    // impedimento para confirmar.
    const NON_BLOCKING_KINDS = ['unidade_divergente']

    const PENDING_OWNERS = ['Engenharia', 'Comercial', 'Dados', 'Consultor']

    function kindBlocks(kind) {
      return NON_BLOCKING_KINDS.indexOf(kind) === -1
    }

    // Data civil de Brasilia como 'YYYY-MM-DD'. O servidor roda em UTC e comparar
    // '2026-12-31T23:00Z' como texto erraria o dia.
    function civilDate(isoText) {
      const t = String(isoText || '').slice(0, 10)
      return t
    }

    function brasiliaToday(nowIso) {
      const agora = nowIso ? new Date(nowIso) : new Date()
      const b = new Date(agora.getTime() - 3 * 60 * 60 * 1000)
      return (
        b.getUTCFullYear() +
        '-' +
        String(b.getUTCMonth() + 1).padStart(2, '0') +
        '-' +
        String(b.getUTCDate()).padStart(2, '0')
      )
    }

    function isBlank(v) {
      return v === undefined || v === null || String(v).trim() === ''
    }

    // Numero como texto decimal, sem float no dominio. Aceita virgula porque a
    // planilha da Mercogeo usa virgula.
    function parseDecimalText(raw) {
      if (isBlank(raw)) return null
      const t = String(raw).trim().replace(',', '.')
      if (!/^-?\d+(\.\d+)?$/.test(t)) return null
      return t
    }

    // Comparacao de dois decimais em TEXTO, sem converter para float: o valor
    // precisa ser comparado exatamente contra min/max declarados.
    function compareDecimal(a, b) {
      const pa = a.split('.')
      const pb = b.split('.')
      const na = pa[0].charAt(0) === '-'
      const nb = pb[0].charAt(0) === '-'
      const ia = na ? pa[0].slice(1) : pa[0]
      const ib = nb ? pb[0].slice(1) : pb[0]
      const fa = pa.length > 1 ? pa[1] : ''
      const fb = pb.length > 1 ? pb[1] : ''
      const escala = Math.max(fa.length, fb.length)
      const da = ia + fa + '0'.repeat(escala - fa.length)
      const db = ib + fb + '0'.repeat(escala - fb.length)
      const ta = da.replace(/^0+(?=\d)/, '') || '0'
      const tb = db.replace(/^0+(?=\d)/, '') || '0'
      const aZero = /^0+$/.test(ta)
      const bZero = /^0+$/.test(tb)
      if (aZero && bZero) return 0
      const va = na && !aZero ? -1 : 1
      const vb = nb && !bZero ? -1 : 1
      if (va !== vb) return va < vb ? -1 : 1
      let cmp = 0
      if (ta.length !== tb.length) cmp = ta.length < tb.length ? -1 : 1
      else if (ta !== tb) cmp = ta < tb ? -1 : 1
      else return 0
      return va < 0 ? -cmp : cmp
    }

    // ---------------------------------------------------------------------------
    // valuesFromCalculation: de ONDE saem os parametros informados.
    //
    // O valor que vale e o que o CALCULO recebeu. Se o motor gravou `area = 1000`,
    // "falta informar area" deixou de ser verdade naquele instante - nao importa o
    // que a tela ainda mostra num campo.
    //
    // Antes esta informacao vinha de `run.input_values`, campo que nada no projeto
    // grava (e que nem existe na colecao). O mapa chegava vazio, todo parametro
    // obrigatorio aparecia ausente e `canConfirm` ficava false PARA SEMPRE - o que
    // tornaria o congelamento (T2.9) impossivel. Achado em 07/12/2026.
    //
    // memoria = confirm_memory gravado pelo calculo (T2.7):
    //   { resultados: [ { compositionVersionId, entradas: [ { name, informado } ] } ] }
    //
    // `informado === null` fica FORA do mapa de proposito: ausencia nao vira zero.
    // ---------------------------------------------------------------------------
    function valuesFromCalculation(memoria) {
      const out = {}
      const resultados = memoria && Array.isArray(memoria.resultados) ? memoria.resultados : []
      for (let i = 0; i < resultados.length; i++) {
        const r = resultados[i] || {}
        const vid = String(r.compositionVersionId || '')
        if (!vid) continue
        const entradas = Array.isArray(r.entradas) ? r.entradas : []
        const mapa = out[vid] || {}
        for (let k = 0; k < entradas.length; k++) {
          const campo = entradas[k] || {}
          const nome = String(campo.name || '')
          if (!nome) continue
          if (campo.informado === null || campo.informado === undefined) continue
          mapa[nome] = String(campo.informado)
        }
        if (Object.keys(mapa).length > 0) out[vid] = mapa
      }
      return out
    }

    // ---------------------------------------------------------------------------
    // derivePendencies: o guard.
    //
    // state = {
    //   solution: { id, family, status, items: [{order, code, version,
    //               composition_version_id, output_unit, quantity}] },
    //   snapshot: { [versionId]: { inputs, resources, code, version } },
    //   versions: { [versionId]: { status, valid_from, valid_until, homologated } },
    //   values:   { [versionId]: { [inputName]: valor } },   // parametros informados
    //   gateApproved: bool,
    //   reconfirmationsOpen: [ { field, message, owner } ],
    //   quantitiesEntered: bool  // a tela informou as quantidades dos itens
    // }
    //
    // Devolve [] quando nao ha pendencia (a confirmacao pode seguir).
    // Cada pendencia: { kind, field, itemIndex, message, owner, blocks, originRoute }
    // ---------------------------------------------------------------------------
    function derivePendencies(state) {
      const out = []
      const solucao = (state && state.solution) || null
      if (!solucao) return out

      const itens = Array.isArray(solucao.items) ? solucao.items : []
      const snapshot = (state && state.snapshot) || {}
      const versions = (state && state.versions) || {}
      const values = (state && state.values) || {}
      const hoje = brasiliaToday(state && state.now)

      const add = (kind, field, itemIndex, message, owner, originRoute) => {
        const chave = kind + '|' + field
        for (let i = 0; i < out.length; i++) {
          if (out[i].kind + '|' + out[i].field === chave) return
        }
        out.push({
          kind: kind,
          field: field,
          itemIndex: itemIndex,
          message: message,
          owner: owner,
          blocks: kindBlocks(kind),
          originRoute: originRoute || '',
        })
      }

      // ---------- 1) uma solucao vazia nao tem o que confirmar ----------
      if (itens.length === 0) {
        add(
          'parametro_ausente',
          'items',
          -1,
          'A solucao nao tem nenhuma composicao. Adicione ao menos uma antes de confirmar.',
          'Engenharia',
          '/oportunidades?aba=dimensionamento',
        )
      }

      // ---------- 2) por item: versao, vigencia, homologacao, parametros ----------
      for (let i = 0; i < itens.length; i++) {
        const item = itens[i]
        const versionId = item.composition_version_id
        const rotulo =
          (item.code || 'item ' + (i + 1)) + ' v' + String(item.version === undefined ? '?' : item.version)
        const vivo = versions[versionId] || null
        const snap = snapshot[versionId] || null

        // a versao pode ter saído do banco depois de entrar na solucao
        if (!vivo) {
          const statusSnap = snap && snap.status ? String(snap.status) : ''
          if (statusSnap && statusSnap !== 'homologado') {
            add(
              'sem_homologacao',
              item.code || versionId,
              i,
              'A composicao ' + rotulo + ' esta ' + statusSnap + '; so versao homologada pode ser confirmada.',
              'Engenharia',
              '/biblioteca?busca=' + encodeURIComponent(item.code || ''),
            )
          } else {
            add(
              'composicao_inativa',
              item.code || versionId,
              i,
              'A composicao ' + rotulo + ' nao existe mais no catalogo. Troque ou remova o item.',
              'Engenharia',
              '/biblioteca?busca=' + encodeURIComponent(item.code || ''),
            )
          }
        } else {
          const status = String(vivo.status || '')
          if (status !== 'homologado') {
            add(
              'sem_homologacao',
              item.code || versionId,
              i,
              'A composicao ' + rotulo + ' esta ' + status + '; so versao homologada pode ser confirmada.',
              'Engenharia',
              '/biblioteca?busca=' + encodeURIComponent(item.code || ''),
            )
          }
          const de = civilDate(vivo.valid_from)
          const ate = civilDate(vivo.valid_until)
          if (de && ate) {
            if (hoje < de) {
              add(
                'composicao_vencida',
                item.code || versionId,
                i,
                'A composicao ' + rotulo + ' so passa a valer em ' + de + '.',
                'Engenharia',
                '/biblioteca?busca=' + encodeURIComponent(item.code || ''),
              )
            } else if (hoje > ate) {
              add(
                'composicao_vencida',
                item.code || versionId,
                i,
                'A composicao ' + rotulo + ' venceu em ' + ate + '.',
                'Engenharia',
                '/biblioteca?busca=' + encodeURIComponent(item.code || ''),
              )
            }
          }
        }

        // ---------- parametros: ausencia e faixa ----------
        let entradas = []
        const fonteContrato = snap && snap.inputs ? snap.inputs : null
        if (fonteContrato) {
          try {
            entradas = typeof fonteContrato === 'string' ? JSON.parse(fonteContrato) : fonteContrato
          } catch (_) {
            entradas = []
          }
        }
        if (!Array.isArray(entradas)) entradas = []

        const informados = values[versionId] || {}
        for (let k = 0; k < entradas.length; k++) {
          const campo = entradas[k] || {}
          const nome = String(campo.name || '')
          if (!nome) continue
          const unidade = String(campo.unit || '')
          const valor = informados[nome]
          const obrigatorio = campo.required === true

          if (isBlank(valor)) {
            if (obrigatorio) {
              add(
                'parametro_ausente',
                nome,
                i,
                'Falta informar ' + nome + (unidade ? ' (' + unidade + ')' : '') + ' na composicao ' + rotulo + '.',
                'Engenharia',
                '/oportunidades?aba=dimensionamento&item=' + encodeURIComponent(versionId),
              )
            }
            continue
          }

          const texto = parseDecimalText(valor)
          if (texto === null) {
            add(
              'valor_fora_da_faixa',
              nome,
              i,
              'O valor de ' + nome + ' na composicao ' + rotulo + ' nao e numerico.',
              'Engenharia',
              '/oportunidades?aba=dimensionamento&item=' + encodeURIComponent(versionId),
            )
            continue
          }

          const minimo = parseDecimalText(campo.min)
          if (minimo !== null && compareDecimal(texto, minimo) < 0) {
            add(
              'valor_fora_da_faixa',
              nome,
              i,
              nome + ' esta abaixo do minimo (' + String(campo.min) + (unidade ? ' ' + unidade : '') + ').',
              'Engenharia',
              '/oportunidades?aba=dimensionamento&item=' + encodeURIComponent(versionId),
            )
          }
          const maximo = parseDecimalText(campo.max)
          if (maximo !== null && compareDecimal(texto, maximo) > 0) {
            add(
              'valor_fora_da_faixa',
              nome,
              i,
              nome + ' esta acima do maximo (' + String(campo.max) + (unidade ? ' ' + unidade : '') + ').',
              'Engenharia',
              '/oportunidades?aba=dimensionamento&item=' + encodeURIComponent(versionId),
            )
          }
        }

        // ---------- quantidade do item (T2.21: ausencia nao e zero) ----------
        if (state && state.quantitiesEntered === true && isBlank(item.quantity)) {
          add(
            'parametro_ausente',
            'quantity:' + (item.code || versionId),
            i,
            'Falta a quantidade produzida do item ' + rotulo + '.',
            'Engenharia',
            '/oportunidades?aba=dimensionamento&item=' + encodeURIComponent(versionId),
          )
        }
      }

      // ---------- 3) unidade divergente: aviso, nao bloqueio ----------
      // O mesmo recurso em unidades diferentes NAO e somado pela T2.21: fica
      // separado. Aqui so avisamos, para o engenheiro saber por que o total
      // aparece partido.
      const porRecurso = {}
      for (let i = 0; i < itens.length; i++) {
        const snap = snapshot[itens[i].composition_version_id] || null
        if (!snap || !snap.resources) continue
        let recursos = []
        try {
          recursos = typeof snap.resources === 'string' ? JSON.parse(snap.resources) : snap.resources
        } catch (_) {
          recursos = []
        }
        if (!Array.isArray(recursos)) continue
        for (let r = 0; r < recursos.length; r++) {
          const rec = recursos[r] || {}
          const id = String(rec.id || rec.code || '')
          const unidade = String(rec.unit || '')
          if (!id) continue
          if (!porRecurso[id]) porRecurso[id] = {}
          if (!porRecurso[id][unidade]) porRecurso[id][unidade] = 0
          porRecurso[id][unidade] = porRecurso[id][unidade] + 1
        }
      }
      for (const id in porRecurso) {
        const unidades = Object.keys(porRecurso[id])
        if (unidades.length > 1) {
          add(
            'unidade_divergente',
            id,
            -1,
            'O recurso ' +
              id +
              ' aparece em unidades diferentes (' +
              unidades.join(', ') +
              '). Ele fica separado na consolidacao, sem soma entre unidades.',
            'Engenharia',
            '/oportunidades?aba=dimensionamento',
          )
        }
      }

      // ---------- 4) gate de prontidao fechado ----------
      if (state && state.gateApproved === false) {
        add(
          'gate_fechado',
          'gate',
          -1,
          'A prontidao da fase 2 nao esta aprovada. Confirme as provas antes de seguir.',
          'Consultor',
          '/administracao/prontidao',
        )
      }

      // ---------- 5) reconfirmacao de clone em aberto ----------
      //
      // DUAS EXCECOES, e cada uma tem razao propria:
      //
      //   `custo` -> a SPEC-2-004 mantem custo FORA DA FASE 2 ("custo permanece
      //   bloqueado ate a fase de preco"). Manter o item na tela e certo - o
      //   silencio faria parecer aprovado -, mas bloqueia-lo para sempre travaria o
      //   fluxo tecnico por algo que ninguem pode resolver nesta fase.
      //
      //   `conferido` -> quem ja reconfirmou com fonte nao pode continuar bloqueado.
      //   A reconfirmacao exige autor, data e fonte (ver /dimensioning/reconfirm).
      const reconf = (state && state.reconfirmationsOpen) || []
      for (let i = 0; i < reconf.length; i++) {
        const r = reconf[i] || {}
        if (String(r.kind) === 'custo') continue
        if (String(r.status) === 'conferido') continue
        add(
          'reconfirmacao_aberta',
          String(r.field || 'reconfirmacao'),
          -1,
          String(r.message || 'Ha uma reconfirmacao pendente deste clone.'),
          String(r.owner || 'Engenharia'),
          String(r.originRoute || '/oportunidades?aba=dimensionamento'),
        )
      }

      return out
    }

    // Resumo para a tela e para o corpo do 409: o guard devolve a lista inteira,
    // mas a acao so precisa do que bloqueia.
    function summarizePendencies(lista) {
      const itens = Array.isArray(lista) ? lista : []
      const blocking = []
      const warnings = []
      for (let i = 0; i < itens.length; i++) {
        if (itens[i] && itens[i].blocks) blocking.push(itens[i])
        else warnings.push(itens[i])
      }
      return {
        total: itens.length,
        blocking: blocking.length,
        warnings: warnings.length,
        canConfirm: blocking.length === 0,
        pendencies: itens,
      }
    }

    const PENDING_GUARD = {
      PENDING_KINDS: PENDING_KINDS,
      PENDING_OWNERS: PENDING_OWNERS,
      NON_BLOCKING_KINDS: NON_BLOCKING_KINDS,
      derivePendencies: derivePendencies,
      valuesFromCalculation: valuesFromCalculation,
      summarizePendencies: summarizePendencies,
      compareDecimal: compareDecimal,
      brasiliaToday: brasiliaToday,
    }
// <<< GUARD-END

    // ---------- rastreio de abertura/fechamento ----------
    const query = e.requestInfo().query || {}
    const opportunityId =
      typeof query.opportunity === 'string' ? query.opportunity.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(opportunityId)) {
      return e.badRequestError('Informe a oportunidade (opportunity).')
    }

    // acesso: mesma regra da leitura da solucao
    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      return e.notFoundError('Oportunidade nao encontrada.')
    }
    const role = e.auth.getString('role')
    const ehDono = oportunidade.getString('responsible_user_id') === e.auth.id
    const acessoAmplo = role === 'admin' || role === 'gestao' || role === 'aprovador'
    // Fixture de prova liberada a qualquer autenticado (migration 0072).
    const ehProva = oportunidade.getString('origin') === 'prova interna'
    if (!ehDono && !acessoAmplo && !ehProva) {
      return e.forbiddenError('Você não tem acesso a esta oportunidade.')
    }

    // a solucao da oportunidade (uma em rascunho por oportunidade)
    let run = null
    try {
      const runs = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + opportunityId.replace(/'/g, "''") + "'",
        '-created',
        1,
        0,
      )
      run = runs.length > 0 ? runs[0] : null
    } catch (_) {
      run = null
    }

    if (!run) {
      return e.json(200, {
        opportunityId: opportunityId,
        runId: null,
        status: null,
        today: brasiliaToday(),
        ...summarizePendencies([]),
        canConfirm: false,
        message: 'Esta oportunidade ainda nao tem solucao tecnica montada.',
      })
    }

    // monta o estado para o guard: itens, snapshot e versoes vivas
    let itens = []
    try {
      itens = JSON.parse(run.getString('solution_items') || '[]')
    } catch (_) {
      itens = []
    }
    let snapshot = {}
    try {
      snapshot = JSON.parse(run.getString('composition_snapshot') || '{}')
    } catch (_) {
      snapshot = {}
    }

    const versions = {}
    for (let i = 0; i < itens.length; i++) {
      const vid = itens[i].composition_version_id
      if (!vid || versions[vid]) continue
      try {
        const v = $app.findRecordById('composition_versions', vid)
        versions[vid] = {
          status: v.getString('status'),
          valid_from: v.getString('valid_from'),
          valid_until: v.getString('valid_until'),
        }
      } catch (_) {
        // ausente do banco: o guard trata como inativa
      }
    }

    // parametros informados: a fonte e a memoria do CALCULO.
    // Foi ele que recebeu os valores e conferiu as faixas. Antes daqui lia-se
    // `run.input_values`, campo que nada no projeto grava e que nem existe na
    // colecao (conferido em 07/12/2026): o mapa vinha vazio, todo parametro
    // obrigatorio aparecia ausente e `canConfirm` ficava false PARA SEMPRE,
    // o que tornaria o congelamento (T2.9) impossivel.
    let memoriaDoCalculo = null
    try {
      const brutoMemoria = run.getString('confirm_memory')
      memoriaDoCalculo = brutoMemoria ? JSON.parse(brutoMemoria) : null
    } catch (_) {
      memoriaDoCalculo = null
    }
    const values = valuesFromCalculation(memoriaDoCalculo)
    // Compatibilidade: solucao antiga que tenha `input_values` gravado segue
    // valendo. O que o calculo nao registrou nao e inventado aqui.
    try {
      const guardados = run.getString('input_values')
      if (guardados) {
        const legado = JSON.parse(guardados)
        for (const vidLegado in legado) {
          if (!values[vidLegado]) values[vidLegado] = legado[vidLegado]
        }
      }
    } catch (_) {
      // campo ausente em run antigo
    }

    // gate de prontidao: aprovado hoje?
    let gateApproved = null
    try {
      const gates = $app.findRecordsByFilter('phase2_readiness', '', '-created', 1, 0)
      if (gates.length > 0) {
        gateApproved = gates[0].getString('status') === 'aprovado'
      }
    } catch (_) {
      gateApproved = null
    }

    const estado = {
      solution: {
        id: run.id,
        family: run.getString('family'),
        status: run.getString('status'),
        items: itens,
      },
      snapshot: snapshot,
      versions: versions,
      values: values,
      gateApproved: gateApproved,
      reconfirmationsOpen: lerReconfirmacoesDoRun(run),
      quantitiesEntered: false,
    }

    const derivadas = derivePendencies(estado)

    // ---------- persistir o rastreio ----------
    // Aberta: cria se nao existe; preserva o opened_at original.
    // Fechada: marca closed_at nas que sumiram.
    let abertas = []
    try {
      abertas = $app.findRecordsByFilter(
        'dimensioning_pendencies',
        "run_id = '" + run.id.replace(/'/g, "''") + "' && closed_at = ''",
        '',
        200,
        0,
      )
    } catch (_) {
      abertas = []
    }

    const chaveDe = (kind, campo) => kind + '|' + campo
    const existentes = {}
    for (let i = 0; i < abertas.length; i++) {
      existentes[chaveDe(abertas[i].getString('kind'), abertas[i].getString('field'))] = abertas[i]
    }

    const vistas = {}
    let criadas = 0
    let fechadas = 0

    for (let i = 0; i < derivadas.length; i++) {
      const p = derivadas[i]
      const chave = chaveDe(p.kind, p.field)
      vistas[chave] = true
      if (existentes[chave]) {
        // ja aberta: o opened_at e o owner originais valem (RNF-05)
        continue
      }
      try {
        const novo = new Record($app.findCollectionByNameOrId('dimensioning_pendencies'))
        novo.set('run_id', run.id)
        novo.set('kind', p.kind)
        novo.set('field', p.field)
        novo.set('item_index', p.itemIndex)
        novo.set('message', p.message)
        novo.set('owner', PENDING_OWNERS.indexOf(p.owner) >= 0 ? p.owner : 'Engenharia')
        novo.set('opened_at', new Date().toISOString())
        novo.set('blocks', p.blocks === true)
        novo.set('origin_route', p.originRoute || '')
        $app.save(novo)
        criadas++
      } catch (_) {
        // se a gravacao do rastreio falhar, a PENDENCIA continua valendo:
        // o guard e a fonte, a colecao e memoria. Nunca esconder a pendencia
        // por causa de um erro de escrita do rastreio.
      }
    }

    for (const chave in existentes) {
      if (vistas[chave]) continue
      try {
        const velho = existentes[chave]
        velho.set('closed_at', new Date().toISOString())
        $app.save(velho)
        fechadas++
      } catch (_) {
        // idem: falha de rastreio nao muda a lista derivada
      }
    }

    // a data de abertura mostrada vem do rastreio, nao de "agora"
    let abertasDepois = []
    try {
      abertasDepois = $app.findRecordsByFilter(
        'dimensioning_pendencies',
        "run_id = '" + run.id.replace(/'/g, "''") + "' && closed_at = ''",
        'opened_at',
        200,
        0,
      )
    } catch (_) {
      abertasDepois = []
    }
    const dataDe = {}
    for (let i = 0; i < abertasDepois.length; i++) {
      dataDe[chaveDe(abertasDepois[i].getString('kind'), abertasDepois[i].getString('field'))] = {
        openedAt: abertasDepois[i].getString('opened_at'),
        owner: abertasDepois[i].getString('owner'),
      }
    }
    for (let i = 0; i < derivadas.length; i++) {
      const chave = chaveDe(derivadas[i].kind, derivadas[i].field)
      if (dataDe[chave]) {
        derivadas[i].openedAt = dataDe[chave].openedAt
        derivadas[i].owner = dataDe[chave].owner
      } else {
        derivadas[i].openedAt = new Date().toISOString()
      }
    }

    const resumo = summarizePendencies(derivadas)
    return e.json(200, {
      opportunityId: opportunityId,
      runId: run.id,
      status: run.getString('status'),
      today: brasiliaToday(),
      total: resumo.total,
      blocking: resumo.blocking,
      warnings: resumo.warnings,
      canConfirm: resumo.canConfirm,
      pendencies: resumo.pendencies,
      tracking: { created: criadas, closed: fechadas },
    })
  },
  $apis.requireAuth(),
)
