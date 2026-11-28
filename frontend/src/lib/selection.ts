import { useSearchParams } from 'react-router'
import type { AreaId } from '@/api/types'

/** Workspace state lives in the URL so reload and back/forward keep it (UI_UX §3). */
export type View = 'property' | 'checklist' | 'review' | 'handover'
export type Selection =
  | { kind: 'entity'; id: string }
  | { kind: 'item'; id: string }
  | { kind: 'finding'; id: string }
  | { kind: 'evidence'; id: string; t?: number; seg?: number }
  | null

const VIEWS = ['property', 'checklist', 'review', 'handover'] as const satisfies readonly View[]
const MODES = ['3d', 'list'] as const
const AREAS = ['overview', 'roof', 'electrical', 'heating', 'outdoor', 'requirements'] as const satisfies readonly AreaId[]
const FILTERS = ['all', 'attention', 'missing', 'conflict'] as const

export type ChecklistFilter = (typeof FILTERS)[number]

function readParam<T extends string>(value: string | null, options: readonly [T, ...T[]]): T {
  return options.find((option) => option === value) ?? options[0]
}

function serializeSelection(selection: Selection): string | null {
  if (!selection) return null
  const loc = selection.kind === 'evidence'
    ? (selection.t != null ? `:t${selection.t}` : selection.seg != null ? `:s${selection.seg}` : '')
    : ''
  return `${selection.kind}:${selection.id}${loc}`
}

export function useWorkspaceState() {
  const [params, setParams] = useSearchParams()
  const view = readParam(params.get('view'), VIEWS)
  const mode = readParam(params.get('mode'), MODES)
  const area = readParam(params.get('area'), AREAS)
  const filter = readParam(params.get('filter'), FILTERS)
  const raw = params.get('sel')
  let selection: Selection = null
  if (raw) {
    const [kind, id, loc] = raw.split(':')
    if (id && kind === 'evidence') {
      const t = loc?.startsWith('t') ? Number(loc.slice(1)) : undefined
      const seg = loc?.startsWith('s') ? Number(loc.slice(1)) : undefined
      selection = { kind, id, t, seg }
    } else if (id && (kind === 'entity' || kind === 'item' || kind === 'finding')) selection = { kind, id }
  }
  const update = (patch: Record<string, string | null>) =>
    setParams((current) => {
      const p = new URLSearchParams(current)
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) p.delete(k)
        else p.set(k, v)
      }
      return p
    })
  const navigate = ({ view, area, sel, filter }: {
    view: View
    area: AreaId
    sel: Selection
    filter?: ChecklistFilter
  }) => update({ view, area, sel: serializeSelection(sel), ...(filter === undefined ? {} : { filter }) })

  return {
    view,
    mode,
    area,
    filter,
    selection,
    navigate,
    select: (s: Selection) => update({ sel: serializeSelection(s) }),
    setFilter: (f: ChecklistFilter) => update({ filter: f }),
    setView: (v: View) => update({ view: v }),
    setMode: (m: '3d' | 'list') => update({ mode: m }),
    setArea: (a: AreaId) => update({ area: a }),
  }
}
