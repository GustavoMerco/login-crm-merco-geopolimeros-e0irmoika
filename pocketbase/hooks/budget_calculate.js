// T2.18 - POST /backend/v1/budget-models/calculate
//
// Calcula as quantidades dos itens para os valores da visita. NAO GRAVA NADA.
// TUDO INLINE: o runtime do Skip devolve "Invalid module" em require de arquivo
// local (sonda /diag-require) e recusa funcao de topo usada no callback.
//
// As quantidades nao usam o motor decimal da T2.5 (aquele e para preco, com
// aritmetica exata). Aqui sao contagens e volumes com 0-2 casas, e a paridade e
// provada contra duas propostas reais em src/lib/budgetRealCases.test.ts.

routerAdd(
  'POST',
  '/backend/v1/budget-models/calculate',
  (e) => {
    const role = e.auth.getString('role')
    let permitido = false
    if (role === 'admin') {
      permitido = true
    } else {
      const linhas = $app.findRecordsByFilter(
        'role_permissions',
        "role = '" + role.replace(/'/g, "''") + "' && module = 'modelos'",
        '',
        1,
        0,
      )
      permitido = linhas.length > 0 && linhas[0].getBool('can_view')
    }
    if (!permitido) {
      return e.forbiddenError('Seu perfil nao tem permissao de leitura em Modelos.')
    }

    const body = e.requestInfo().body || {}
    const modelId = typeof body.model_id === 'string' ? body.model_id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(modelId)) return e.badRequestError('Informe o modelo.')

    let r
    try {
      r = $app.findRecordById('budget_models', modelId)
    } catch (_) {
      return e.notFoundError('Modelo nao encontrado.')
    }

    const parse = (raw) => {
      try {
        return JSON.parse(raw || '[]')
      } catch (_) {
        return []
      }
    }

    const valores = body.values && typeof body.values === 'object' ? body.values : {}
    const fields = parse(r.getString('fields'))
    const items = parse(r.getString('items'))
    if (fields.length === 0) return e.badRequestError('O modelo nao tem campos definidos.')
    if (items.length === 0) return e.badRequestError('O modelo nao tem itens definidos.')

    const normalizar = (raw) =>
      String(raw === undefined || raw === null ? '' : raw)
        .trim()
        .replace(/\u00b2/g, '2')
        .replace(/\u00b3/g, '3')
        .replace(/\s+/g, '')

    const arredondar = (valor, casas, modo) => {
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

    const avaliar = (expr) => {
      if (!expr || typeof expr !== 'object') throw new Error('Bloco vazio.')

      if (expr.kind === 'field') {
        const nome = String(expr.field || '').trim()
        if (!nome) throw new Error('Escolha o campo.')
        if (!Object.prototype.hasOwnProperty.call(valores, nome)) {
          throw new Error('Informe ' + nome + '; ausencia nao vira zero.')
        }
        const n = Number(String(valores[nome]).trim())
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
        if (!Object.prototype.hasOwnProperty.call(valores, nome)) {
          throw new Error('Informe ' + nome + '; ausencia nao vira zero.')
        }
        const atual = Number(String(valores[nome]).trim())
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

    const faltando = []
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]
      if (f.required !== true) continue
      const raw = Object.prototype.hasOwnProperty.call(valores, f.name)
        ? valores[f.name]
        : undefined
      if (raw === undefined || raw === null || String(raw).trim() === '') {
        faltando.push({
          campo: f.name,
          codigo: 'input_missing',
          mensagem: 'Informe ' + f.name + ' (' + normalizar(f.unit) + '); ausencia nao vira zero.',
        })
      }
    }
    if (faltando.length > 0) {
      return e.json(400, {
        error: faltando[0].mensagem,
        reason: faltando[0].codigo,
        field: faltando[0].campo,
        modo: 'simulacao',
        aprovacao: false,
        problemas: faltando,
      })
    }

    // Campos opcionais (required: false) que a visita deixou em branco. NAO sao
    // falha: sao secoes que o tecnico ainda nao preencheu. Antes viravam erro
    // vermelho e sujavam a contagem ("5 de 8" com 3 erros falsos) - defeito
    // visto na tela em 01/12/2026.
    const opcionaisVazios = []
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]
      if (f.required === true) continue
      const raw = Object.prototype.hasOwnProperty.call(valores, f.name)
        ? valores[f.name]
        : undefined
      const preenchido = raw !== undefined && raw !== null && String(raw).trim() !== ''
      if (!preenchido) opcionaisVazios.push(f.name)
    }

    // Nomes de campo que a regra le, inclusive dentro de condicoes.
    const camposUsados = (expr, acc) => {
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

    const resultados = []
    let falhas = 0
    let calculados = 0
    let naoInformados = 0
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const label = String(item.label || 'item ' + (i + 1))

      const usados = camposUsados(item.rule, {})
      const falta = opcionaisVazios.filter((nome) => usados[nome] === true)
      if (falta.length > 0) {
        naoInformados++
        resultados.push({
          label: label,
          ok: false,
          status: 'nao_informado',
          faltando: falta,
          mensagem: 'Preencha ' + falta.join(', ') + ' para calcular este item.',
        })
        continue
      }

      try {
        const bruto = avaliar(item.rule)
        const casas = typeof item.precision === 'number' ? item.precision : 2
        const modo = item.rounding || 'half-up'
        const valor = arredondar(bruto, casas, modo)
        calculados++
        resultados.push({
          label: label,
          ok: true,
          status: 'calculado',
          resultado: { valor: valor.toFixed(casas), unidade: normalizar(item.output_unit) },
          bruto: String(bruto),
          precisao: casas,
          arredondamento: modo,
          passos: [],
        })
      } catch (err) {
        falhas++
        resultados.push({
          label: label,
          ok: false,
          status: 'falha',
          erro: String(err && err.message ? err.message : err),
          campo: 'formula',
        })
      }
    }

    return e.json(200, {
      modo: 'simulacao',
      aprovacao: false,
      aviso:
        'Calculo sem gravacao: as quantidades nao foram salvas e nao aprovam nenhuma solucao tecnica.',
      modelo: { id: r.id, code: r.getString('code'), version: r.getInt('version') },
      itens: resultados,
      falhas: falhas,
      calculados: calculados,
      naoInformados: naoInformados,
      total: resultados.length,
      calculadoEm: new Date().toISOString(),
    })
  },
  $apis.requireAuth(),
)
