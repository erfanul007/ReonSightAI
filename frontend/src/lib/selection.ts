import { useSearchParams } from 'react-router'

/** Workspace state lives in the URL so reload and back/forward keep it (UI_UX §3). */
export type View = 'property' | 'checklist' | 'review' | 'handover'
export type Selection =
  | { kind: 'entity'; id: string }
  | { kind: 'item'; id: string }
  | { kind: 'finding'; id: string }
  | { kind: 'evidence'; id: string; t?: number; seg?: number }
  | null

export function useWorkspaceState() {
  const [params, setParams] = useSearchParams()
  const view = (params.get('view') as View) ?? 'property'
  const mode = (params.get('mode') as '3d' | 'list') ?? '3d'
  const area = params.get('area') ?? 'overview'
  const raw = params.get('sel')
  let selection: Selection = null
  if (raw) {
    const [kind, id, loc] = raw.split(':')
    if (kind === 'evidence') {
      const t = loc?.startsWith('t') ? Number(loc.slice(1)) : undefined
      const seg = loc?.startsWith('s') ? Number(loc.slice(1)) : undefined
      selection = { kind, id, t, seg }
    } else if (kind === 'entity' || kind === 'item' || kind === 'finding') selection = { kind, id }
  }
  const update = (patch: Record<string, string | null>) =>
    setParams((p) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) p.delete(k)
        else p.set(k, v)
      }
      return p
    })
  const select = (s: Selection) => {
    if (!s) return update({ sel: null })
    const loc = s.kind === 'evidence' ? (s.t != null ? `:t${s.t}` : s.seg != null ? `:s${s.seg}` : '') : ''
    update({ sel: `${s.kind}:${s.id}${loc}` })
  }
  return {
    view,
    mode,
    area,
    selection,
    select,
    setView: (v: View) => update({ view: v }),
    setMode: (m: '3d' | 'list') => update({ mode: m }),
    setArea: (a: string) => update({ area: a }),
  }
}
