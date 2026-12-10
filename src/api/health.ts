export const HEALTH_PATH = '/actuator/health'
export const LATENCY_SAMPLES = 3
export const DEFAULT_LATENCY_MS = 50

export interface LatencyMeasurer {
  measure: () => Promise<number | null>
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle]
  return Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

export function createLatencyMeasurer(
  fetchImpl: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch> = fetch
): LatencyMeasurer {
  const baseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/+$/, '')

  return {
    async measure(): Promise<number | null> {
      const startedAt = performance.now()
      try {
        const response = await fetchImpl(`${baseUrl}${HEALTH_PATH}`, { method: 'GET' })
        if (!response.ok) return null
        return Math.max(0, Math.round(performance.now() - startedAt))
      } catch {
        return null
      }
    }
  }
}

export async function measureLatencyMs(
  measurer: LatencyMeasurer,
  samples: number = LATENCY_SAMPLES
): Promise<number> {
  const results = await Promise.all(
    Array.from({ length: samples }, () => measurer.measure())
  )
  const values = results.filter((value): value is number => value !== null)
  return median(values) ?? DEFAULT_LATENCY_MS
}