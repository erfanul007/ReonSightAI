import { BOT } from './route'

/** The sun bot: an original ReonSight helper. All motion is CSS on transforms (`.bot` rules in index.css). */
export function Bot() {
  return (
    <svg viewBox="0 0 34 34" width={BOT} height={BOT} className="bot-body" aria-hidden>
      {/* grabber arm, out only while working */}
      <g className="bot-arm">
        <path d="M24 19 h6" stroke="#10241c" strokeWidth="2" strokeLinecap="round" />
        <path d="M30 16.5 v5 M30 16.5 h2 M30 21.5 h2" stroke="#10241c" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      </g>
      {/* sparks where the arm strikes */}
      <g className="bot-spark" stroke="#ffb020" strokeWidth="1.6" strokeLinecap="round">
        <path d="M34 15 l3 -3 M35 19 h4 M34 23 l3 3" />
      </g>
      {/* treads */}
      <rect x="5" y="25" width="24" height="8" rx="4" fill="#10241c" />
      {[10, 17, 24].map((cx) => (
        <g key={cx} className="bot-wheel">
          <circle cx={cx} cy="29" r="2.4" fill="#9fb5aa" />
          <path d={`M${cx} 26.6 v2.4`} stroke="#10241c" strokeWidth="1.2" />
        </g>
      ))}
      {/* body with its small solar panel */}
      <rect x="7" y="13" width="20" height="13" rx="3.5" fill="#ffb020" stroke="#10241c" strokeWidth="1.5" />
      <rect x="11" y="16.5" width="12" height="6" rx="1" fill="#1a332b" />
      <path d="M15 16.5 v6 M19 16.5 v6 M11 19.5 h12" stroke="#ffb020" strokeWidth="0.7" />
      {/* neck and binocular eyes */}
      <path d="M17 13 v-3" stroke="#10241c" strokeWidth="2" />
      <g className="bot-eyes">
        <rect x="6.5" y="2.5" width="10" height="8.5" rx="4" fill="#fff" stroke="#10241c" strokeWidth="1.5" />
        <rect x="17.5" y="2.5" width="10" height="8.5" rx="4" fill="#fff" stroke="#10241c" strokeWidth="1.5" />
        <circle cx="12.5" cy="7" r="2" fill="#10241c" />
        <circle cx="23.5" cy="7" r="2" fill="#10241c" />
      </g>
    </svg>
  )
}
