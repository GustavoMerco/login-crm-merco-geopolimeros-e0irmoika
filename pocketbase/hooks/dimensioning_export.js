// T2.23 - GET /backend/v1/dimensioning/export (SPEC-2-008; CA-2-16)
//
// Exporta a memoria tecnica de uma versao CONGELADA: JSON com tudo, TRES CSVs
// para conferencia humana, num ZIP, com SHA-256 por arquivo e recibo.
//
// POR QUE SO O CONGELADO
// Exportar rascunho seria exportar uma opiniao. O congelado e o documento que
// alguem aprovou; e ele que sai. Se a solucao nao esta congelada, a rota recusa
// com a razao em vez de gerar um arquivo que pareceria aprovado.
//
// POR QUE TRES CSVs (decisao do Paulo, 08/12/2026)
// O congelado tem 4 niveis aninhados (item -> composicao -> recurso/entrada ->
// passo). Um CSV so obriga a escolher um nivel e perder o outro. Tres arquivos
// no mesmo download deixam as tres conferencias possiveis sem abrir o JSON:
//   - quantitativos.csv: "o insumo esta certo?"  (uma linha por item x recurso)
//   - passos.csv:        "de onde veio esse numero?" (uma linha por passo)
//   - ajustes.csv:       "quem mudou o que, e por que?" (uma linha por ajuste)
//
// O ajustes.csv nasceu de um achado do Paulo (08/12/2026): "o arquivo em excel
// nao colocou o historico de quem fez a mudanca". O historico existia so no
// JSON, com o autor como ID cru - e quem confere pela planilha nao via nem que
// o valor tinha sido alterado. Historico de alteracao E' memoria tecnica.
//
// POR QUE O HASH E POR ARQUIVO, E NAO DO ZIP
// O ZIP carrega data/hora nos cabecalhos: gerar de novo da bytes diferentes
// ainda que o conteudo seja identico, entao o hash do ZIP nao serve para
// conferir nada. O hash de cada arquivo, sim: a pessoa extrai e roda
// `sha256sum quantitativos.csv` e compara com o recibo.
//
// ZERO require, TUDO INLINE NO CALLBACK: o runtime do Skip nao resolve modulo
// local em nenhuma forma E o QA reprova declaracao de topo referenciada dentro
// do callback ("callbacks run in a separate VM pool"). O ZIP e escrito a mao
// (metodo store) porque o runtime nao tem CRC32 nem biblioteca de compressao.

routerAdd(
  'GET',
  '/backend/v1/dimensioning/export',
  (e) => {
    // ---------- CRC32 (o ZIP exige; o runtime nao tem) ----------
    const TABELA_CRC = (() => {
      const t = []
      for (let n = 0; n < 256; n++) {
        let c = n
        for (let k = 0; k < 8; k++) {
          c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        }
        t.push(c >>> 0)
      }
      return t
    })()

    const crc32 = (bytes) => {
      let c = 0xffffffff
      for (let i = 0; i < bytes.length; i++) {
        c = TABELA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
      }
      return (c ^ 0xffffffff) >>> 0
    }

    const utf8 = (texto) => new TextEncoder().encode(texto)

    // ---------- escritor de ZIP (metodo store) ----------
    const u16 = (n) => [n & 0xff, (n >>> 8) & 0xff]
    const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]

    // Data/hora FIXAS no formato MS-DOS (01/01/2026): fixar faz o ZIP ser
    // reproduzivel - os mesmos dados geram os mesmos bytes, e a conferencia do
    // hash nao depende do minuto em que se exportou.
    const DOS_HORA = 0
    const DOS_DATA = ((2026 - 1980) << 9) | (1 << 5) | 1

    const montarZip = (arquivos) => {
      const partes = []
      const central = []
      let offset = 0

      for (const arq of arquivos) {
        const nome = utf8(arq.nome)
        const dados = arq.bytes
        const crc = crc32(dados)

        const local = [].concat(
          u32(0x04034b50),
          u16(20),
          u16(0x0800),
          u16(0),
          u16(DOS_HORA),
          u16(DOS_DATA),
          u32(crc),
          u32(dados.length),
          u32(dados.length),
          u16(nome.length),
          u16(0),
        )
        partes.push(new Uint8Array(local), nome, dados)

        const cd = [].concat(
          u32(0x02014b50),
          u16(20),
          u16(20),
          u16(0x0800),
          u16(0),
          u16(DOS_HORA),
          u16(DOS_DATA),
          u32(crc),
          u32(dados.length),
          u32(dados.length),
          u16(nome.length),
          u16(0),
          u16(0),
          u16(0),
          u16(0),
          u32(0),
          u32(offset),
        )
        central.push(new Uint8Array(cd), nome)

        offset += local.length + nome.length + dados.length
      }

      const cdBytes = central.reduce((n, p) => n + p.length, 0)
      const fim = new Uint8Array(
        [].concat(
          u32(0x06054b50),
          u16(0),
          u16(0),
          u16(arquivos.length),
          u16(arquivos.length),
          u32(cdBytes),
          u32(offset),
          u16(0),
        ),
      )

      const tudo = partes.concat(central, [fim])
      const total = tudo.reduce((n, p) => n + p.length, 0)
      const saida = new Uint8Array(total)
      let pos = 0
      for (const p of tudo) {
        saida.set(p, pos)
        pos += p.length
      }
      return saida
    }

    // ---------- decimal exato (a mesma regra da T2.21) ----------
    // Nada de float: 0.1 + 0.2 em double da 0.30000000000000004 e a planilha do
    // engenheiro diria 0.30. A aritmetica e sobre inteiros escalados.
    const dec = (bruto) => {
      const t = String(bruto === null || bruto === undefined ? '' : bruto).trim()
      if (!t) return null
      const norm = t.replace(',', '.')
      if (!/^-?\d+(\.\d+)?$/.test(norm)) return null
      const neg = norm.charAt(0) === '-'
      const sem = neg ? norm.slice(1) : norm
      const partes = sem.split('.')
      const frac = partes.length > 1 ? partes[1] : ''
      return { int: BigInt((neg ? '-' : '') + (partes[0] || '0') + frac), scale: frac.length }
    }

    const fmtDec = (int, scale) => {
      // Sem zero inutil no fim: 1100 x 1.5 tem de sair 1650, nao 1650.0.
      if (scale === 0) return int.toString()
      const neg = int < BigInt(0)
      const abs = neg ? -int : int
      const d = abs.toString().padStart(scale + 1, '0')
      const corte = d.length - scale
      const inteiro = d.slice(0, corte)
      const frac = d.slice(corte).replace(/0+$/, '')
      return (neg ? '-' : '') + inteiro + (frac ? '.' + frac : '')
    }

    const multiplicar = (a, b) => {
      const pa = dec(a)
      const pb = dec(b)
      if (!pa || !pb) return null
      return { int: pa.int * pb.int, scale: pa.scale + pb.scale }
    }

    // ---------- CSV ----------
    // Separador ";" porque no Excel pt-BR a virgula e decimal: com ",", a
    // planilha joga a linha inteira numa coluna so e o arquivo "nao abre".
    const csv = (linhas) =>
      linhas
        .map((l) =>
          l
            .map((celula) => {
              const v = String(celula === null || celula === undefined ? '' : celula)
              return v.indexOf(';') >= 0 || v.indexOf('"') >= 0 || v.indexOf('\n') >= 0
                ? '"' + v.replace(/"/g, '""') + '"'
                : v
            })
            .join(';'),
        )
        .join('\r\n') + '\r\n'

    const auditar = (action, outcome, details) => {
      try {
        $app.runInTransaction((txApp) => {
          const a = new Record(txApp.findCollectionByNameOrId('audit_logs'))
          a.set('actor_id', e.auth.id)
          a.set('action', action)
          a.set('resource', 'dimensioning_export_receipts')
          a.set('outcome', outcome)
          a.set('details', details)
          a.set('retention_days', 730)
          txApp.save(a)
        })
      } catch (_) {
        // auditoria nao pode derrubar a exportacao ja feita
      }
    }

    const recusar = (status, motivo, mensagem, extra) => {
      auditar('dimensioning_export_rejected', 'failure', {
        reason: motivo,
        source: 'server_dimensioning_export',
      })
      const corpo = { error: mensagem, reason: motivo }
      if (extra) for (const k in extra) corpo[k] = extra[k]
      return e.json(status, corpo)
    }

    // ---------- 1) formato ----------
    const q = e.requestInfo().query || {}
    const oportunidadeId = typeof q.opportunity === 'string' ? q.opportunity.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(oportunidadeId)) {
      return recusar(400, 'opportunity_required', 'Informe a oportunidade da solução.')
    }

    // ---------- 2) acesso ----------
    const role = e.auth.getString('role')
    if (role !== 'engenharia' && role !== 'admin' && role !== 'gestao' && role !== 'aprovador') {
      return recusar(
        403,
        'forbidden_role',
        'Seu perfil não exporta memória técnica. Engenharia, gestão e aprovação exportam; comercial vê a solução sem exportar.',
      )
    }

    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', oportunidadeId)
    } catch (_) {
      return recusar(404, 'opportunity_not_found', 'Oportunidade não encontrada.')
    }

    const ehDono = oportunidade.getString('responsible_user_id') === e.auth.id
    const ehTime = role === 'gestao' || role === 'aprovador' || role === 'admin'
    const ehProva = oportunidade.getString('origin') === 'prova interna'
    if (!ehDono && !ehTime && !ehProva) {
      // 403 e nao 404: "nao existe" e "nao e seu" nao podem ser a mesma resposta
      // (a tela mentiria sobre o motivo). A tentativa fica registrada.
      return recusar(403, 'forbidden', 'Você não tem acesso a esta oportunidade.')
    }

    // ---------- 3) a solucao vigente (regra unica: mais recente por created) ----------
    let run = null
    try {
      const runs = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + oportunidadeId.replace(/'/g, "''") + "'",
        '-created',
        1,
        0,
      )
      run = runs.length > 0 ? runs[0] : null
    } catch (_) {
      run = null
    }
    if (!run) {
      return recusar(409, 'no_solution', 'Esta oportunidade não tem solução para exportar.')
    }

    // ---------- 4) SO O CONGELADO ----------
    if (run.getString('status') !== 'congelado') {
      return recusar(
        409,
        'not_frozen',
        'Só a versão congelada é exportável: é ela que registra o que foi aprovado. Esta solução está em "' +
          run.getString('status') +
          '". Confirme e congele antes de exportar.',
        { status: run.getString('status') },
      )
    }

    let snap = null
    try {
      const bruto = run.getString('frozen_snapshot')
      snap = bruto ? JSON.parse(bruto) : null
    } catch (_) {
      snap = null
    }
    if (!snap) {
      // Congelado sem documento e inconsistencia do dado, nao sucesso vazio.
      return recusar(
        409,
        'snapshot_missing',
        'A versão está marcada como congelada mas o documento não foi encontrado. Não há o que exportar.',
      )
    }

    // ---------- 5) exportacao VAZIA nao e valida ----------
    const itens = Array.isArray(snap.itens) ? snap.itens : []
    const resultados =
      snap.calculo && Array.isArray(snap.calculo.resultados) ? snap.calculo.resultados : []
    if (itens.length === 0 || resultados.length === 0) {
      return recusar(
        409,
        'export_empty',
        'O documento congelado está sem itens ou sem memória de cálculo. Um arquivo vazio não prova nada e não será gerado.',
        { itens: itens.length, resultados: resultados.length },
      )
    }

    // ---------- 6) quem exporta e quem confirmou, por NOME ----------
    // O congelado guarda o ID. Num arquivo que circula fora do sistema, ID nao
    // diz nada a quem le; o nome diz. O ID fica junto, para rastreio.
    const nomeDe = (id) => {
      if (!id) return { nome: '', id: '' }
      try {
        const u = $app.findRecordById('users', id)
        const nome = u.getString('name') || u.getString('email') || ''
        return { nome: nome, id: id }
      } catch (_) {
        return { nome: '(usuário não encontrado)', id: id }
      }
    }

    const confirmacao = snap.confirmacao || {}
    const autorConfirmacao = nomeDe(confirmacao.confirmadoPor)
    const autorExport = nomeDe(e.auth.id)
    const exportadoEm = new Date().toISOString()

    // ---------- 7) composicoes por versao ----------
    const comps = snap.composicoes || {}
    const compDe = (vid) => {
      const c = comps[vid]
      if (!c) return null
      // inputs/resources vem como STRING JSON no snapshot (foi assim que a T2.9
      // gravou): quem le precisa saber, senao `.map` estoura.
      let inputs = c.inputs
      let resources = c.resources
      try {
        if (typeof inputs === 'string') inputs = JSON.parse(inputs)
      } catch (_) {
        inputs = []
      }
      try {
        if (typeof resources === 'string') resources = JSON.parse(resources)
      } catch (_) {
        resources = []
      }
      return {
        code: c.code,
        version: c.version,
        family: c.family,
        status: c.status,
        outputUnit: c.outputUnit,
        precision: c.precision,
        rounding: c.rounding,
        validFrom: c.validFrom,
        validUntil: c.validUntil,
        homologatedAt: c.homologatedAt,
        fixtureRef: c.fixtureRef,
        inputs: Array.isArray(inputs) ? inputs : [],
        resources: Array.isArray(resources) ? resources : [],
      }
    }

    // ---------- ajustes: quem mudou o que, de quanto para quanto e por que ----------
    // O congelado guarda o ID de quem ajustou. Num documento que sai do sistema,
    // o ID nao identifica ninguem - o HISTORICO de quem fez a mudanca e' parte da
    // memoria tecnica (RNF-08). Resolve para nome e mantem o ID para rastreio.
    const montarAjuste = (a, versaoDaRun) => {
      const autor = nomeDe(a.author)
      return {
        ajusteId: a.id,
        versao: versaoDaRun === null ? null : versaoDaRun,
        caminho: a.path,
        valorOriginal: a.original,
        valorNovo: a.novo,
        unidade: a.unit,
        motivo: a.reason,
        versaoConteudo: a.contentVersion,
        autor: autor.nome,
        autorId: autor.id,
        quando: a.created,
      }
    }

    const ajustesDoDocumento = (snap.ajustes || []).map((a) => montarAjuste(a, snap.versao))

    // ---------- cadeia de versoes anteriores ----------
    // O caso tem varias versoes (clone sobre clone). O documento exporta a
    // VIGENTE - e os ajustes das anteriores simplesmente nao apareciam, o que
    // fazia "onde esta o ajuste que eu fiz?" ser uma pergunta sem resposta no
    // papel. Ele nao sumiu: foi feito em outra versao.
    //
    // A cadeia segue `cloned_from` de tras para frente, com limite de saltos
    // para o caso de um ciclo no dado (nao travar a exportacao por isso).
    const versoesAnteriores = []
    let cursor = run.getString('cloned_from') || ''
    let saltos = 0
    const visitados = {}
    while (cursor && saltos < 50 && !visitados[cursor]) {
      visitados[cursor] = true
      saltos++
      let r2 = null
      try {
        r2 = $app.findRecordById('dimensioning_runs', cursor)
      } catch (_) {
        r2 = null
      }
      if (!r2) break

      let ajustesDaRun = []
      try {
        const regs = $app.findRecordsByFilter(
          'dimensioning_adjustments',
          "run_id = '" + r2.id + "'",
          'created',
          200,
          0,
        )
        for (const a of regs) {
          ajustesDaRun.push(
            montarAjuste(
              {
                id: a.id,
                path: a.getString('result_path'),
                original: a.getString('original_value'),
                novo: a.getString('new_value'),
                unit: a.getString('unit'),
                reason: a.getString('reason'),
                contentVersion: a.getInt('content_version'),
                author: a.getString('created_by'),
                created: a.getString('created'),
              },
              r2.getInt('frozen_version') || r2.getInt('confirm_version') || null,
            ),
          )
        }
      } catch (_) {
        ajustesDaRun = []
      }

      versoesAnteriores.push({
        runId: r2.id,
        status: r2.getString('status'),
        versao: r2.getInt('frozen_version') || r2.getInt('confirm_version') || null,
        criadoEm: r2.getString('created'),
        congeladoEm: r2.getString('frozen_at') || '',
        ajustes: ajustesDaRun,
      })

      cursor = r2.getString('cloned_from') || ''
    }

    // ======================= JSON =======================
    // O documento completo. Quem precisa do detalhe abre este.
    const documento = {
      documento: 'Memória técnica de dimensionamento',
      aviso:
        'Exportação de memória técnica de versão congelada. Não é proposta comercial e não contém custo nem preço.',
      versao: snap.versao,
      familia: snap.familia,
      congeladoEm: snap.congeladoEm,
      status: run.getString('status'),
      confirmacao: {
        versaoConfirmada: confirmacao.versaoConfirmada,
        confirmadoEm: confirmacao.confirmadoEm,
        confirmadoPor: autorConfirmacao.nome,
        confirmadoPorId: autorConfirmacao.id,
        justificativa: confirmacao.justificativa,
      },
      exportacao: {
        exportadoEm: exportadoEm,
        exportadoPor: autorExport.nome,
        exportadoPorId: autorExport.id,
        origem: 'server_dimensioning_export',
      },
      itens: itens.map((it) => {
        const comp = compDe(it.composition_version_id) || {}
        return {
          ordem: it.order,
          codigo: it.code,
          versao: it.version,
          familia: it.family,
          quantidade: it.quantity,
          unidade: it.quantity_unit,
          justificativa: it.justification,
          composicao: {
            codigo: comp.code,
            versao: comp.version,
            status: comp.status,
            unidadeSaida: comp.outputUnit,
            precisao: comp.precision,
            arredondamento: comp.rounding,
            vigenciaDe: comp.validFrom,
            vigenciaAte: comp.validUntil,
            homologadoEm: comp.homologatedAt,
            referenciaFixture: comp.fixtureRef,
            entradas: comp.inputs,
            recursos: comp.resources,
          },
        }
      }),
      calculo: {
        calculadoEm: snap.calculo.calculadoEm,
        familia: snap.calculo.familia,
        resultados: resultados.map((r) => ({
          ordem: r.order,
          codigo: r.code,
          versao: r.version,
          composicaoVersaoId: r.compositionVersionId,
          entradas: r.entradas,
          passos: r.passos,
          bruto: r.bruto,
          precisao: r.precisao,
          arredondamento: r.arredondamento,
          resultado: r.resultado,
          exato: r.exato,
        })),
      },
      ajustes: ajustesDoDocumento,
      // A CADEIA: o historico das versoes que esta substituiu. Sem isso, um
      // ajuste feito numa versao anterior (ou num teste) parecia ter sumido.
      versoesAnteriores: versoesAnteriores,
      // LNHAGEM: de qual versao esta nasceu. Sem isso, uma versao que veio de
      // clone parece ter nascido do nada, e nao se refaz a cadeia.
      linhagem: snap.linhagem || { veioDeRun: '', clonadoEm: '' },
      // RECONFIRMACAO: o que foi conferido A MAO nesta versao, por quem, quando
      // e com que fonte. E' a diferenca entre "conferido hoje" e "herdado".
      reconfirmacoes: (snap.reconfirmacoes || []).map((r) => {
        const autor = nomeDe(r.confirmedBy)
        return {
          tipo: r.kind,
          rotulo: r.label,
          campo: r.field,
          status: r.status,
          pendenteDeCorrecao: r.stale === true,
          mensagem: r.message,
          responsavel: r.owner,
          confirmadoPor: autor.nome,
          confirmadoPorId: autor.id,
          confirmadoEm: r.confirmedAt || '',
          fonte: r.source || '',
        }
      }),
      pendenciasNoCongelamento: snap.pendenciasNoCongelamento || [],
    }

    // ======================= CSV 1: quantitativos =======================
    // "o insumo esta certo?" - uma linha por item x recurso, com a origem.
    const linhasQ = [
      [
        'item',
        'codigo',
        'versao_composicao',
        'quantidade',
        'unidade_quantidade',
        'recurso',
        'unidade_recurso',
        'coeficiente',
        'quantidade_recurso',
        'unidade_resultado',
        'resultado_item',
        'fonte_recurso',
      ],
    ]
    let recursosContados = 0
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i]
      const comp = compDe(it.composition_version_id) || { resources: [] }
      const res = comp.resources || []
      const qtd = it.quantity === null || it.quantity === undefined ? '' : String(it.quantity)
      let resultadoItem = ''
      for (let k = 0; k < resultados.length; k++) {
        if (String(resultados[k].compositionVersionId) === String(it.composition_version_id)) {
          resultadoItem = (resultados[k].resultado || {}).valor || ''
          break
        }
      }
      if (res.length === 0) {
        // Item sem recurso declarado: linha propria, senao ele desaparece do
        // arquivo e parece que nao existe.
        linhasQ.push([
          it.order,
          it.code,
          it.version,
          qtd,
          it.quantity_unit,
          '',
          '',
          '',
          '',
          '',
          resultadoItem,
          '',
        ])
        continue
      }
      for (let r2 = 0; r2 < res.length; r2++) {
        const rec = res[r2] || {}
        // quantidade do recurso = quantidade do item x coeficiente, EXATO
        let qtdRecurso = ''
        const v = multiplicar(qtd, String(rec.coefficient))
        if (v) qtdRecurso = fmtDec(v.int, v.scale)
        linhasQ.push([
          it.order,
          it.code,
          it.version,
          qtd,
          it.quantity_unit,
          rec.id,
          rec.unit,
          rec.coefficient,
          qtdRecurso,
          it.output_unit,
          resultadoItem,
          // De onde vem o coeficiente ("demonstracao", "proposta X"): sem isso
          // o insumo aparece na planilha sem procedencia.
          rec.source || '',
        ])
        recursosContados++
      }
    }

    // ======================= CSV 2: passos =======================
    const linhasP = [
      [
        'item',
        'codigo',
        'passo',
        'operacao',
        'valor_a',
        'unidade_a',
        'origem_a',
        'valor_b',
        'unidade_b',
        'origem_b',
        'resultado',
        'unidade_resultado',
        'exato',
      ],
    ]
    let passosContados = 0
    for (let i = 0; i < resultados.length; i++) {
      const r = resultados[i]
      const passos = Array.isArray(r.passos) ? r.passos : []
      if (passos.length === 0) {
        linhasP.push([
          r.order,
          r.code,
          '',
          '(sem passo registrado)',
          '',
          '',
          '',
          '',
          '',
          '',
          (r.resultado || {}).valor || '',
          (r.resultado || {}).unidade || '',
          r.exato === true ? 'sim' : 'nao',
        ])
        continue
      }
      for (let p = 0; p < passos.length; p++) {
        const s = passos[p] || {}
        const a = s.a || {}
        const b = s.b || {}
        const res2 = s.resultado || {}
        linhasP.push([
          r.order,
          r.code,
          s.passo,
          s.operacao,
          a.valor,
          a.unidade,
          a.origem,
          b.valor,
          b.unidade,
          b.origem,
          res2.valor,
          res2.unidade,
          s.exato === true ? 'sim' : 'nao',
        ])
        passosContados++
      }
    }

    // ======================= CSV 3: ajustes (historico) =======================
    // "quem mudou o que, e por que?" - uma linha por ajuste.
    const linhasA = [
      [
        'ordem',
        'versao',
        'origem',
        'ajuste_id',
        'caminho',
        'valor_original',
        'valor_novo',
        'unidade',
        'motivo',
        'versao_conteudo',
        'autor',
        'autor_id',
        'quando',
      ],
    ]
    // Primeiro os desta versao, depois os das anteriores - em ordem de leitura.
    const todosAjustes = ajustesDoDocumento.map((a) => ({ a: a, origem: 'versao atual' }))
    for (let i = 0; i < versoesAnteriores.length; i++) {
      const v = versoesAnteriores[i]
      for (let k = 0; k < v.ajustes.length; k++) {
        todosAjustes.push({
          a: v.ajustes[k],
          origem: 'versao ' + (v.versao === null ? '?' : v.versao) + ' (' + v.criadoEm + ')',
        })
      }
    }
    for (let i = 0; i < todosAjustes.length; i++) {
      const a = todosAjustes[i].a
      linhasA.push([
        i + 1,
        a.versao === null ? '' : a.versao,
        todosAjustes[i].origem,
        a.ajusteId,
        a.caminho,
        a.valorOriginal,
        a.valorNovo,
        a.unidade,
        a.motivo,
        a.versaoConteudo,
        a.autor,
        a.autorId,
        a.quando,
      ])
    }

    const csvQuant = csv(linhasQ)
    const csvPassos = csv(linhasP)
    const csvAjustes = csv(linhasA)
    const jsonTexto = JSON.stringify(documento, null, 2)

    // ---------- 8) hashes (por arquivo - o do ZIP nao serve) ----------
    const bytesJson = utf8(jsonTexto)
    const bytesQ = utf8(csvQuant)
    const bytesP = utf8(csvPassos)
    const bytesA = utf8(csvAjustes)

    const hashJson = $security.sha256(jsonTexto)
    const hashQ = $security.sha256(csvQuant)
    const hashP = $security.sha256(csvPassos)
    const hashA = $security.sha256(csvAjustes)

    // ---------- 9) recibo DENTRO do zip ----------
    // Assim o arquivo se prova sozinho, sem depender do banco de quem exportou.
    const recibo = {
      recibo: 'Exportação de memória técnica',
      versaoCongelada: snap.versao,
      oportunidade: {
        id: oportunidade.id,
        cliente: oportunidade.getString('customer_name') || '',
        local: oportunidade.getString('location') || '',
        familia: oportunidade.getString('service_family') || '',
      },
      familia: snap.familia,
      congeladoEm: snap.congeladoEm,
      confirmadoPor: autorConfirmacao.nome,
      confirmadoEm: confirmacao.confirmadoEm,
      exportadoEm: exportadoEm,
      exportadoPor: autorExport.nome,
      arquivos: [
        { nome: 'memoria-tecnica.json', bytes: bytesJson.length, sha256: hashJson },
        { nome: 'quantitativos.csv', bytes: bytesQ.length, sha256: hashQ },
        { nome: 'passos.csv', bytes: bytesP.length, sha256: hashP },
        { nome: 'ajustes.csv', bytes: bytesA.length, sha256: hashA },
      ],
      conferir: 'sha256sum <arquivo> em cada arquivo extraído deve dar o hash acima.',
      aviso: 'Memória técnica. Não é proposta comercial; não contém custo nem preço.',
    }
    const bytesRecibo = utf8(JSON.stringify(recibo, null, 2))

    // ---------- 10) ZIP ----------
    const zip = montarZip([
      { nome: 'memoria-tecnica.json', bytes: bytesJson },
      { nome: 'quantitativos.csv', bytes: bytesQ },
      { nome: 'passos.csv', bytes: bytesP },
      { nome: 'ajustes.csv', bytes: bytesA },
      { nome: 'RECIBO.json', bytes: bytesRecibo },
    ])

    const limpo = (t) =>
      String(t || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
    const rotulo = limpo(oportunidade.getString('customer_name')) || oportunidade.id
    const nomeArquivo = 'memoria-tecnica-' + rotulo + '-v' + snap.versao + '.zip'

    // ---------- 11) recibo de auditoria ----------
    const hashConteudo = $security.sha256(hashJson + hashQ + hashP + hashA)

    try {
      $app.runInTransaction((txApp) => {
        const r = new Record(txApp.findCollectionByNameOrId('dimensioning_export_receipts'))
        r.set('run_id', run.id)
        r.set('opportunity_id', oportunidade.id)
        r.set('frozen_version', snap.versao)
        r.set('format', 'zip')
        r.set('payload_hash', hashConteudo)
        r.set('payload_bytes', zip.length)
        r.set('counts', {
          itens: itens.length,
          recursos: recursosContados,
          passos: passosContados,
          ajustes: (snap.ajustes || []).length,
          reconfirmacoes: (snap.reconfirmacoes || []).length,
          json_sha256: hashJson,
          quantitativos_sha256: hashQ,
          passos_sha256: hashP,
          ajustes_sha256: hashA,
        })
        r.set('result', 'sucesso')
        r.set('created_by', e.auth.id)
        txApp.save(r)
      })
    } catch (err) {
      // Sem recibo a exportacao nao e auditavel: nao se entrega o arquivo.
      return recusar(
        500,
        'receipt_failed',
        'Não foi possível registrar o recibo da exportação, então o arquivo não foi entregue. Tente de novo.',
        { detail: String(err).slice(0, 300) },
      )
    }

    auditar('dimensioning_export', 'success', {
      runId: run.id,
      opportunityId: oportunidade.id,
      versao: snap.versao,
      itens: itens.length,
      bytes: zip.length,
      hash: hashConteudo,
      source: 'server_dimensioning_export',
    })

    // ---------- 12) entrega binaria ----------
    e.response.header().set('Content-Type', 'application/zip')
    e.response
      .header()
      .set('Content-Disposition', 'attachment; filename="' + nomeArquivo.replace(/"/g, '') + '"')
    e.response.header().set('X-Content-SHA256', hashConteudo)
    e.response.header().set('X-Frozen-Version', String(snap.versao))
    return e.blob(200, 'application/zip', zip)
  },
  $apis.requireAuth(),
)
