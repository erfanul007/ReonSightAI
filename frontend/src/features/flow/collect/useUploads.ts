import { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '@/api'
import { keys } from '@/api/hooks'
import { plainMessage } from '../analyse/useStartAnalysis'

type UploadInput = File | { kind: 'note' | 'transcript'; text: string }

export type PendingUpload = {
  key: string
  name: string
  input: UploadInput
  status: 'queued' | 'uploading' | 'failed'
  error?: string
}

let counter = 0
const isFile = (input: UploadInput): input is File => typeof File !== 'undefined' && input instanceof File

/**
 * Uploads one item at a time so every row shows its own real state (queued, uploading, failed + retry).
 * A row only disappears once the refetched snapshot contains the new evidence, so nothing flickers.
 */
export function useUploads(siteId: string) {
  const qc = useQueryClient()
  const [items, setItems] = useState<PendingUpload[]>([])
  const chain = useRef<Promise<void>>(Promise.resolve())

  const patch = useCallback((key: string, next: Partial<PendingUpload>) => {
    setItems((all) => all.map((item) => (item.key === key ? { ...item, ...next } : item)))
  }, [])

  const run = useCallback(
    async (key: string, input: UploadInput) => {
      patch(key, { status: 'uploading', error: undefined })
      try {
        await api.uploadEvidence(siteId, isFile(input) ? [input] : input)
        await qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
        void qc.invalidateQueries({ queryKey: keys.sites })
        setItems((all) => all.filter((item) => item.key !== key))
      } catch (error) {
        patch(key, { status: 'failed', error: plainMessage(error) })
      }
    },
    [patch, qc, siteId],
  )

  const enqueue = useCallback(
    (key: string, input: UploadInput) => {
      chain.current = chain.current.then(() => run(key, input))
    },
    [run],
  )

  const add = useCallback(
    (inputs: UploadInput[]) => {
      const created = inputs.map((input) => ({
        key: `upload-${++counter}`,
        name: isFile(input) ? input.name : input.kind === 'note' ? 'Your note' : 'Your transcript',
        input,
        status: 'queued' as const,
      }))
      setItems((all) => [...all, ...created])
      for (const item of created) enqueue(item.key, item.input)
    },
    [enqueue],
  )

  const retry = useCallback(
    (key: string) => {
      const item = items.find((entry) => entry.key === key)
      if (!item) return
      patch(key, { status: 'queued', error: undefined })
      enqueue(key, item.input)
    },
    [enqueue, items, patch],
  )

  const skip = useCallback((key: string) => setItems((all) => all.filter((item) => item.key !== key)), [])

  return { items, add, retry, skip, busy: items.some((item) => item.status !== 'failed') }
}
