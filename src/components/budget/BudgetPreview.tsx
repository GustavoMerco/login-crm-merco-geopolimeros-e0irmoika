import { useState } from 'react'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { unitLabel, type FamilyField } from '@/lib/budgetBlocks'
import { calculateBudget, type BudgetCalculation } from '@/services/budgetModels'
import { Button, Notice } from '@/components/crm/ui'

// T2.18 (fatia 2) — prévia da regra com os números da visita. O cálculo é do
// servidor e não grava nada: mostra resultado, passos (origem de cada número)
// e erro por item.
//
// 01/12/2026 (1): item que depende de campo OPCIONAL vazio deixou de ser erro.
// Antes a tela pintava de vermelho "Informe num_estacas; ausencia nao vira
// zero" logo depois de calcular com área e altura — parecia defeito de cálculo,
// mas era só uma seção que o técnico ainda não tinha preenchido. Agora aparece
// em cinza, tracejada, com o campo que falta, e o cabeçalho separa
// "calculados" de "aguardando dados opcionais" e de "com erro" de verdade.
//
// 01/12/2026 (2): o "1" ao lado dos kits e dos furos era o código de unidade
// adimensional (o motor usa "1" para dizer "sem unidade"), impresso cru. Agora
// passa por unitLabel: contagem mostra "un", adimensional não mostra nada, e
// grandeza continua igual.

const inputClass =
  'mt-1 min-h-[40px] w-full rounded-lg border border-mg-line bg-mg-surface px-2 text-[13px] outline-none focus:border-mg-brand focus:ring-2 focus:ring-mg-brand/15'
const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-mg-muted'

export function BudgetPreview({
  modelId,
  fields,
}: {
  modelId: string
  fields: FamilyField[]
}) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [calc, setCalc] = useState<BudgetCalculation | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setError(null)
    setCalc(null)
    try {
      setCalc(await calculateBudget(modelId, values))
    } catch (err: unknown) {
      setError(getErrorMessage(err))
    }
  }

  return (
    <div>
      <p className="text-sm text-mg-muted">
        Simulação: os valores abaixo não são gravados e não aprovam solução técnica.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {fields.map((field, index) => {
          const rotulo = unitLabel(field.unit) || 'contagem'
          return (
            <div key={index}>
              <label className={labelClass}>
                {field.name || `campo ${index + 1}`} ({rotulo})
                {field.required === false && (
                  <span className="ml-1 normal-case text-mg-muted">opcional</span>
                )}
              </label>
              <input
                className={inputClass}
                inputMode="decimal"
                value={values[field.name] ?? ''}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [field.name]: event.target.value }))
                }
              />
            </div>
          )
        })}
      </div>
      <div className="mt-3">
        <Button type="button" onClick={run}>
          Calcular quantidades
        </Button>
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="crit">{error}</Notice>
        </div>
      )}
      {calc && (
        <div className="mt-4 space-y-3">
          <p className="text-[13px] text-mg-muted">
            Modelo {calc.modelo.code} v{calc.modelo.version} ·{' '}
            {calc.calculados ?? calc.total - calc.falhas} de {calc.total} itens calculados
            {calc.naoInformados > 0 && <> · {calc.naoInformados} aguardando dados opcionais</>}
            {calc.falhas > 0 && <span className="text-mg-crit"> · {calc.falhas} com erro</span>}
          </p>
          {calc.itens.map((item) => {
            const unidade = unitLabel(item.resultado?.unidade ?? '')
            return (
              <div
                key={item.label}
                className={
                  item.status === 'nao_informado'
                    ? 'rounded-lg border border-dashed border-mg-line p-3 opacity-70'
                    : 'rounded-lg border border-mg-line p-3'
                }
              >
                <p className="font-semibold text-mg-ink">
                  {item.label}:{' '}
                  {item.ok ? (
                    <span className="text-mg-brand">
                      {item.resultado?.valor}
                      {unidade ? ` ${unidade}` : ''}
                    </span>
                  ) : item.status === 'nao_informado' ? (
                    <span className="text-mg-muted">{item.mensagem}</span>
                  ) : (
                    <span className="text-mg-crit">{item.erro}</span>
                  )}
                </p>
                {item.status === 'nao_informado' && (
                  <p className="mt-1 text-[11px] uppercase tracking-wide text-mg-muted">
                    Não informado
                  </p>
                )}
                {item.passos && item.passos.length > 0 && (
                  <ol className="mt-2 space-y-1 text-[12px] text-mg-muted">
                    {item.passos.map((step) => (
                      <li key={step.passo}>
                        Passo {step.passo} ({step.operacao}): {step.a.origem} = {step.a.valor}{' '}
                        {unitLabel(step.a.unidade)} e {step.b.origem} = {step.b.valor}{' '}
                        {unitLabel(step.b.unidade)} → {step.resultado.valor}{' '}
                        {unitLabel(step.resultado.unidade)}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
