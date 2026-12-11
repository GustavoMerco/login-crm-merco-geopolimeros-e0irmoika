// T2.10 — o clone não herda aprovação (SPEC-2-004; CA-2-08).
//
// O DEFEITO QUE ESTE TESTE EXISTE PARA IMPEDIR
// A tentação óbvia ao implementar clone é copiar o run inteiro e deixar os campos
// de confirmação viajarem junto. O clone nasceria APROVADO — e alguém poderia
// congelar de novo reaproveitando a assinatura de ontem para um conteúdo que
// ninguém conferiu hoje.
//
// A SPEC é explícita: "sem herdar aprovações, enviada/pronta, timestamps de envio
// ou confirmação técnica". Este teste lê o hook e verifica que os campos de
// assinatura são explicitamente NEGADOS, não apenas "não copiados por descuido".
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '../..')
const CLONE = readFileSync(path.join(ROOT, 'pocketbase/hooks/dimensioning_clone.js'), 'utf8')

/** O bloco onde o registro do clone é montado. */
function trechoCriacao(texto: string): string {
  const i = texto.indexOf('const novo = new Record')
  const j = texto.indexOf('txApp.save(novo)', i)
  if (i === -1 || j === -1) throw new Error('trecho de criação do clone não encontrado')
  return texto.slice(i, j)
}

describe('T2.10 — clone não herda aprovação', () => {
  const criacao = trechoCriacao(CLONE)

  it('nasce em rascunho', () => {
    expect(criacao).toMatch(/set\('status',\s*'rascunho'\)/)
  })

  it('confirm_version volta a zero', () => {
    expect(criacao).toMatch(/set\('confirm_version',\s*0\)/)
  })

  it('não grava nenhum campo de confirmação', () => {
    // Se algum destes aparecer na criação, a assinatura vazou para o clone.
    for (const campo of [
      'confirmed_at',
      'confirmed_by',
      'confirm_reason',
      'confirm_memory',
    ]) {
      expect(criacao).not.toContain(`set('${campo}'`)
    }
  })

  it('não grava nenhum campo de congelamento', () => {
    for (const campo of [
      'frozen_at',
      'frozen_by',
      'freeze_reason',
      'frozen_version',
      'frozen_snapshot',
    ]) {
      expect(criacao).not.toContain(`set('${campo}'`)
    }
  })

  it('copia o conteúdo técnico e referencia a origem', () => {
    expect(criacao).toContain(`set('solution_items'`)
    expect(criacao).toContain(`set('composition_snapshot'`)
    expect(criacao).toContain(`set('cloned_from', origem.id)`)
    expect(criacao).toContain(`set('clone_key', cloneKey)`)
  })

  it('declara explicitamente à tela que não houve herança de aprovação', () => {
    expect(CLONE).toContain('inheritedApproval: false')
  })

  it('as reconfirmações nascem todas pendentes', () => {
    // pushReconf monta cada item com status 'pendente'; se alguém trocar por
    // 'conferido', o clone nasce liberado sem ninguém ter olhado.
    expect(CLONE).toContain(`status: 'pendente'`)
    expect(CLONE).not.toContain(`status: 'conferido'`)
  })

  it('cobre os quatro tipos que a SPEC nomeia', () => {
    for (const kind of ['custo', 'documento', 'prazo', 'premissa']) {
      expect(CLONE).toContain(`'${kind}'`)
    }
  })

  it('o custo é sinalizado como fora da Fase 2', () => {
    // A SPEC pede "inclusive indicação fora da Fase 2": omitir faria parecer
    // que o custo foi avaliado.
    expect(CLONE.toLowerCase()).toContain('fora da fase 2')
  })

  it('usa a regra única de run vigente (mais recente por created)', () => {
    // A lição da T2.9: se o clone escolher a origem por outra regra, ele copia
    // a solução errada.
    expect(CLONE).toContain(`'-created'`)
    expect(CLONE).not.toContain(`'-updated'`)
  })

  it('a chave do clone é verificada antes de criar', () => {
    const iChave = CLONE.indexOf('clone_key = ')
    const iCriacao = CLONE.indexOf('const novo = new Record')
    expect(iChave).toBeGreaterThan(-1)
    expect(iChave).toBeLessThan(iCriacao)
  })

  it('não carrega cópia do guard de pendências', () => {
    // O clone NÃO decide se pode seguir: ele nasce bloqueado, com as
    // reconfirmações pendentes que ele mesmo grava. Quem lê essas pendências é
    // o guard da T2.22, na leitura. Trazer o guard para cá seria uma quarta
    // cópia da mesma regra — e foi uma cópia divergente que criou o defeito do
    // `input_values` na T2.9.
    expect(CLONE).not.toContain('function derivePendencies')
    expect(CLONE).not.toContain('function valuesFromCalculation')
  })

})
