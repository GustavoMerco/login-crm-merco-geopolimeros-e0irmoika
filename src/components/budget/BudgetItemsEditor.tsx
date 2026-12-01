import type { BudgetExpr, BudgetItem } from '@/lib/budgetBlocks'
import { describeExpr } from '@/lib/budgetBlocks'
import { BlockEditor } from '@/components/budget/BlockEditor'
import { Button } from '@/components/crm/ui'

// T2.18 (fatia 2) — lista de itens do orçamento com a regra de quantidade em
// blocos visuais. Sem JSON nem código (UX-F2-007).

const inputClass =
  'mt-1 min-h-[40px] w-full rounded-lg border border-mg-line bg-mg-surface px-2 text-[13px] outline-none focus:border-mg-brand focus:ring-2 focus:ring-mg-brand/15'
const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-mg-muted'

export function BudgetItemsEditor({
  items,
  fieldNames,
  onChange,
}: {
  items: BudgetItem[]
  fieldNames: string[]
  onChange: (next: BudgetItem[]) => void
}) {
  const update = (index: number, patch: Partial<BudgetItem>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  return (
    <div className="space-y-4">
      {items.map((item, index) => (
        <div key={index} className="rounded-lg border border-mg-line p-3">
          <div className="grid gap-2 sm:grid-cols-4">
            <div>
              <label className={labelClass}>Item</label>
              <input
                className={inputClass}
                value={item.label}
                onChange={(event) => update(index, { label: event.target.value })}
              />
            </div>
            <div>
              <label className={labelClass}>Unidade</label>
              <input
                className={inputClass}
                value={item.output_unit}
                onChange={(event) => update(index, { output_unit: event.target.value })}
              />
            </div>
            <div>
              <label className={labelClass}>Casas</label>
              <input
                className={inputClass}
                inputMode="numeric"
                value={String(item.precision)}
                onChange={(event) => update(index, { precision: Number(event.target.value || 0) })}
              />
            </div>
            <div>
              <label className={labelClass}>Arredondamento</label>
              <select
                className={inputClass}
                value={item.rounding}
                onChange={(event) =>
                  update(index, { rounding: event.target.value as BudgetItem['rounding'] })
                }
              >
                <option value="half-up">normal</option>
                <option value="half-even">par</option>
                <option value="up">para cima</option>
                <option value="down">para baixo</option>
              </select>
            </div>
          </div>

          <div className="mt-3">
            <label className={labelClass}>Regra</label>
            <BlockEditor
              expr={item.rule as BudgetExpr}
              fields={fieldNames}
              onChange={(next) => update(index, { rule: next })}
            />
            <p className="mt-2 text-[13px] text-mg-ink">
              <span className="text-mg-muted">Como fica: </span>
              {describeExpr(item.rule as BudgetExpr)}
            </p>
          </div>

          <div className="mt-2">
            <Button
              type="button"
              variant="quiet"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
            >
              Remover item
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}
