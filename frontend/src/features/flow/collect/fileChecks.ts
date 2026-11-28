// Client-side checks for site media (decision D11): photos, or MP4/MOV/WebM clips up to 2 min and 200 MB.
export const MAX_FILE_BYTES = 200 * 1024 * 1024
export const MAX_VIDEO_SECONDS = 120
const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm'])
const VIDEO_EXTS = ['.mp4', '.mov', '.webm']

const hasExt = (file: File, exts: string[]) => exts.some((ext) => file.name.toLowerCase().endsWith(ext))

export function checkMediaFile(file: File): { ok: true } | { ok: false; reason: string } {
  if (file.size > MAX_FILE_BYTES) return { ok: false, reason: `${file.name} is larger than 200 MB.` }
  if (file.type.startsWith('image/')) return { ok: true }
  if (VIDEO_TYPES.has(file.type) || hasExt(file, VIDEO_EXTS)) return { ok: true }
  if (file.type.startsWith('video/')) return { ok: false, reason: `${file.name} is not MP4, MOV or WebM.` }
  return { ok: false, reason: `${file.name} is not a photo or a supported video.` }
}

export const isVideo = (file: File) => file.type.startsWith('video/') || hasExt(file, VIDEO_EXTS)

/** Local duration from metadata. Null when the browser cannot tell; the server checks again. */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return resolve(null)
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    let settled = false
    const finish = (value: number | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), 1500)
    video.preload = 'metadata'
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null)
    video.onerror = () => finish(null)
    video.src = url
  })
}

/** Splits a drop into files that may be uploaded and one plain sentence per rejected file. */
export async function validateMedia(files: File[]): Promise<{ accepted: File[]; problems: string[] }> {
  const accepted: File[] = []
  const problems: string[] = []
  for (const file of files) {
    const check = checkMediaFile(file)
    if (!check.ok) {
      problems.push(check.reason)
      continue
    }
    if (isVideo(file)) {
      const seconds = await readVideoDuration(file)
      if (seconds !== null && seconds > MAX_VIDEO_SECONDS) {
        problems.push(`${file.name} is longer than 2 minutes.`)
        continue
      }
    }
    accepted.push(file)
  }
  return { accepted, problems }
}
