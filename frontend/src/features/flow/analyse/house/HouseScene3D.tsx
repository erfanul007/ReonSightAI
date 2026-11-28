import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Edges, Line, OrbitControls } from '@react-three/drei'
import { useReducedMotion } from 'motion/react'
import * as THREE from 'three'
import type { Entity, Evidence, Finding, Run, Severity } from '@/api/types'
import { cn } from '@/lib/utils'
import {
  DEFAULT_CAMERA_POSITION,
  DEFAULT_CAMERA_TARGET,
  ENTITY_META,
  ZONE_ANCHORS,
  ZONE_LABELS,
  computePlacedEntities,
  getEntityOpenFindings,
  hasProcessedEvidence,
  type PlacedEntity,
  type PlacedZone,
  type Vec3,
} from './propertyMeta'

interface HouseScene3DProps {
  entities: Entity[]
  findings: Finding[]
  evidence: Evidence[]
  run: Run
  selectedEntityId: string | null
  resetSignal: number
  onSelectEntity: (entityId: string) => void
  /** Just the schematic: no hotspot buttons, badges or labels, and the camera stays where it is. */
  quiet?: boolean
}

const SEVERITY_RING: Record<Severity, string> = {
  high: 'border-red-500 ring-2 ring-red-500/35 bg-canvas/95 text-red-100',
  medium: 'border-amber-400 ring-2 ring-amber-400/35 bg-canvas/95 text-amber-50',
  info: 'border-slate-400 ring-1 ring-slate-400/30 bg-canvas/95 text-slate-100',
}

type OrbitRef = ComponentRef<typeof OrbitControls>

function CameraRig({
  placedEntities,
  selectedEntityId,
  resetSignal,
  reducedMotion,
  interactive,
}: {
  placedEntities: PlacedEntity[]
  selectedEntityId: string | null
  resetSignal: number
  reducedMotion: boolean
  interactive: boolean
}) {
  const { camera, invalidate } = useThree()
  const controlsRef = useRef<OrbitRef | null>(null)
  const animRef = useRef<{
    active: boolean
    elapsed: number
    duration: number
    fromPos: THREE.Vector3
    toPos: THREE.Vector3
    fromTarget: THREE.Vector3
    toTarget: THREE.Vector3
  } | null>(null)
  const lastSelectionRef = useRef<string | null>(null)
  const lastResetRef = useRef(resetSignal)

  const moveCameraTo = (targetVec: Vec3, posVec: Vec3) => {
    const controls = controlsRef.current
    if (!controls) return
    const toTarget = new THREE.Vector3(...targetVec)
    const toPos = new THREE.Vector3(...posVec)

    if (reducedMotion) {
      camera.position.copy(toPos)
      controls.target.copy(toTarget)
      controls.update()
      animRef.current = null
      invalidate()
      return
    }

    animRef.current = {
      active: true,
      elapsed: 0,
      duration: 0.72,
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: controls.target.clone(),
      toTarget,
    }
    invalidate()
  }

  useEffect(() => {
    if (resetSignal !== lastResetRef.current) {
      lastResetRef.current = resetSignal
      moveCameraTo(DEFAULT_CAMERA_TARGET, DEFAULT_CAMERA_POSITION)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal])

  useEffect(() => {
    if (selectedEntityId === lastSelectionRef.current) return
    lastSelectionRef.current = selectedEntityId
    if (!selectedEntityId) return

    const match = placedEntities.find((p) => p.entity.id === selectedEntityId)
    if (!match) return

    const zone = match.entity.zone as PlacedZone
    const offset = ZONE_ANCHORS[zone].cameraOffset
    const pos: Vec3 = [
      match.position[0] + offset[0] * 0.78,
      match.position[1] + offset[1] * 0.78,
      match.position[2] + offset[2] * 0.78,
    ]
    moveCameraTo(match.position, pos)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEntityId, placedEntities])

  useFrame((_, delta) => {
    const anim = animRef.current
    const controls = controlsRef.current
    if (!anim?.active || !controls) return

    anim.elapsed += Math.min(delta, 0.05)
    const raw = Math.min(anim.elapsed / anim.duration, 1)
    const ease = 1 - (1 - raw) ** 3

    camera.position.lerpVectors(anim.fromPos, anim.toPos, ease)
    controls.target.lerpVectors(anim.fromTarget, anim.toTarget, ease)
    controls.update()

    if (raw >= 1) {
      anim.active = false
    } else {
      invalidate()
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={interactive}
      enableDamping
      dampingFactor={0.08}
      minDistance={4.8}
      maxDistance={21}
      minPolarAngle={0.2}
      maxPolarAngle={Math.PI * 0.56}
      target={DEFAULT_CAMERA_TARGET}
      onStart={() => {
        if (animRef.current) animRef.current.active = false
      }}
    />
  )
}

function HotspotProjectionBridge({
  placedEntities,
  hotspotRefs,
}: {
  placedEntities: PlacedEntity[]
  hotspotRefs: RefObject<Record<string, HTMLDivElement | null>>
}) {
  const { camera, size } = useThree()
  const vec = useMemo(() => new THREE.Vector3(), [])
  const camDir = useMemo(() => new THREE.Vector3(), [])
  const delta = useMemo(() => new THREE.Vector3(), [])

  // Imperative per-frame DOM positioning of hotspot buttons (avoids a React render per frame).
  /* eslint-disable react-hooks/immutability */
  useFrame(() => {
    camera.updateMatrixWorld()
    camera.getWorldDirection(camDir)
    const halfW = size.width / 2
    const halfH = size.height / 2

    for (const { entity, position } of placedEntities) {
      const el = hotspotRefs.current[entity.id]
      if (!el) continue

      const anchorY = position[1] + (entity.zone === 'roof' ? 0.55 : 0.62)
      vec.set(position[0], anchorY, position[2])
      delta.copy(vec).sub(camera.position)
      const behind = delta.angleTo(camDir) > Math.PI / 2

      if (behind) {
        el.style.display = 'none'
        continue
      }

      vec.project(camera)
      const sx = vec.x * halfW + halfW
      const sy = -vec.y * halfH + halfH

      el.style.display = 'block'
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`
    }
  })
  /* eslint-enable react-hooks/immutability */

  return null
}

function DiscoveryGlowRing({
  position,
  active,
  reducedMotion,
}: {
  position: Vec3
  active: boolean
  reducedMotion: boolean
}) {
  const matRef = useRef<THREE.MeshBasicMaterial | null>(null)
  const { invalidate } = useThree()

  useFrame(({ clock }) => {
    if (!active || reducedMotion || !matRef.current) return
    const pulse = 0.24 + 0.18 * Math.sin(clock.elapsedTime * 3.2)
    matRef.current.opacity = pulse
    invalidate()
  })

  if (!active) return null

  return (
    <mesh position={[position[0], position[1] - 0.15, position[2]]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.45, 0.95, 32]} />
      <meshBasicMaterial
        ref={matRef}
        color="#0FBA8E"
        transparent
        opacity={0.32}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  )
}

function HouseArchitecture({
  glowZones,
  isRunning,
  reducedMotion,
}: {
  glowZones: Set<PlacedZone>
  isRunning: boolean
  reducedMotion: boolean
}) {
  const wallMat = {
    color: '#2c415c',
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  } as const

  // Ridge runs left-to-right (along X); slopes face +Z and -Z cleanly matching gable ends at X = ±2.75.
  const roofRise = 1.35
  const roofHalfSpan = 1.95
  const roofPitchRad = Math.atan2(roofRise, roofHalfSpan)
  const roofSlopeLen = Math.hypot(roofRise, roofHalfSpan) + 0.28

  return (
    <group>
      {/* Subtle ground grid */}
      <gridHelper args={[20, 20, '#2c415e', '#1b2a40']} position={[0, -0.01, 0]} />

      {/* Outside yard zone pad */}
      <mesh position={[-4.1, 0.01, 0.8]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.6, 3.2]} />
        <meshBasicMaterial color="#1a2c42" transparent opacity={0.65} />
      </mesh>
      <Line
        points={[
          [-5.4, 0.02, -0.8],
          [-2.8, 0.02, -0.8],
          [-2.8, 0.02, 2.4],
          [-5.4, 0.02, 2.4],
          [-5.4, 0.02, -0.8],
        ]}
        color="#334c6b"
        lineWidth={1}
        dashed
        dashSize={0.22}
        gapSize={0.14}
      />

      {/* Cutaway basement / lower level */}
      <group position={[0, -0.7, 0]}>
        <mesh position={[0, -0.68, 0]} receiveShadow>
          <boxGeometry args={[5.4, 0.08, 3.8]} />
          <meshStandardMaterial color="#18273b" roughness={0.9} />
          <Edges color="#324967" />
        </mesh>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[5.4, 1.32, 3.8]} />
          <meshStandardMaterial color="#1d2f47" transparent opacity={0.16} depthWrite={false} />
          <Edges color="#375172" />
        </mesh>
      </group>

      {/* Main living + utility floor (ground level) */}
      <group position={[0, 1.0, 0]}>
        <mesh position={[0, -0.96, 0]}>
          <boxGeometry args={[5.6, 0.08, 4.0]} />
          <meshStandardMaterial color="#1d2f47" transparent opacity={0.78} roughness={0.85} />
          <Edges color="#3b5678" />
        </mesh>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[5.5, 1.92, 3.9]} />
          <meshStandardMaterial {...wallMat} />
          <Edges color="#48678f" />
        </mesh>
        {/* Interior partition separating living and utility room */}
        <mesh position={[0.35, -0.02, -0.2]}>
          <boxGeometry args={[0.06, 1.84, 3.4]} />
          <meshStandardMaterial color="#314866" transparent opacity={0.28} depthWrite={false} />
        </mesh>
      </group>

      {/* Attic floor + gable ends aligned with X-axis ridge */}
      <group>
        <mesh position={[0, 2.0, 0]}>
          <boxGeometry args={[5.6, 0.07, 4.0]} />
          <meshStandardMaterial color="#20334d" transparent opacity={0.65} />
          <Edges color="#48678f" />
        </mesh>
        {/* Left & right gable end triangles */}
        <Line
          points={[
            [-2.75, 2.04, -1.95],
            [-2.75, 2.04 + roofRise, 0],
            [-2.75, 2.04, 1.95],
          ]}
          color="#4f6f98"
          lineWidth={1.2}
        />
        <Line
          points={[
            [2.75, 2.04, -1.95],
            [2.75, 2.04 + roofRise, 0],
            [2.75, 2.04, 1.95],
          ]}
          color="#4f6f98"
          lineWidth={1.2}
        />
        {/* Ridge beam */}
        <Line
          points={[
            [-2.95, 2.04 + roofRise, 0],
            [2.95, 2.04 + roofRise, 0],
          ]}
          color="#6486b3"
          lineWidth={1.5}
        />
      </group>

      {/* Pitched roof planes */}
      <group>
        <mesh position={[0, 2.04 + roofRise / 2 - 0.04, roofHalfSpan / 2 + 0.06]} rotation={[roofPitchRad, 0, 0]}>
          <boxGeometry args={[5.9, 0.06, roofSlopeLen]} />
          <meshStandardMaterial color="#22354f" transparent opacity={0.5} roughness={0.8} />
          <Edges color="#5a7da8" />
        </mesh>
        <mesh position={[0, 2.04 + roofRise / 2 - 0.04, -(roofHalfSpan / 2 + 0.06)]} rotation={[-roofPitchRad, 0, 0]}>
          <boxGeometry args={[5.9, 0.06, roofSlopeLen]} />
          <meshStandardMaterial color="#1f3048" transparent opacity={0.42} roughness={0.8} />
          <Edges color="#4a6990" />
        </mesh>
      </group>

      {/* Grid connection facade stub */}
      <group position={[2.8, 0.6, 1.05]}>
        <mesh>
          <boxGeometry args={[0.12, 0.7, 0.6]} />
          <meshStandardMaterial color="#2a405c" transparent opacity={0.45} />
          <Edges color="#4e6e96" />
        </mesh>
        <Line
          points={[
            [0.06, -0.3, 0],
            [0.06, -0.6, 0],
            [0.65, -0.6, 0],
          ]}
          color="#4e6e96"
          lineWidth={1.2}
        />
      </group>

      {/* Soft discovery glow on zones with processed evidence while run is active */}
      {isRunning &&
        [...glowZones].map((zone) => (
          <DiscoveryGlowRing
            key={zone}
            position={ZONE_ANCHORS[zone].center}
            active={isRunning}
            reducedMotion={reducedMotion}
          />
        ))}
    </group>
  )
}

function CandidateWireframe({ size, position = [0, 0, 0] }: { size: Vec3; position?: Vec3 }) {
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2]
  const [px, py, pz] = position
  const corners: Vec3[] = [
    [px - hx, py - hy, pz - hz],
    [px + hx, py - hy, pz - hz],
    [px + hx, py - hy, pz + hz],
    [px - hx, py - hy, pz + hz],
    [px - hx, py + hy, pz - hz],
    [px + hx, py + hy, pz - hz],
    [px + hx, py + hy, pz + hz],
    [px - hx, py + hy, pz + hz],
  ]
  const segments: [Vec3, Vec3][] = [
    [corners[0], corners[1]],
    [corners[1], corners[2]],
    [corners[2], corners[3]],
    [corners[3], corners[0]],
    [corners[4], corners[5]],
    [corners[5], corners[6]],
    [corners[6], corners[7]],
    [corners[7], corners[4]],
    [corners[0], corners[4]],
    [corners[1], corners[5]],
    [corners[2], corners[6]],
    [corners[3], corners[7]],
  ]
  return (
    <group>
      <mesh position={position}>
        <boxGeometry args={size} />
        <meshBasicMaterial color="#60a5fa" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      {segments.map(([a, b], idx) => (
        <Line key={idx} points={[a, b]} color="#93c5fd" lineWidth={1.4} dashed dashSize={0.12} gapSize={0.08} />
      ))}
    </group>
  )
}

function EquipmentGeometry({ entity, selected }: { entity: Entity; selected: boolean }) {
  const solidColor = selected ? '#3b82f6' : '#7b92b2'
  const edgeColor = selected ? '#dbeafe' : '#cbd5e1'
  const roofPitch = Math.atan2(1.35, 1.95)

  if (!entity.existing) {
    // Installation candidates must never look solid or installed.
    switch (entity.type) {
      case 'roof':
        return (
          <group rotation={[roofPitch, 0, 0]}>
            <CandidateWireframe size={[2.2, 0.08, 1.3]} />
          </group>
        )
      case 'heat_pump_location':
        return <CandidateWireframe size={[0.92, 0.72, 0.42]} />
      case 'hot_water_tank':
      case 'heating_system':
        return <CandidateWireframe size={[0.58, 0.95, 0.58]} />
      default:
        return <CandidateWireframe size={[0.56, 0.76, 0.34]} />
    }
  }

  switch (entity.type) {
    case 'roof':
      return (
        <mesh rotation={[roofPitch, 0, 0]}>
          <boxGeometry args={[2.3, 0.06, 1.35]} />
          <meshStandardMaterial color={selected ? '#2563eb' : '#475f7f'} roughness={0.6} />
          <Edges color={edgeColor} />
        </mesh>
      )
    case 'meter_cabinet':
      return (
        <mesh>
          <boxGeometry args={[0.54, 0.84, 0.26]} />
          <meshStandardMaterial color={solidColor} roughness={0.5} />
          <Edges color={edgeColor} />
        </mesh>
      )
    case 'house_connection':
      return (
        <mesh>
          <boxGeometry args={[0.42, 0.48, 0.22]} />
          <meshStandardMaterial color={solidColor} roughness={0.55} />
          <Edges color={edgeColor} />
        </mesh>
      )
    case 'heating_system':
      return (
        <mesh>
          <cylinderGeometry args={[0.28, 0.28, 0.85, 20]} />
          <meshStandardMaterial color={solidColor} roughness={0.45} />
          <Edges color={edgeColor} />
        </mesh>
      )
    case 'hot_water_tank':
      return (
        <mesh>
          <cylinderGeometry args={[0.25, 0.25, 0.98, 20]} />
          <meshStandardMaterial color={solidColor} roughness={0.4} />
          <Edges color={edgeColor} />
        </mesh>
      )
    case 'heat_pump_location':
      return (
        <group>
          <mesh>
            <boxGeometry args={[0.88, 0.68, 0.38]} />
            <meshStandardMaterial color={solidColor} roughness={0.5} />
            <Edges color={edgeColor} />
          </mesh>
          <mesh position={[-0.12, 0.02, 0.2]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.22, 0.22, 0.03, 20]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
        </group>
      )
    case 'wall_opening':
      return (
        <mesh>
          <boxGeometry args={[0.55, 0.72, 0.14]} />
          <meshStandardMaterial color={solidColor} transparent opacity={0.55} />
          <Edges color={edgeColor} />
        </mesh>
      )
    case 'battery_location':
      return (
        <mesh>
          <boxGeometry args={[0.48, 0.88, 0.24]} />
          <meshStandardMaterial color={solidColor} roughness={0.4} />
          <Edges color={edgeColor} />
        </mesh>
      )
    case 'inverter_location':
      return (
        <mesh>
          <boxGeometry args={[0.44, 0.56, 0.2]} />
          <meshStandardMaterial color={solidColor} roughness={0.4} />
          <Edges color={edgeColor} />
        </mesh>
      )
    default:
      return (
        <mesh>
          <boxGeometry args={[0.48, 0.48, 0.48]} />
          <meshStandardMaterial color={solidColor} roughness={0.5} />
          <Edges color={edgeColor} />
        </mesh>
      )
  }
}

// Below this canvas width the "Candidate" text under a hotspot would collide with its neighbours (the canvas is
// ~560 px at 1440×900 and ~400 px at 1280×720). The dashed ring and the aria-label still say "candidate".
const COMPACT_CANVAS_WIDTH = 480

function HotspotButton({
  entity,
  findings,
  selected,
  compact,
  onSelect,
  registerRef,
}: {
  entity: Entity
  findings: Finding[]
  selected: boolean
  compact: boolean
  onSelect: (id: string) => void
  registerRef: (id: string, el: HTMLDivElement | null) => void
}) {
  const [hovered, setHovered] = useState(false)
  const { Icon } = ENTITY_META[entity.type]
  const { openFindings, highestSeverity } = getEntityOpenFindings(entity, findings)
  const openCount = openFindings.length
  const issueLabel = openCount === 0 ? 'no open issues' : `${openCount} open ${openCount === 1 ? 'issue' : 'issues'}`
  const statusTag = entity.existing ? '' : ' (Candidate)'
  const ariaLabel = `${entity.label}${statusTag} · ${ZONE_LABELS[entity.zone]} · ${issueLabel}`

  const ringClass = highestSeverity
    ? SEVERITY_RING[highestSeverity]
    : 'border-slate-500/80 bg-canvas/90 text-slate-100'

  const keyAssertion = entity.assertions[0]

  return (
    <div
      ref={(el) => registerRef(entity.id, el)}
      data-hotspot={entity.id}
      className="pointer-events-auto absolute top-0 left-0"
      style={{ display: 'none' }}
    >
      <div className="relative flex flex-col items-center">
        <button
          type="button"
          aria-label={ariaLabel}
          aria-pressed={selected}
          onClick={() => onSelect(entity.id)}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
          className={cn(
            'relative flex size-9 items-center justify-center rounded-full border-2 shadow-md transition-transform duration-150 hover:scale-105 focus-visible:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
            ringClass,
            !entity.existing && 'border-dashed',
            selected && 'ring-4 ring-primary/60 border-primary scale-105',
          )}
        >
          <Icon className="size-4" aria-hidden />
          {openCount > 0 && (
            <span
              className={cn(
                'absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white tabular',
                highestSeverity === 'high'
                  ? 'bg-red-600'
                  : highestSeverity === 'medium'
                    ? 'bg-amber-600'
                    : 'bg-slate-600',
              )}
            >
              {openCount}
            </span>
          )}
        </button>

        {!entity.existing && !compact && (
          <span className="mt-1 rounded-full border border-dashed border-sky-400/70 bg-canvas/90 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-sky-200">
            Candidate
          </span>
        )}

        {hovered && (
          <div
            role="tooltip"
            className="pointer-events-none absolute bottom-full mb-2 w-52 rounded-lg border border-slate-700 bg-slate-950/95 px-2.5 py-2 text-left text-xs text-slate-100 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 font-medium">
              <span className="truncate">{entity.label}</span>
              <span className="shrink-0 text-[10px] text-slate-300">
                {entity.existing ? 'Existing' : 'Candidate'}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">{ZONE_LABELS[entity.zone]}</div>
            {keyAssertion && (
              <div className="mt-1 truncate text-[11px] text-slate-200">
                {keyAssertion.label}: {keyAssertion.value}
              </div>
            )}
            {openCount > 0 && (
              <div className="mt-1 text-[11px] font-medium text-amber-300">
                {openCount} open {openCount === 1 ? 'action' : 'actions'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function HouseScene3D({
  entities,
  findings,
  evidence,
  run,
  selectedEntityId,
  resetSignal,
  onSelectEntity,
  quiet = false,
}: HouseScene3DProps) {
  const prefersReducedMotion = Boolean(useReducedMotion())
  const [pageHidden, setPageHidden] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  )
  const hotspotRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const containerRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      setCompact(entry.contentRect.width < COMPACT_CANVAS_WIDTH)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const onVis = () => setPageHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const placedEntities = useMemo(() => computePlacedEntities(entities), [entities])

  const glowZones = useMemo(() => {
    const zones = new Set<PlacedZone>()
    if (run.status !== 'running') return zones
    for (const p of placedEntities) {
      if (hasProcessedEvidence(p.entity, findings, evidence)) {
        zones.add(p.entity.zone as PlacedZone)
      }
    }
    return zones
  }, [run.status, placedEntities, findings, evidence])

  const registerRef = (id: string, el: HTMLDivElement | null) => {
    if (el) hotspotRefs.current[id] = el
    else delete hotspotRefs.current[id]
  }

  return (
    <div ref={containerRef} className="relative size-full">
      <Canvas
        frameloop={pageHidden ? 'never' : 'demand'}
        dpr={[1, 2]}
        camera={{ position: DEFAULT_CAMERA_POSITION, fov: 38, near: 0.1, far: 100 }}
        className={cn('size-full touch-none', quiet && 'pointer-events-none')}
      >
        <color attach="background" args={['#111C2E']} />
        <ambientLight intensity={0.75} />
        <directionalLight position={[8, 12, 6]} intensity={0.95} />
        <directionalLight position={[-6, 4, -5]} intensity={0.35} color="#93c5fd" />

        <HouseArchitecture
          glowZones={glowZones}
          isRunning={run.status === 'running'}
          reducedMotion={prefersReducedMotion}
        />

        {placedEntities.map((placed) => (
          <group key={placed.entity.id} position={placed.position}>
            <EquipmentGeometry entity={placed.entity} selected={selectedEntityId === placed.entity.id} />
          </group>
        ))}

        {!quiet && <HotspotProjectionBridge placedEntities={placedEntities} hotspotRefs={hotspotRefs} />}

        <CameraRig
          placedEntities={placedEntities}
          selectedEntityId={selectedEntityId}
          resetSignal={resetSignal}
          reducedMotion={prefersReducedMotion}
          interactive={!quiet}
        />
      </Canvas>

      {/* Projected HTML hotspots (React-owned DOM, avoids React 19 StrictMode unmount conflicts) */}
      {!quiet && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {placedEntities.map(({ entity }) => (
            <HotspotButton
              key={entity.id}
              entity={entity}
              findings={findings}
              selected={selectedEntityId === entity.id}
              compact={compact}
              onSelect={onSelectEntity}
              registerRef={registerRef}
            />
          ))}
        </div>
      )}
    </div>
  )
}
