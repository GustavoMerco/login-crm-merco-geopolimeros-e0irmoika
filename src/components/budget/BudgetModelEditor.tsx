import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { normalizeUnit, validateBudgetModel, type BudgetItem, type FamilyField } from '@/lib/budgetBlocks'
import {
  getBudgetModel,
  getBudgetModels,
  saveBudgetModel,
  type BudgetModelListItem,
} from '@/services/budgetModels'
import { BudgetItemsEditor } from '@/components/budget/BudgetItemsEditor'
import { BudgetPreview } from '@/components/budget/BudgetPreview'
import { ReferenceCasePanel } from '@/components/budget/ReferenceCasePanel'
import { Button, Notice, Panel } from '@/components/crm/ui'

// T2.18 (fatia 2) — modelo de orçamento da família: campos da visita e regra de
// quantidade por item, em blocos visuais. Gravar é da Engenharia/Admin; a
// prévia calcula no servidor sem gravar.
//
// T2.19 — abaixo da prévia aparece o painel de CONFERÊNCIA CONTRA A PLANILHA:
// o modelo só se homologa quando o servidor recalcula um caso de referência
// nesta versão exata e todas as diferenças ficam na tolerância (CA-2-13).
const inputClass =
  'mt-1 min-h-[40px] w-full rounded-lg border border-mg-line bg-mg-surface px-2 text-[13px] outline-none focus:border-mg-brand focus:ring-2 focus:ring-mg-brand/15'
const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-mg-muted'

const emptyField = (): FamilyField => ({ name: '', unit: '', required: true })
const emptyItem = (): BudgetItem => ({
  label: '',
  output_unit: '',
  precision: 2,
  rounding: 'half-up',
  rule: { kind: 'field', field: '' },
})

export default function BudgetModelEditor() {
  const { user } = useAuth()
  const [catalog, setCatalog] = useState<BudgetModelListItem[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [modelId, setModelId] = useState('')
  const [modelVersion, setModelVersion] = useState(0)
  const [code, setCode] = useState('')
  const [family, setFamily] = useState('')
  const [source, setSource] = useState('')
  const [fields, setFields] = useState<FamilyField[]>([emptyField()])
  const [items, setItems] = useState<BudgetItem[]>([emptyItem()])
  const [info, setInfo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const fieldNames = fields.map((f) => f.name).filter(Boolean)
  const canWrite = user?.role === 'engenharia' || user?.role === 'admin'

  const loadList = useCallback(async () => {
    try {
      setCatalog((await getBudgetModels()).items)
      setListError(null)
    } catch (err: unknown) {
      setCatalog([])
      setListError(getErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    void loadList()
  }, [loadList])

  const openModel = async (id: string) => {
    setModelId(id)
    setInfo(null)
    setError(null)
    if (!id) return
    try {
      const model = await getBudgetModel(id)
      setCode(model.code)
      setModelVersion(model.version)
      setFamily(model.family)
      setSource(model.source)
      setFields(model.fields.length > 0 ? model.fields : [emptyField()])
      setItems(model.items.length > 0 ? model.items : [emptyItem()])
    } catch (err: unknown) {
      setError(getErrorMessage(err))
    }
  }

  const save = async () => {
    setError(null)
    setInfo(null)
    const problem = validateBudgetModel({ code, family, fields, items })
    if (problem) {
      setError(problem)
      return
    }
    setSaving(true)
    try {
      const result = await saveBudgetModel({
        code: code.trim(),
        family: family.trim(),
        source: source.trim(),
        fields: fields.map((f) => ({ ...f, unit: normalizeUnit(f.unit) })),
        items: items.map((i) => ({ ...i, output_unit: normalizeUnit(i.output_unit) })),
      })
      setInfo(`Rascunho gravado: versão ${result.version}.`)
      setModelId(result.id)
      setModelVersion(result.version)
      await loadList()
    } catch (err: unknown) {
      setError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const updateField = (index: number, patch: Partial<FamilyField>) =>
    setFields((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  return (
    <div className="space-y-6">
      <Panel title="Modelo de orçamento da família">
        <p className="text-sm leading-relaxed text-mg-muted">
          A visita técnica preenche campos; cada item do orçamento tem uma regra de quantidade
          montada em passos. O cálculo é sempre simulação: nada é gravado nem aprovado.
        </p>
        {listError && (
          <div className="mt-3">
            <Notice tone="crit">{listError}</Notice>
          </div>
        )}
        <div className="mt-3">
          <label className={labelClass}>Modelos existentes</label>
          <select
            className={inputClass}
            value={modelId}
            onChange={(event) => void openModel(event.target.value)}
          >
            <option value="">Novo modelo</option>
            {catalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} · {item.family} · v{item.version} ({item.status})
              </option>
            ))}
          </select>
        </div>
      </Panel>

      <Panel title="Identificação">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={labelClass}>Código</label>
            <input className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Família</label>
            <select className={inputClass} value={family} onChange={(e) => setFamily(e.target.value)}>
              <option value="">Escolha…</option>
              <option value="geotecnia">geotecnia</option>
              <option value="poliureia">poliureia</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Origem (planilha)</label>
            <input
              className={inputClass}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </div>
        </div>
      </Panel>

      <Panel title="Campos da visita">
        <div className="space-y-2">
          {fields.map((field, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[2fr_1fr_auto_auto]">
              <div>
                <label className={labelClass}>Nome</label>
                <input
                  className={inputClass}
                  value={field.name}
                  onChange={(e) => updateField(index, { name: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass}>Unidade</label>
                <input
                  className={inputClass}
                  value={field.unit}
                  placeholder="m2, m, cm, un, 1"
                  onChange={(e) => updateField(index, { unit: e.target.value })}
                />
              </div>
              <label className="flex items-end gap-1 pb-2 text-[12px] text-mg-ink">
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={(e) => updateField(index, { required: e.target.checked })}
                />
                Obrigatório
              </label>
              <div className="flex items-end pb-1">
                <Button
                  type="button"
                  variant="quiet"
                  onClick={() => setFields((c) => c.filter((_, i) => i !== index))}
                >
                  Remover
                </Button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Button type="button" onClick={() => setFields((c) => [...c, emptyField()])}>
            Adicionar campo
          </Button>
        </div>
      </Panel>

      <Panel title="Itens e regra de quantidade">
        <BudgetItemsEditor items={items} fieldNames={fieldNames} onChange={setItems} />
        <div className="mt-3 flex gap-2">
          <Button type="button" onClick={() => setItems((c) => [...c, emptyItem()])}>
            Adicionar item
          </Button>
          <Button type="button" variant="primary" disabled={!canWrite || saving} onClick={save}>
            {saving ? 'Gravando…' : 'Gravar rascunho'}
          </Button>
        </div>
        {!canWrite && (
          <p role="status" className="mt-2 text-[13px] text-mg-muted">
            Somente Engenharia ou Administrador podem gravar o modelo.
          </p>
        )}
        {error && (
          <div className="mt-3">
            <Notice tone="crit">{error}</Notice>
          </div>
        )}
        {info && (
          <div className="mt-3">
            <Notice tone="neutral">{info}</Notice>
          </div>
        )}
      </Panel>

      {modelId && modelVersion > 0 && (
        <ReferenceCasePanel modelCode={code.trim()} modelVersion={modelVersion} />
      )}

      {modelId && (
        <Panel title="Prévia com números da visita">
          <BudgetPreview modelId={modelId} fields={fields} />
        </Panel>
      )}
    </div>
  )
}
