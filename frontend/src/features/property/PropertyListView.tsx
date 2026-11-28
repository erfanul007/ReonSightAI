import { AlertTriangle } from 'lucide-react'
import type { AreaId, Entity, Evidence, Finding } from '@/api/types'
import { ConfidenceLabel } from '@/components/ConfidenceLabel'
import { EvidenceThumb } from '@/components/EvidenceThumb'
import { SeverityBadge } from '@/components/SeverityBadge'
import { SourceKindLabel } from '@/components/SourceKindLabel'
import { cn } from '@/lib/utils'
import {
  AREA_LABELS,
  AREA_ORDER,
  ENTITY_META,
  ZONE_LABELS,
  collectEntityEvidence,
  getEntityOpenFindings,
} from './propertyMeta'

interface PropertyListViewProps {
  entities: Entity[]
  findings: Finding[]
  evidence: Evidence[]
  selectedEntityId: string | null
  fallbackNote?: string | null
  onSelectEntity: (entityId: string) => void
  onSelectEvidence: (evidenceId: string) => void
}

function EntityListRow({
  entity,
  findings,
  evidence,
  selected,
  onSelectEntity,
  onSelectEvidence,
}: {
  entity: Entity
  findings: Finding[]
  evidence: Evidence[]
  selected: boolean
  onSelectEntity: (entityId: string) => void
  onSelectEvidence: (evidenceId: string) => void
}) {
  const { Icon } = ENTITY_META[entity.type]
  const { openFindings, hasBlocker } = getEntityOpenFindings(entity, findings)
  const linkedEvidence = collectEntityEvidence(entity, findings, evidence)
  const keyAssertion = entity.assertions[0]

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={() => onSelectEntity(entity.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelectEntity(entity.id)
        }
      }}
      className={cn(
        'flex flex-col gap-2.5 rounded-xl border bg-surface p-3.5 text-left transition-colors cursor-pointer sm:flex-row sm:items-start sm:justify-between',
        selected ? 'border-primary bg-primary/5 ring-1 ring-primary/25' : 'border-border hover:border-slate-300',
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-background text-foreground">
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="font-medium text-foreground">{entity.label}</span>
          {entity.existing ? (
            <span className="inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground">
              Existing
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-dashed border-primary/50 bg-primary/5 px-2 py-0.5 text-xs font-medium text-primary">
              Candidate
            </span>
          )}
          <span className="text-xs text-muted-foreground">{ZONE_LABELS[entity.zone]}</span>
          {hasBlocker && (
            <span className="inline-flex items-center gap-1 rounded-md bg-danger/10 px-1.5 py-0.5 text-xs font-medium text-danger">
              Blocks readiness
            </span>
          )}
        </div>

        {keyAssertion ? (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-9 text-sm">
            <span className="text-muted-foreground">{keyAssertion.label}:</span>
            <span className="font-medium text-foreground">{keyAssertion.value}</span>
            <SourceKindLabel kind={keyAssertion.sourceKind} />
            <ConfidenceLabel value={keyAssertion.confidence} />
            {keyAssertion.competing && keyAssertion.competing.length > 0 && (
              <span className="text-xs font-medium text-danger">
                +{keyAssertion.competing.length} competing statement
              </span>
            )}
          </div>
        ) : (
          <p className="pl-9 text-xs text-muted-foreground">No verified observations recorded yet.</p>
        )}

        {openFindings.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pl-9 pt-0.5">
            {openFindings.map((f) => (
              <span key={f.id} className="inline-flex items-center gap-1.5 text-xs text-foreground">
                <SeverityBadge severity={f.severity} />
                <span>{f.title}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {linkedEvidence.length > 0 && (
        <div
          className="flex shrink-0 items-center gap-1.5 pl-9 sm:pl-0"
          onClick={(e) => e.stopPropagation()}
        >
          {linkedEvidence.slice(0, 3).map((ev) => (
            <EvidenceThumb key={ev.id} evidence={ev} size="sm" onClick={() => onSelectEvidence(ev.id)} />
          ))}
          {linkedEvidence.length > 3 && (
            <span className="text-xs text-muted-foreground tabular">+{linkedEvidence.length - 3}</span>
          )}
        </div>
      )}
    </div>
  )
}

export function PropertyListView({
  entities,
  findings,
  evidence,
  selectedEntityId,
  fallbackNote,
  onSelectEntity,
  onSelectEvidence,
}: PropertyListViewProps) {
  const unplaced = entities.filter((e) => e.zone === 'unplaced')
  const placed = entities.filter((e) => e.zone !== 'unplaced')

  const groupedByArea = new Map<AreaId, Entity[]>()
  for (const entity of placed) {
    const list = groupedByArea.get(entity.area) ?? []
    list.push(entity)
    groupedByArea.set(entity.area, list)
  }

  return (
    <div className="space-y-5">
      {fallbackNote && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs text-warning"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span>{fallbackNote}</span>
        </div>
      )}

      {entities.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
          <p className="text-sm font-medium text-foreground">No components mapped yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Add site evidence (photos, walkthrough video, or notes) to map the property.
          </p>
        </div>
      ) : (
        <>
          {unplaced.length > 0 && (
            <section aria-labelledby="property-unplaced-heading" className="space-y-2">
              <div className="flex items-baseline justify-between">
                <h3 id="property-unplaced-heading" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Unplaced
                </h3>
                <span className="text-xs text-muted-foreground tabular">{unplaced.length}</span>
              </div>
              <div className="space-y-2">
                {unplaced.map((entity) => (
                  <EntityListRow
                    key={entity.id}
                    entity={entity}
                    findings={findings}
                    evidence={evidence}
                    selected={selectedEntityId === entity.id}
                    onSelectEntity={onSelectEntity}
                    onSelectEvidence={onSelectEvidence}
                  />
                ))}
              </div>
            </section>
          )}

          {AREA_ORDER.map((area) => {
            const list = groupedByArea.get(area)
            if (!list || list.length === 0) return null
            const headingId = `property-area-${area}`
            return (
              <section key={area} aria-labelledby={headingId} className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <h3 id={headingId} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {AREA_LABELS[area]}
                  </h3>
                  <span className="text-xs text-muted-foreground tabular">{list.length}</span>
                </div>
                <div className="space-y-2">
                  {list.map((entity) => (
                    <EntityListRow
                      key={entity.id}
                      entity={entity}
                      findings={findings}
                      evidence={evidence}
                      selected={selectedEntityId === entity.id}
                      onSelectEntity={onSelectEntity}
                      onSelectEvidence={onSelectEvidence}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}
