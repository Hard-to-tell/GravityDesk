import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppSettings,
  GravityDeskApi,
  LensCaptureContext,
  RuntimeState,
  ShelfEntry
} from '../shared/contracts'

function eventSubscription<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: GravityDeskApi = {
  platform: process.platform,
  files: {
    getDroppedPaths(files) {
      return files.map((file) => webUtils.getPathForFile(file)).filter(Boolean)
    },
    preview: (paths) => ipcRenderer.invoke('files:preview', paths),
    open: (path) => ipcRenderer.invoke('files:open', path)
  },
  trash: {
    commit: (paths) => ipcRenderer.invoke('trash:commit', paths)
  },
  shelf: {
    list: () => ipcRenderer.invoke('shelf:list'),
    addPaths: (paths) => ipcRenderer.invoke('shelf:add-paths', paths),
    add: (entry) => ipcRenderer.invoke('shelf:add', entry),
    update: (id, patch) => ipcRenderer.invoke('shelf:update', id, patch),
    remove: (id) => ipcRenderer.invoke('shelf:remove', id),
    reorder: (ids) => ipcRenderer.invoke('shelf:reorder', ids),
    open: (id) => ipcRenderer.invoke('shelf:open', id)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch)
  },
  capture: {
    getContext: () => ipcRenderer.invoke('capture:get-context'),
    setLensCaptureDisplay: (displayId) =>
      ipcRenderer.invoke('capture:set-lens-display', displayId)
  },
  widget: {
    showSettings: () => ipcRenderer.invoke('widget:show-settings'),
    hide: (id) => ipcRenderer.invoke('widget:hide', id),
    beginDrag: (screenX, screenY) => ipcRenderer.send('widget:drag-begin', screenX, screenY),
    updateDrag: (screenX, screenY) => ipcRenderer.send('widget:drag-update', screenX, screenY),
    endDrag: (screenX, screenY) => ipcRenderer.send('widget:drag-end', screenX, screenY)
  },
  events: {
    onSettingsChanged: (callback) =>
      eventSubscription<AppSettings>('settings:changed', callback),
    onShelfChanged: (callback) => eventSubscription<ShelfEntry[]>('shelf:changed', callback),
    onLensCaptureContext: (callback) =>
      eventSubscription<LensCaptureContext>('capture:context', callback),
    onRuntimeChanged: (callback) =>
      eventSubscription<RuntimeState>('runtime:changed', callback)
  }
}

contextBridge.exposeInMainWorld('gravityDesk', api)
