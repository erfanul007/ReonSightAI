import { useWorkspaceState } from '@/lib/selection'

export type EvidenceTarget = { id: string; t?: number; seg?: number }

/** Open and close the evidence drawer. State lives in the URL (`sel=evidence:<id>[:t<s>|:s<n>]`), so reload keeps it. */
export function useEvidenceDrawer() {
  const { selection, select } = useWorkspaceState()
  return {
    current: selection?.kind === 'evidence' ? selection : null,
    open: ({ id, t, seg }: EvidenceTarget) => select({ kind: 'evidence', id, t, seg }),
    close: () => select(null),
  }
}
