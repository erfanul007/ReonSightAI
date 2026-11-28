"use client";
import type { Flag, ItemResult, Zone } from "@/lib/types";

export const ZONES: { id: Zone; label: string }[] = [
  { id: "roof", label: "Roof" },
  { id: "meter", label: "Meter cabinet" },
  { id: "heating", label: "Heating room" },
  { id: "outdoor", label: "Heat pump spot" },
  { id: "customer", label: "Customer" },
  { id: "grid", label: "Grid paperwork" },
];

type ZoneState = { level: "storm" | "cloud" | "clear"; done: number; total: number };

export function zoneState(zone: Zone, items: ItemResult[], flags: Flag[]): ZoneState {
  const its = items.filter((i) => i.zone === zone && !["human_only", "not_applicable"].includes(i.status));
  const fl = flags.filter((f) => f.zone === zone);
  const level = fl.some((f) => f.level === "storm") ? "storm" : fl.length || its.some((i) => i.status === "conflict") ? "cloud" : "clear";
  return { level, done: its.filter((i) => i.status === "filled").length, total: its.length };
}

const COLOR = { storm: "var(--storm)", cloud: "var(--cloud)", clear: "var(--good)" };

export function House({ items, flags, onZone, active }: { items: ItemResult[]; flags: Flag[]; onZone: (z: Zone) => void; active?: Zone }) {
  const s = Object.fromEntries(ZONES.map((z) => [z.id, zoneState(z.id, items, flags)])) as Record<Zone, ZoneState>;
  const stroke = (z: Zone) => COLOR[s[z].level];
  const fill = (z: Zone) => (s[z].level === "clear" ? "rgba(61,220,151,0.07)" : s[z].level === "storm" ? "rgba(255,79,109,0.12)" : "rgba(255,181,71,0.10)");
  const line = "rgba(140,205,255,0.55)";
  const faint = "rgba(140,205,255,0.22)";

  const Label = ({ z, x, y, anchor = "middle" }: { z: Zone; x: number; y: number; anchor?: "start" | "middle" | "end" }) => {
    const st = s[z];
    const name = ZONES.find((q) => q.id === z)!.label;
    const icon = st.level === "storm" ? "⛈" : st.level === "cloud" ? "☁" : "☀";
    const w = 16 + (name.length + String(st.done).length + String(st.total).length + 4) * 7.2;
    const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
    return (
      <g>
        <rect x={x0} y={y - 14} width={w} height={22} rx={11} fill="#071827" stroke={stroke(z)} strokeWidth={active === z ? 2 : 1} />
        <text x={x0 + 9} y={y + 1.5} className="zone-label" fill="var(--ink)">
          {icon} {name} <tspan fill="var(--muted)">{st.done}/{st.total}</tspan>
        </text>
      </g>
    );
  };

  const zoneProps = (z: Zone) => ({ className: "zone", onClick: () => onZone(z), stroke: stroke(z), fill: fill(z), strokeWidth: active === z ? 2.5 : 1.5 });

  return (
    <svg viewBox="0 0 760 470" role="img" aria-label="House overview: each area shows whether the visit captured it">
      <defs>
        <pattern id="tiles" width="16" height="9" patternUnits="userSpaceOnUse">
          <path d="M0 9 Q4 3 8 9 Q12 3 16 9" fill="none" stroke={faint} strokeWidth="1" />
        </pattern>
        <pattern id="earth" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(140,205,255,0.08)" strokeWidth="2" />
        </pattern>
        <filter id="glow"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>

      {/* ground and earth */}
      <rect x="0" y="330" width="760" height="140" fill="url(#earth)" />
      <line x1="0" y1="330" x2="760" y2="330" stroke={line} strokeWidth="1.5" />

      {/* grid connection: pole and cable */}
      <g {...zoneProps("grid")}>
        <path d="M58 330 L58 150 M40 160 L76 160 M44 176 L72 176" fill="none" />
        <path d="M76 160 Q140 200 196 228" fill="none" strokeDasharray="4 4" />
        <rect x="30" y="140" width="56" height="200" fill="transparent" stroke="none" />
      </g>

      {/* roof */}
      <g {...zoneProps("roof")}>
        <path d="M178 196 L380 66 L582 196 Z" />
        <path d="M178 196 L380 66 L582 196 Z" fill="url(#tiles)" stroke="none" />
        <rect x="452" y="96" width="20" height="44" fill="#071827" />
        {/* garage with fibre-cement roof */}
        <path d="M598 262 L690 252 L690 330 L598 330 Z" fill="rgba(255,255,255,0.02)" />
        <path d="M592 264 L696 250" strokeWidth="3" />
      </g>
      {/* facade */}
      <rect x="196" y="196" width="368" height="134" fill="rgba(140,205,255,0.03)" stroke={line} strokeWidth="1.5" />
      {[226, 304, 462].map((x) => <rect key={x} x={x} y="218" width="44" height="36" fill="none" stroke={faint} />)}
      {[226, 462].map((x) => <rect key={x} x={x} y="270" width="44" height="36" fill="none" stroke={faint} />)}

      {/* customer: the front door, where the conversation happens */}
      <g {...zoneProps("customer")}>
        <rect x="364" y="262" width="44" height="68" rx="3" />
        <circle cx="400" cy="298" r="2.5" fill={stroke("customer")} />
      </g>

      {/* basement */}
      <rect x="196" y="330" width="368" height="104" fill="rgba(140,205,255,0.03)" stroke={line} strokeDasharray="5 4" />
      <g {...zoneProps("heating")}>
        <rect x="206" y="342" width="196" height="82" rx="4" />
        <rect x="226" y="356" width="34" height="54" rx="3" fill="none" />
        <circle cx="304" cy="380" r="24" fill="none" />
        <path d="M260 372 H280" fill="none" />
      </g>
      <g {...zoneProps("meter")}>
        <rect x="412" y="342" width="142" height="82" rx="4" />
        <rect x="430" y="354" width="54" height="60" rx="2" fill="none" />
        {[440, 456, 472].map((x) => <circle key={x} cx={x} cy="372" r="4" fill="none" />)}
        <path d="M500 414 L500 360 L520 360 L520 352 L540 352" fill="none" />
      </g>

      {/* outdoor heat pump spot */}
      <g {...zoneProps("outdoor")}>
        <rect x="620" y="352" width="0" height="0" />
        <rect x="604" y="288" width="72" height="42" rx="5" transform="translate(-10 0)" />
        <circle cx="628" cy="309" r="13" fill="none" />
        <path d="M640 296 H664 M640 304 H664 M640 312 H664 M640 320 H664" fill="none" transform="translate(-6 0)" />
        <path d="M564 384 Q590 384 600 330" fill="none" strokeDasharray="3 4" />
      </g>

      {/* storm halos */}
      {ZONES.filter((z) => s[z.id].level === "storm").map((z) => {
        const c = { roof: [380, 140], meter: [483, 383], heating: [304, 383], outdoor: [630, 309], customer: [386, 296], grid: [58, 210] }[z.id];
        return <circle key={z.id} cx={c[0]} cy={c[1]} r="46" fill="none" stroke="var(--storm)" strokeWidth="2" className="pulse" filter="url(#glow)" />;
      })}

      {/* labels */}
      <Label z="roof" x={380} y={40} />
      <Label z="grid" x={20} y={112} anchor="start" />
      <Label z="customer" x={386} y={250} />
      <Label z="outdoor" x={740} y={276} anchor="end" />
      <Label z="heating" x={304} y={456} />
      <Label z="meter" x={483} y={456} />
    </svg>
  );
}
