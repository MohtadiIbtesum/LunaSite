import type { Result, Scenario } from './types'

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, options)
  if (!response.ok) {
    const message = await response.json().catch(() => null)
    throw new Error(typeof message?.detail === 'string' ? message.detail : 'Request failed. Check the scenario inputs and API service.')
  }
  return response.json()
}

export function evaluate(scenario: Scenario, signal?: AbortSignal) {
  return request<Result>('/timeseries', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(scenario), signal,
  })
}
