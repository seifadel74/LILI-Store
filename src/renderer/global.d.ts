/// <reference types="vite/client" />

interface LiliBridge {
  invoke: (channel: string, ...args: unknown[]) => Promise<{ ok: boolean; data?: unknown; error?: string }>
}

interface Window {
  lili: LiliBridge
}
