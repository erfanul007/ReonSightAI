import { httpApi } from './http'
import { mockApi } from './mock/mockApi'
import type { Api } from './types'

export const api: Api = import.meta.env.VITE_API_MODE === 'http' ? httpApi : mockApi
export * from './types'
