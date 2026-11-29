// Entry of the static deck (make pitch → docs/pitch/index.html): the same slides, no router, API or server.
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@/index.css'
import { PitchPage } from './PitchPage'

createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><PitchPage /></MotionConfig>)
