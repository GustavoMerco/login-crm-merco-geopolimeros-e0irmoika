import { describe, expect, it } from 'vitest'
import { unitLabel } from './budgetBlocks'

// T2.18 - RÓTULO DE UNIDADE NA TELA.
//
// Defeito visto pelo Paulo no preview em 01/12/2026: "ao lado do fechamento de
// furos, dos furos e dos kits, aparece um numero 1". Nao era erro de unit: o
// motor usa o codigo "1" para dizer ADIMENSIONAL (o cadastro tecnico da 0057
// chama isso de "Adimensional"/"Unidade (contagem)"), e a tela imprimia o codigo
// cru. Resultado: "17 1", "667 1" e "Kits de solucao: 1 1".
//
// A regra e SO de apresentacao: o codigo gravado no modelo NAO muda (ele e a
// chave do cadastro de unidades e da analise dimensional). Contagem passa a
// mostrar "un" e grandeza fica como esta.
describe('unitLabel — o que o usuario le na tela', () => {
  it('adimensional nao mostra codigo nenhum (era o "1" solto)', () => {
    expect(unitLabel('1')).toBe('')
    expect(unitLabel('')).toBe('')
  })

  it('contagem aparece como un, nao como 1 nem como o codigo interno', () => {
    expect(unitLabel('un')).toBe('un')
    expect(unitLabel('und')).toBe('un')
    expect(unitLabel('unid')).toBe('un')
    expect(unitLabel('pc')).toBe('un')
  })

  it('grandeza continua igual ao codigo (nada muda no que e medido)', () => {
    expect(unitLabel('m2')).toBe('m2')
    expect(unitLabel('m3')).toBe('m3')
    expect(unitLabel('kg')).toBe('kg')
    expect(unitLabel('kg/m2')).toBe('kg/m2')
    expect(unitLabel('cm')).toBe('cm')
  })

  it('aceita a forma com acento que a tela digita', () => {
    expect(unitLabel('m²')).toBe('m2')
    expect(unitLabel('m³')).toBe('m3')
  })

  it('nunca devolve o codigo "1" para o usuario', () => {
    const codigos = ['1', 'un', 'und', 'unid', 'pc', 'm', 'cm', 'm2', 'm3', 'kg', 'kg/m2', 'h']
    for (const codigo of codigos) {
      expect(unitLabel(codigo), `codigo ${codigo}`).not.toBe('1')
    }
  })
})
