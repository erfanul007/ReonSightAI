export const HTTP_MODE = import.meta.env.VITE_API_MODE === 'http'
export const UNAUTHORIZED = 'reonsight:unauthorized'

const BASE = '/api/v1'

export const apiUrl = (path: string) => BASE + path
export const sitePath = (id: string) => '/sites/' + encodeURIComponent(id)
export const evidencePath = (siteId: string, id: string) =>
  sitePath(siteId) + '/evidence/' + encodeURIComponent(id) + '/content'

export class HttpError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(status === 409 ? '409 ' + message : message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(apiUrl(path), { ...init, credentials: 'same-origin' })
  if (response.ok) return response
  if (HTTP_MODE && response.status === 401 && path !== '/auth/login') {
    window.dispatchEvent(new Event(UNAUTHORIZED))
  }

  const body = await response.json().catch(() => null) as {
    error?: { code?: string; message?: string; details?: unknown }
  } | null
  const error = body?.error
  throw new HttpError(response.status, error?.code ?? 'http_error',
    error?.message ?? ('Request failed (' + response.status + ').'), error?.details)
}

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  return (await request(path, init)).json() as Promise<T>
}

export function postJson<T>(path: string, body?: unknown): Promise<T> {
  return getJson(path, body === undefined ? { method: 'POST' } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function login(email: string, password: string) {
  return postJson('/auth/login', { email, password })
}
