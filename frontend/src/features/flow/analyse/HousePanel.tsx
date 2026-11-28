import { Component, Suspense, lazy, useState, type ReactNode } from 'react'
import type { SiteSnapshot } from '@/api/types'
import { detectWebGLSupport } from './house/propertyMeta'

const HouseScene3D = lazy(() => import('./house/HouseScene3D'))

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const noop = () => {}

/** Whether the schematic house can be drawn at all. Without WebGL there is simply no house. */
export const canDrawHouse = () => detectWebGLSupport()

/** The schematic 3D house; entities appear in it as the snapshot gains them. Renders nothing if it fails. */
export function HousePanel({ snapshot, onFail }: { snapshot: SiteSnapshot; onFail: () => void }) {
  const [resetSignal] = useState(0)
  return (
    <figure>
      <div
        role="img"
        aria-label="Schematic of the property with the equipment found so far"
        className="relative h-[420px] overflow-hidden rounded-[var(--radius-canvas)] border border-canvas-muted bg-canvas"
      >
        <SceneBoundary onError={onFail}>
          <Suspense fallback={<div className="flex size-full items-center justify-center text-xs text-slate-300">Loading the house…</div>}>
            <HouseScene3D
              entities={snapshot.entities}
              findings={snapshot.findings}
              evidence={snapshot.evidence}
              run={snapshot.run}
              selectedEntityId={null}
              resetSignal={resetSignal}
              onSelectEntity={noop}
              quiet
            />
          </Suspense>
        </SceneBoundary>
      </div>
      <figcaption className="mt-2 text-[13px] text-muted-foreground">Solid: existing · Outline: proposed</figcaption>
    </figure>
  )
}
