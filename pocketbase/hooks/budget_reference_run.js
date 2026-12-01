// T2.19 - POST /backend/v1/budget-reference-cases/{id}/run
//
// Executa o caso de referencia NA VERSAO EXATA do modelo e compara esperado x
// obtido x diferenca por item (CA-2-13, UX-F2-007). A diferenca e auditada.
//
// NOME DO ARQUIVO: budget_reference_run.js (hook que repete o prefixo da rota
// nao registra rota - 404 provado em 01/12/2026). Uma rota, tudo inline, zero
// require: o calculo e repetido aqui porque o runtime nao carrega lib local.
//
// A comparacao e decimal escalada (inteiros), nunca float: comparar 0.3 com
// "0.1+0.2" em double reprovaria com tolerancia zero por 5.5e-17.
// src/lib/referenceCaseParity.test.ts executa ESTE arquivo e exige o mesmo
// veredito do comparador do cliente.

routerAdd(
  'POST',
  '/backend/v1/budget-reference-cases/{id}/run',
  (e) => {
    const auditar = (action, outcome, details) => {
      const audit = new Record($app.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', action)
      audit.set('resource', 'budget_reference_cases')
      audit.set('outcome', outcome)
      audit.set('details', details)
      audit.set('retention_days', 365)
      $app.save(audit)
    }

    const role = e.auth.getString('role')

    // C14: leitura pela matriz em `modelos`.
    let podeExecutar = false
    if (role === 'admin') {
      podeExecutar = true
    } else {
      try {
        const linhas = $app.findRecordsByFilter(
          'role_permissions',
          "role = '" + role.replace(/'/g, "''") + "' && module = 'modelos'",
          '',
          1,
          0,
        )
        podeExecutar = linhas.length > 0 && linhas[0].getBool('can_view')
      } catch (_) {
        podeExecutar = false
      }
    }
    if (!podeExecutar) {
      return e.forbiddenError(
        'Seu perfil nao tem permissao de leitura em Modelos (matriz de permissoes).',
      )
    }

    const id = e.request.pathValue ? String(e.request.pathValue('id') || '').trim() : ''
    if (!/^[a-z0-9]{15}$/.test(id)) return e.badRequestError('Identificador invalido.')

    let caso
    try {
      caso = $app.findRecordById('budget_reference_cases', id)
    } catch (_) {
      return e.notFoundError('Caso de referencia nao encontrado.')
    }

    const parse = (raw) => {
      try {
        return JSON.parse(raw || '[]')
      } catch (_) {
        return []
      }
    }

    const modelCode = caso.getString('model_code')
    const modelVersion = caso.getInt('model_version')

    // A VERSAO EXATA: se a versao conferida nao existir, o caso nao roda.
    let modelo = null
    try {
      const achados = $app.findRecordsByFilter(
        'budget_models',
        "code = '" + modelCode.replace(/'/g, "''") + "' && version = " + modelVersion,
        '',
        1,
        0,
      )
      modelo = achados.length > 0 ? achados[0] : null
    } catch (_) {
      modelo = null
    }
    if (!modelo) {
      auditar('budget_reference_run', 'failure', {
        reason: 'model_version_missing',
        model_code: modelCode,
        model_version: modelVersion,
        source: 'server_budget_reference_run',
      })
      return e.json(409, {
        error:
          'A versao ' +
          modelVersion +
          ' do modelo ' +
          modelCode +
          ' nao existe mais: o caso de referencia vale para a versao exata.',
        reason: 'model_version_missing',
      })
    }

    const fields = parse(modelo.getString('fields'))
    const items = parse(modelo.getString('items'))
    const values = parse(caso.getString('inputs') || '{}')
    const expected = parse(caso.getString('expected'))

    if (items.length === 0) {
      return e.badRequestError('A versao do modelo nao tem itens definidos.')
    }
    if (expected.length === 0) {
      auditar('budget_reference_run', 'failure', {
        reason: 'expected_empty',
        case: caso.id,
        source: 'server_budget_reference_run',
      })
      return e.badRequestError(
        'O caso nao tem itens esperados: um caso sem referencia nao pode aprovar.',
      )
    }

    // ---------- calculo na versao exata ----------
    const normalizar = function (raw) {
      return String(raw === undefined || raw === null ? '' : raw)
        .trim()
        .replace(/\u00b2/g, '2')
        .replace(/\u00b3/g, '3')
        .replace(/\s+/g, '')
    }

    const arredondar = function (valor, casas, modo) {
      const fator = Math.pow(10, casas)
      const escalado = valor * fator
      const piso = Math.floor(escalado)
      const resto = escalado - piso
      const eps = 1e-9
      let inteiro
      if (modo === 'up') inteiro = resto > eps ? piso + 1 : piso
      else if (modo === 'down') inteiro = piso
      else if (modo === 'half-even') {
        if (Math.abs(resto - 0.5) < eps) inteiro = piso % 2 === 0 ? piso : piso + 1
        else inteiro = resto > 0.5 ? piso + 1 : piso
      } else inteiro = resto >= 0.5 - eps ? piso + 1 : piso
      return inteiro / fator
    }

    const avaliar = function (expr) {
      if (!expr || typeof expr !== 'object') throw new Error('Bloco vazio.')

      if (expr.kind === 'field') {
        const nome = String(expr.field || '').trim()
        if (!nome) throw new Error('Escolha o campo.')
        if (!Object.prototype.hasOwnProperty.call(values, nome)) {
          throw new Error('Informe ' + nome + '; ausencia nao vira zero.')
        }
        const n = Number(String(values[nome]).trim())
        if (!isFinite(n)) throw new Error('Valor invalido em ' + nome + '.')
        return n
      }

      if (expr.kind === 'number') {
        const n = Number(String(expr.value === undefined ? '' : expr.value).trim())
        if (!isFinite(n)) throw new Error('Numero invalido: ' + String(expr.value))
        return n
      }

      if (expr.kind === 'op') {
        const a = avaliar(expr.left)
        const b = avaliar(expr.right)
        if (expr.op === 'add') return a + b
        if (expr.op === 'sub') return a - b
        if (expr.op === 'mul') return a * b
        if (expr.op === 'div') {
          if (b === 0) throw new Error('Divisao por zero na formula.')
          return a / b
        }
        if (expr.op === 'max') return a > b ? a : b
        if (expr.op === 'min') return a < b ? a : b
        throw new Error('Operacao desconhecida: ' + String(expr.op))
      }

      if (expr.kind === 'round') {
        const valor = avaliar(expr.operand)
        const casas = Number(String(expr.places === undefined ? '0' : expr.places).trim())
        if (!isFinite(casas) || casas < 0 || casas > 12 || Math.floor(casas) !== casas) {
          throw new Error('As casas decimais devem ser inteiras entre 0 e 12.')
        }
        return arredondar(valor, casas, expr.op === 'roundUp' ? 'up' : 'down')
      }

      if (expr.kind === 'sqrt') {
        const valor = avaliar(expr.operand)
        if (valor < 0) throw new Error('Nao existe raiz quadrada de numero negativo.')
        return Math.sqrt(valor)
      }

      if (expr.kind === 'if') {
        const nome = String(expr.field || '').trim()
        const alvo = Number(String(expr.value === undefined ? '' : expr.value).trim())
        if (!Object.prototype.hasOwnProperty.call(values, nome)) {
          throw new Error('Informe ' + nome + '; ausencia nao vira zero.')
        }
        const atual = Number(String(values[nome]).trim())
        let cond = false
        if (expr.compare === 'gt') cond = atual > alvo
        else if (expr.compare === 'gte') cond = atual >= alvo
        else if (expr.compare === 'lt') cond = atual < alvo
        else if (expr.compare === 'lte') cond = atual <= alvo
        else throw new Error('Comparacao desconhecida.')
        return avaliar(cond ? expr.then : expr.otherwise)
      }

      throw new Error('Tipo de bloco desconhecido.')
    }

    // Campos opcionais vazios nao sao falha (mesma regra da T2.18).
    const opcionaisVazios = []
    const obrigatorioVazio = []
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]
      const raw = Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name] : undefined
      const preenchido = raw !== undefined && raw !== null && String(raw).trim() !== ''
      if (preenchido) continue
      if (f.required === true) obrigatorioVazio.push(f.name)
      else opcionaisVazios.push(f.name)
    }

    const camposUsados = function (expr, acc) {
      if (!expr || typeof expr !== 'object') return acc
      if (expr.kind === 'field' && typeof expr.field === 'string') {
        acc[expr.field.trim()] = true
        return acc
      }
      if (expr.kind === 'if' && typeof expr.field === 'string') acc[expr.field.trim()] = true
      camposUsados(expr.left, acc)
      camposUsados(expr.right, acc)
      camposUsados(expr.operand, acc)
      camposUsados(expr.then, acc)
      camposUsados(expr.otherwise, acc)
      return acc
    }

    const calculados = []
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const label = String(item.label || 'item ' + (i + 1))

      if (obrigatorioVazio.length > 0) {
        calculados.push({
          label: label,
          ok: false,
          status: 'falha',
          erro: 'Informe ' + obrigatorioVazio[0] + '; ausencia nao vira zero.',
        })
        continue
      }

      const usados = camposUsados(item.rule, {})
      const falta = opcionaisVazios.filter(function (nome) {
        return usados[nome] === true
      })
      if (falta.length > 0) {
        calculados.push({
          label: label,
          ok: false,
          status: 'nao_informado',
          mensagem: 'Preencha ' + falta.join(', ') + ' para calcular este item.',
        })
        continue
      }

      try {
        const bruto = avaliar(item.rule)
        const casas = typeof item.precision === 'number' ? item.precision : 2
        const modo = item.rounding || 'half-up'
        const valor = arredondar(bruto, casas, modo)
        calculados.push({
          label: label,
          ok: true,
          status: 'calculado',
          resultado: { valor: valor.toFixed(casas), unidade: normalizar(item.output_unit) },
        })
      } catch (err) {
        calculados.push({
          label: label,
          ok: false,
          status: 'falha',
          erro: String(err && err.message ? err.message : err),
        })
      }
    }

    // ---------- comparacao decimal escalada ----------
    const normalizarNumero = function (raw) {
      let texto = String(raw === undefined || raw === null ? '' : raw).trim()
      if (!texto) return ''
      if (texto.indexOf(',') >= 0) texto = texto.replace(/\./g, '').replace(',', '.')
      if (!/^-?\d*(\.\d*)?$/.test(texto)) return ''
      let sinal = ''
      if (texto.charAt(0) === '-') {
        sinal = '-'
        texto = texto.slice(1)
      }
      const partes = texto.split('.')
      let inteiro = partes[0]
      const fracao = partes.length > 1 ? partes[1] : ''
      inteiro = inteiro.replace(/^0+(?=\d)/, '')
      if (inteiro === '') inteiro = '0'
      const soZeros = /^0*$/.test(inteiro) && /^0*$/.test(fracao)
      if (soZeros) return '0'
      return sinal + (fracao ? inteiro + '.' + fracao : inteiro)
    }

    const casasDe = function (valor) {
      const ponto = valor.indexOf('.')
      return ponto < 0 ? 0 : valor.length - ponto - 1
    }

    const escalar = function (valor, casas) {
      const neg = valor.charAt(0) === '-'
      const corpo = neg ? valor.slice(1) : valor
      const partes = corpo.split('.')
      const inteiro = partes[0]
      const fracao = partes.length > 1 ? partes[1] : ''
      const preenchida = (fracao + '000000000000').slice(0, casas)
      const digitos = (inteiro + preenchida).replace(/^0+(?=\d)/, '') || '0'
      return neg && digitos !== '0' ? '-' + digitos : digitos
    }

    const compararEscalados = function (a, b) {
      const negA = a.charAt(0) === '-'
      const negB = b.charAt(0) === '-'
      if (negA !== negB) return negA ? -1 : 1
      const absA = negA ? a.slice(1) : a
      const absB = negB ? b.slice(1) : b
      let r = 0
      if (absA.length !== absB.length) r = absA.length < absB.length ? -1 : 1
      else if (absA !== absB) r = absA < absB ? -1 : 1
      return negA ? -r : r
    }

    const somarEscalados = function (a, b) {
      const negA = a.charAt(0) === '-'
      const negB = b.charAt(0) === '-'
      const absA = negA ? a.slice(1) : a
      const absB = negB ? b.slice(1) : b

      const somar = function (x, y) {
        let i = x.length - 1
        let j = y.length - 1
        let vai = 0
        let saida = ''
        while (i >= 0 || j >= 0 || vai > 0) {
          const d = (i >= 0 ? Number(x.charAt(i)) : 0) + (j >= 0 ? Number(y.charAt(j)) : 0) + vai
          saida = String(d % 10) + saida
          vai = d >= 10 ? 1 : 0
          i--
          j--
        }
        return saida.replace(/^0+(?=\d)/, '') || '0'
      }

      const subtrair = function (x, y) {
        let i = x.length - 1
        let j = y.length - 1
        let empresta = 0
        let saida = ''
        while (i >= 0) {
          let d = Number(x.charAt(i)) - (j >= 0 ? Number(y.charAt(j)) : 0) - empresta
          if (d < 0) {
            d += 10
            empresta = 1
          } else empresta = 0
          saida = String(d) + saida
          i--
          j--
        }
        return saida.replace(/^0+(?=\d)/, '') || '0'
      }

      if (negA === negB) {
        const s = somar(absA, absB)
        return negA && !/^0+$/.test(s) ? '-' + s : s
      }
      const cmp = compararEscalados(absA, absB)
      if (cmp === 0) return '0'
      if (cmp > 0) {
        const d = subtrair(absA, absB)
        return negA ? '-' + d : d
      }
      const d = subtrair(absB, absA)
      return negA ? d : '-' + d
    }

    const desescalar = function (digitos, casas) {
      const neg = digitos.charAt(0) === '-'
      let corpo = neg ? digitos.slice(1) : digitos
      while (corpo.length < casas + 1) corpo = '0' + corpo
      const corte = corpo.length - casas
      const inteiro = corpo.slice(0, corte) || '0'
      const fracao = casas > 0 ? corpo.slice(corte) : ''
      const texto = fracao ? inteiro + '.' + fracao : inteiro
      return normalizarNumero(neg ? '-' + texto : texto)
    }

    const diferencaDecimal = function (a, b) {
      const negB = b === '0' ? '0' : b.charAt(0) === '-' ? b.slice(1) : '-' + b
      const casas = Math.min(12, Math.max(casasDe(a), casasDe(b)))
      return desescalar(somarEscalados(escalar(a, casas), escalar(negB, casas)), casas)
    }

    const toleranciaDe = function (raw) {
      const t = normalizarNumero(raw === undefined || raw === null ? '' : raw)
      if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return '0'
      return t.charAt(0) === '-' ? t.slice(1) : t
    }

    const semSinal = function (v) {
      return v.charAt(0) === '-' ? v.slice(1) : v
    }

    const unidadeCanonica = function (raw) {
      return String(raw === undefined || raw === null ? '' : raw)
        .trim()
        .replace(/\u00b2/g, '2')
        .replace(/\u00b3/g, '3')
        .replace(/\s+/g, '')
    }

    const porLabel = {}
    for (let i = 0; i < calculados.length; i++) {
      porLabel[String(calculados[i].label || '').trim()] = calculados[i]
    }

    const conferencia = []
    let dentro = 0
    let fora = 0
    let ausentes = 0
    let naoCalculados = 0
    let unidadesDivergentes = 0

    for (let i = 0; i < expected.length; i++) {
      const esp = expected[i] || {}
      const label = String(esp.label || '').trim()
      const valorEsperado = normalizarNumero(esp.valor)
      const unidadeEsperada = unidadeCanonica(esp.unidade)
      const tolerancia = toleranciaDe(esp.tolerancia)
      const obtido = porLabel[label]

      const linha = {
        label: label,
        esperado: valorEsperado,
        obtido: '',
        diferenca: '',
        tolerancia: tolerancia,
        unidadeEsperada: unidadeEsperada,
        unidadeObtida: '',
        situacao: 'ausente',
        motivo: '',
      }

      if (!obtido) {
        ausentes++
        linha.motivo = 'O calculo nao devolveu este item.'
        conferencia.push(linha)
        continue
      }

      if (!obtido.ok) {
        naoCalculados++
        linha.situacao = 'nao_calculado'
        linha.motivo = obtido.erro || obtido.mensagem || 'O item nao foi calculado.'
        conferencia.push(linha)
        continue
      }

      const valorObtido = normalizarNumero(obtido.resultado ? obtido.resultado.valor : '')
      const unidadeObtida = unidadeCanonica(obtido.resultado ? obtido.resultado.unidade : '')

      if (!valorObtido) {
        naoCalculados++
        linha.situacao = 'nao_calculado'
        linha.motivo = 'O resultado veio sem numero.'
        conferencia.push(linha)
        continue
      }

      if (unidadeEsperada !== unidadeObtida) {
        unidadesDivergentes++
        linha.obtido = valorObtido
        linha.unidadeObtida = unidadeObtida
        linha.situacao = 'unidade_divergente'
        linha.motivo =
          'Esperado em ' +
          (unidadeEsperada || '(sem unidade)') +
          ', obtido em ' +
          (unidadeObtida || '(sem unidade)') +
          '.'
        conferencia.push(linha)
        continue
      }

      const diferenca = diferencaDecimal(valorObtido, valorEsperado)
      const absoluta = semSinal(diferenca)
      const casas = Math.min(12, Math.max(casasDe(absoluta), casasDe(tolerancia)))
      const ok = compararEscalados(escalar(absoluta, casas), escalar(tolerancia, casas)) <= 0

      if (ok) dentro++
      else fora++

      linha.obtido = valorObtido
      linha.unidadeObtida = unidadeObtida
      linha.diferenca = diferenca
      linha.situacao = ok ? 'dentro' : 'fora'
      if (!ok) linha.motivo = 'Diferenca ' + diferenca + ' acima da tolerancia ' + tolerancia + '.'
      conferencia.push(linha)
    }

    const aprovado =
      expected.length > 0 &&
      fora === 0 &&
      ausentes === 0 &&
      naoCalculados === 0 &&
      unidadesDivergentes === 0 &&
      dentro === expected.length

    let resumo
    if (aprovado) {
      resumo = dentro + ' de ' + expected.length + ' itens dentro da tolerancia.'
    } else {
      const partes = [dentro + ' de ' + expected.length + ' dentro']
      if (fora > 0) partes.push(fora + ' fora')
      if (ausentes > 0) partes.push(ausentes + ' ausente(s)')
      if (naoCalculados > 0) partes.push(naoCalculados + ' nao calculado(s)')
      if (unidadesDivergentes > 0) partes.push(unidadesDivergentes + ' com unidade divergente')
      resumo = partes.join(', ') + '.'
    }

    const resultado = {
      caso: { id: caso.id, label: caso.getString('label'), origens: caso.getString('origem') },
      modelo: { code: modelCode, version: modelVersion },
      inputs: values,
      itens: conferencia,
      dentro: dentro,
      fora: fora,
      ausentes: ausentes,
      naoCalculados: naoCalculados,
      unidadesDivergentes: unidadesDivergentes,
      aprovado: aprovado,
      resumo: resumo,
      executadoEm: new Date().toISOString(),
    }

    // Persiste o resultado e audita: a divergencia e exibida E auditada.
    $app.runInTransaction((txApp) => {
      const atual = txApp.findRecordById('budget_reference_cases', caso.id)
      atual.set('last_run', resultado)
      atual.set('last_run_at', new Date().toISOString())
      atual.set('status', aprovado ? 'aprovado' : 'reprovado')
      txApp.save(atual)

      const audit = new Record(txApp.findCollectionByNameOrId('audit_logs'))
      audit.set('actor_id', e.auth.id)
      audit.set('action', 'budget_reference_run')
      audit.set('resource', 'budget_reference_cases/' + caso.id)
      audit.set('outcome', aprovado ? 'success' : 'failure')
      audit.set('details', {
        model_code: modelCode,
        model_version: modelVersion,
        aprovado: aprovado,
        dentro: dentro,
        fora: fora,
        ausentes: ausentes,
        naoCalculados: naoCalculados,
        unidadesDivergentes: unidadesDivergentes,
        resumo: resumo,
        source: 'server_budget_reference_run',
      })
      audit.set('retention_days', 365)
      txApp.save(audit)
    })

    return e.json(200, resultado)
  },
  $apis.requireAuth(),
)
