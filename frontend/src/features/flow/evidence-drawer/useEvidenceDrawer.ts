import { useSearchParams } from 'react-router'

export type EvidenceTarget = { id: string; t?: number; seg?: number }

const PARAM = 'sel'

/** `evidence:<id>[:t<seconds>|:s<segment>]`, the one URL-addressable selection of the flow. */
function parse(raw: string | null): EvidenceTarget | null {
  if (!raw) return null
  const [kind, id, loc] = raw.split(':')
  if (kind !== 'evidence' || !id) return null
  const n = loc ? Number(loc.slice(1)) : NaN
  return { id, t: loc?.startsWith('t') && !Number.isNaN(n) ? n : undefined, seg: loc?.startsWith('s') && !Number.isNaN(n) ? n : undefined }
}

const serialize = ({ id, t, seg }: EvidenceTarget) => `evidence:${id}${t != null ? `:t${t}` : seg != null ? `:s${seg}` : ''}`

/** Open and close the evidence drawer. State lives in the URL (`sel=evidence:<id>[:t<s>|:s<n>]`), so reload keeps it. */
export function useEvidenceDrawer() {
  const [params, setParams] = useSearchParams()
  const update = (value: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (value === null) next.delete(PARAM)
      else next.set(PARAM, value)
      return next
    })
  return {
    current: parse(params.get(PARAM)),
    open: (target: EvidenceTarget) => update(serialize(target)),
    close: () => update(null),
  }
}
