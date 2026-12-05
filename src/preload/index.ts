import { contextBridge, ipcRenderer } from 'electron'

const api = {
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args)
}

export type LiliApi = typeof api

contextBridge.exposeInMainWorld('lili', api)
