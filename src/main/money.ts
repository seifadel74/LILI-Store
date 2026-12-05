// Money helpers. DB stores integer cents; APIs work in major units.

export function toCents(v: number): number {
  return Math.round(v * 100)
}

export function toMajor(cents: number): number {
  return cents / 100
}

export function roundQty(qty: number): number {
  return Math.round(qty * 10000) / 10000
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10)
}
