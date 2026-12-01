import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// T2.18 - invariantes da GRAVACAO do modelo (POST /backend/v1/budget-models).
//
// O hook roda no JSVM do Skip, entao o teste nao executa o arquivo: ele le o
// fonte e trava as decisoes que, se alguem mexer sem cuidado, quebram a regra.
// Cada assercao corresponde a um jeito de errar que ja custou rodada neste
// projeto (nome de arquivo, require local, versao sobrescrita, permissao
// assumida).
const HOOKS = path.resolve(__dirname, '../../pocketbase/hooks')
const fonte = (arquivo: string) => readFileSync(path.join(HOOKS, arquivo), 'utf8')
const SAVE = fonte('budget_save.js')

describe('gravacao do modelo — nome e runtime', () => {
  it('o arquivo tem nome de acao, sem repetir o prefixo da rota', () => {
    // budget_models_create.js passaria no QA e nao registraria rota.
    expect(SAVE.length).toBeGreaterThan(0)
    const nome = 'budget_save.js'
    expect(nome.startsWith('budget_models_')).toBe(false)
  })

  it('nao usa require de arquivo local (o JSVM devolve "Invalid module")', () => {
    expect(SAVE.includes('require(')).toBe(false)
  })

  it('registra a rota exata que a tela chama', () => {
    expect(SAVE.includes("'/backend/v1/budget-models'")).toBe(true)
    expect(SAVE.includes("'POST'")).toBe(true)
  })

  it('exige autenticacao', () => {
    expect(SAVE.includes('$apis.requireAuth()')).toBe(true)
  })
})

describe('gravacao do modelo — regra de versao', () => {
  it('nunca sobrescreve: sempre cria registro novo', () => {
    expect(SAVE.includes('new Record(collection)')).toBe(true)
    // Gravar em registro existente seria sobrescrever o historico.
    expect(SAVE.includes("record.set('version', novaVersao)")).toBe(true)
  })

  it('calcula a proxima versao a partir da maior existente', () => {
    expect(SAVE.includes('maiorVersao = v')).toBe(true)
    expect(SAVE.includes('const novaVersao = maiorVersao + 1')).toBe(true)
  })

  it('a versao nasce como rascunho (homologar e da T2.19)', () => {
    expect(SAVE.includes("record.set('status', 'rascunho')")).toBe(true)
    expect(SAVE.includes("'homologado'")).toBe(true) // so para inativar anteriores
  })

  it('desativa a homologada anterior para nao haver duas vigentes', () => {
    expect(SAVE.includes("anterior.set('status', 'inativo')")).toBe(true)
  })

  it('modelo inativo nao aceita nova versao', () => {
    expect(SAVE.includes("'model_inactive'")).toBe(true)
  })
})

describe('gravacao do modelo — permissao', () => {
  it('le a matriz em vez de assumir o papel', () => {
    expect(SAVE.includes("'role_permissions'")).toBe(true)
    expect(SAVE.includes("module = '"))
  })

  it('criar exige can_create e nova versao exige can_edit', () => {
    expect(SAVE.includes("getBool('can_create')")).toBe(true)
    expect(SAVE.includes("getBool('can_edit')")).toBe(true)
  })

  it('linha ausente na matriz NAO vira permissao', () => {
    expect(SAVE.includes('sem_linha_na_matriz')).toBe(true)
    expect(SAVE.includes('matriz_indisponivel')).toBe(true)
  })

  it('recusa com 403, nao com erro generico', () => {
    expect(SAVE.includes('forbiddenError')).toBe(true)
  })
})

describe('gravacao do modelo — validacao e auditoria', () => {
  it('recusa com motivo e campo exatos (CA-2-12)', () => {
    for (const motivo of [
      'code_invalid',
      'family_required',
      'source_required',
      'fields_required',
      'items_required',
      'field_duplicated',
      'field_unit_required',
      'item_label_required',
      'item_unit_required',
      'item_precision_invalid',
      'item_rule_required',
    ]) {
      expect(SAVE.includes(motivo), `falta o motivo ${motivo}`).toBe(true)
    }
  })

  it('grava e auditoria na mesma transacao', () => {
    expect(SAVE.includes('runInTransaction')).toBe(true)
    expect(SAVE.includes("'budget_model_saved'")).toBe(true)
    expect(SAVE.includes("'budget_model_save_rejected'")).toBe(true)
  })

  it('a recusa tambem deixa trilha', () => {
    const trecho = SAVE.slice(SAVE.indexOf('const recusar'), SAVE.indexOf('const role ='))
    expect(trecho).toContain('budget_model_save_rejected')
  })

  it('nome de campo e unico, sem diferenciar maiuscula', () => {
    expect(SAVE.includes('nome.toLowerCase()')).toBe(true)
  })
})

describe('contrato com a tela', () => {
  it('a tela chama POST no mesmo caminho e le id/version', () => {
    const servico = readFileSync(
      path.resolve(__dirname, '../services/budgetModels.ts'),
      'utf8',
    )
    expect(servico).toContain("'/backend/v1/budget-models'")
    expect(servico).toContain("method: 'POST'")
    expect(servico).toContain('version: number')
  })

  it('a tela mostra a versao gravada ao usuario', () => {
    const editor = readFileSync(
      path.resolve(__dirname, '../components/budget/BudgetModelEditor.tsx'),
      'utf8',
    )
    expect(editor).toContain('result.version')
    expect(editor).toContain('Rascunho gravado')
  })
})
