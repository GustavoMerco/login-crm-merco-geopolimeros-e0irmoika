import { useState } from 'react'
import type { BudgetExpr } from '@/lib/budgetBlocks'
import { normalizeUnit } from '@/lib/budgetBlocks'

// T2.18 (fatia 2) — editor de um bloco da regra de quantidade, sem JSON nem
// código. Cada bloco é um passo da conta: campo, número, conta, raiz,
// arredondar ou condição. UX-F2-007.

const inputClass =
  'mt-1 min-h-[38px] w-full rounded-lg border border-mg-line bg-mg-surface px-2 text-[13px] outline-none focus:border-mg-brand focus:ring-2 focus:ring-mg-brand/15'
const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-mg-muted'

const KINDS: Array<[string, string]> = [
  ['field', 'Campo da visita'],
  ['number', 'Número'],
  ['op:add', 'Somar'],
  ['op:sub', 'Subtrair'],
  ['op:mul', 'Multiplicar'],
  ['op:div', 'Dividir'],
  ['op:max', 'Máximo'],
  ['op:min', 'Mínimo'],
  ['sqrt', 'Raiz quadrada'],
  ['roundUp', 'Arredondar para cima'],
  ['roundDown', 'Arredondar para baixo'],
  ['if', 'Se… então… senão…'],
]

function kindOf(expr: BudgetExpr): string {
  if (expr.kind === 'op') return `op:${expr.op}`
  if (expr.kind === 'round') return expr.op
  return expr.kind
}

function blankExpr(fields: string[]): BudgetExpr {
  return { kind: 'field', field: fields[0] ?? '' }
}

function defaultFor(kind: string, fields: string[]): BudgetExpr {
  const first = fields[0] ?? ''
  if (kind === 'number') return { kind: 'number', value: '1', unit: '1' }
  if (kind === 'sqrt') return { kind: 'sqrt', operand: blankExpr(fields) }
  if (kind === 'roundUp' || kind === 'roundDown') {
    return {
      kind: 'round',
      op: kind === 'roundUp' ? 'roundUp' : 'roundDown',
      places: '0',
      operand: blankExpr(fields),
    }
  }
  if (kind === 'if') {
    return {
      kind: 'if',
      field: first,
      compare: 'gt',
      value: '0',
      unit: '1',
      then: blankExpr(fields),
      otherwise: blankExpr(fields),
    }
  }
  if (kind.startsWith('op:')) {
    const op = kind.slice(3) as 'add' | 'sub' | 'mul' | 'div' | 'max' | 'min'
    return { kind: 'op', op, left: blankExpr(fields), right: blankExpr(fields) }
  }
  return blankExpr(fields)
}

export function BlockEditor({
  expr,
  fields,
  depth = 0,
  onChange,
  onRemove,
}: {
  expr: BudgetExpr
  fields: string[]
  depth?: number
  onChange: (next: BudgetExpr) => void
  onRemove?: () => void
}) {
  const kind = kindOf(expr)
  const nested = depth < 4

  const child = (value: BudgetExpr, set: (next: BudgetExpr) => void) =>
    nested ? (
      <div className="mt-1 rounded-lg border border-mg-line bg-mg-surface-2 p-2">
        <BlockEditor expr={value} fields={fields} depth={depth + 1} onChange={set} />
      </div>
    ) : (
      <p className="mt-1 text-[12px] text-mg-muted">
        Limite de 4 níveis nesta tela; use um modelo mais direto.
      </p>
    )

  return (
    <div className="rounded-lg border border-mg-line bg-mg-surface p-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className={labelClass}>Passo</label>
          <select
            className={inputClass}
            value={kind}
            onChange={(event) => onChange(defaultFor(event.target.value, fields))}
          >
            {KINDS.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </div>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="min-h-[38px] rounded-lg border border-mg-line px-2 text-[12px] font-semibold text-mg-muted hover:text-mg-crit"
          >
            Remover
          </button>
        )}
      </div>

      {expr.kind === 'field' && (
        <div className="mt-1">
          <label className={labelClass}>Campo</label>
          <select
            className={inputClass}
            value={expr.field}
            onChange={(event) => onChange({ kind: 'field', field: event.target.value })}
          >
            {fields.length === 0 && <option value="">(cadastre campos primeiro)</option>}
            {fields.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}

      {expr.kind === 'number' && (
        <div className="mt-1 grid grid-cols-2 gap-2">
          <div>
            <label className={labelClass}>Valor (ponto decimal)</label>
            <input
              className={inputClass}
              inputMode="decimal"
              value={expr.value}
              onChange={(event) => onChange({ ...expr, value: event.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Unidade</label>
            <input
              className={inputClass}
              value={expr.unit}
              placeholder="m2, m, un, 1"
              onChange={(event) => onChange({ ...expr, unit: normalizeUnit(event.target.value) })}
            />
          </div>
        </div>
      )}

      {expr.kind === 'op' && (
        <div className="mt-1 grid grid-cols-2 gap-2">
          <div>
            <label className={labelClass}>Primeiro</label>
            {child(expr.left, (next) => onChange({ ...expr, left: next }))}
          </div>
          <div>
            <label className={labelClass}>Segundo</label>
            {child(expr.right, (next) => onChange({ ...expr, right: next }))}
          </div>
        </div>
      )}

      {expr.kind === 'round' && (
        <div className="mt-1 grid grid-cols-2 gap-2">
          <div>
            <label className={labelClass}>Casas decimais</label>
            <input
              className={inputClass}
              inputMode="numeric"
              value={expr.places}
              onChange={(event) => onChange({ ...expr, places: event.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Valor</label>
            {child(expr.operand, (next) => onChange({ ...expr, operand: next }))}
          </div>
        </div>
      )}

      {expr.kind === 'sqrt' && (
        <div className="mt-1">
          <label className={labelClass}>Valor</label>
          {child(expr.operand, (next) => onChange({ ...expr, operand: next }))}
        </div>
      )}

      {expr.kind === 'if' && (
        <div className="mt-1 space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelClass}>Campo</label>
              <select
                className={inputClass}
                value={expr.field}
                onChange={(event) => onChange({ ...expr, field: event.target.value })}
              >
                {fields.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Comparação</label>
              <select
                className={inputClass}
                value={expr.compare}
                onChange={(event) =>
                  onChange({ ...expr, compare: event.target.value as typeof expr.compare })
                }
              >
                <option value="gt">maior que</option>
                <option value="gte">maior ou igual</option>
                <option value="lt">menor que</option>
                <option value="lte">menor ou igual</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Valor / unidade</label>
              <div className="flex gap-1">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  value={expr.value}
                  onChange={(event) => onChange({ ...expr, value: event.target.value })}
                />
                <input
                  className={inputClass}
                  value={expr.unit}
                  onChange={(event) => onChange({ ...expr, unit: normalizeUnit(event.target.value) })}
                />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Então</label>
              {child(expr.then, (next) => onChange({ ...expr, then: next }))}
            </div>
            <div>
              <label className={labelClass}>Senão</label>
              {child(expr.otherwise, (next) => onChange({ ...expr, otherwise: next }))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function useBlockDraft(fields: string[]) {
  const [expr, setExpr] = useState<BudgetExpr>(() => blankExpr(fields))
  return { expr, setExpr }
}
