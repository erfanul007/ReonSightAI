import { mockApi } from './mock/mockApi'
import type { Api } from './types'

// One switch point: replace with httpApi once the backend serves /api/v1.
export const api: Api = mockApi
export * from './types'
