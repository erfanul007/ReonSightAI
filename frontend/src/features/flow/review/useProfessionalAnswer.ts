import { useState } from 'react'
import { useAnswerClarification, useUploadEvidence } from '@/api/hooks'
import type { Clarification } from '@/api/types'

/** The typed answer for a clarification only a professional can give (e.g. the verified main fuse). */
export function useProfessionalAnswer(siteId: string, clarification?: Clarification) {
  const answerMutation = useAnswerClarification(siteId)
  const uploadMutation = useUploadEvidence(siteId)
  const [value, setValue] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [uploadedIds, setUploadedIds] = useState<string[]>([])
  const [unknown, setUnknown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const control = clarification?.control
  const saving = answerMutation.isPending || uploadMutation.isPending
  const canSubmit = unknown || (control?.type === 'upload' ? files.length > 0 : Boolean(value.trim()))

  async function submit(): Promise<boolean> {
    if (!clarification || !control) return false
    setError(null)
    try {
      let answer: string | string[] = unknown ? 'unknown' : value.trim()
      if (!unknown && control.type === 'upload') {
        const ids = uploadedIds.length ? uploadedIds : (await uploadMutation.mutateAsync(files)).map(({ id }) => id)
        setUploadedIds(ids)
        answer = ids
      }
      await answerMutation.mutateAsync({ clarificationId: clarification.id, answer })
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the answer')
      return false
    }
  }
  return { value, setValue, setFiles, setUploadedIds, unknown, setUnknown, error, saving, canSubmit, submit }
}

export type ProfessionalAnswerState = ReturnType<typeof useProfessionalAnswer>
