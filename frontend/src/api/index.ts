import { httpApi } from './http'
import { mockApi } from './mock/mockApi'
import type { Api } from './types'

// One mode for people: the real backend, in every build and on every dev server. The in-browser mock is only for
// the automated journey test, which asks for it by name.
export const api: Api = import.meta.env.VITE_API_MODE === 'mock' ? mockApi : httpApi
export * from './types'
