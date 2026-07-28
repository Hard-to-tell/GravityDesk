export type WidgetId = 'black-hole' | 'shelf'
export type ShelfEntryKind = 'file' | 'folder' | 'url' | 'note'

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface WidgetPreferences {
  visible: boolean
  opacity: number
  scale: number
}

export interface AppSettings {
  schemaVersion: 2
  privacyAcknowledged: boolean
  lensEnabled: boolean
  soundEnabled: boolean
  launchAtLogin: boolean
  powerMode: 'adaptive'
  blackHole: WidgetPreferences
  shelf: WidgetPreferences
  positions: Partial<Record<WidgetId, Bounds>>
}

export interface SettingsPatch {
  privacyAcknowledged?: boolean
  lensEnabled?: boolean
  soundEnabled?: boolean
  launchAtLogin?: boolean
  blackHole?: Partial<WidgetPreferences>
  shelf?: Partial<WidgetPreferences>
}

export interface ShelfEntry {
  id: string
  kind: ShelfEntryKind
  title: string
  target?: string
  content?: string
  icon?: string
  accent: string
  order: number
  createdAt: string
  updatedAt: string
}

export interface ShelfEntryInput {
  kind: 'url' | 'note'
  title: string
  target?: string
  content?: string
  icon?: string
  accent?: string
}

export interface FilePreview {
  path: string
  name: string
  kind: 'file' | 'folder'
  icon: string
}

export interface TrashResult {
  path: string
  ok: boolean
  error?: string
}

export interface OpenResult {
  ok: boolean
  error?: string
}

export interface LensCaptureContext {
  displayId: string
  displayBounds: Bounds
  windowBounds: Bounds
  scaleFactor: number
  rotation: number
  frameRate: number
  captureActive: boolean
}

export interface RuntimeState {
  onBattery: boolean
  fullScreenApp: boolean
  desktopActive: boolean
  foregroundKind: 'desktop' | 'app' | 'system' | 'unknown'
  locked: boolean
}

export interface GravityDeskApi {
  platform: string
  files: {
    getDroppedPaths(files: File[]): string[]
    preview(paths: string[]): Promise<FilePreview[]>
    open(path: string): Promise<OpenResult>
  }
  trash: {
    commit(paths: string[]): Promise<TrashResult[]>
  }
  shelf: {
    list(): Promise<ShelfEntry[]>
    addPaths(paths: string[]): Promise<ShelfEntry[]>
    add(entry: ShelfEntryInput): Promise<ShelfEntry>
    update(id: string, patch: Partial<Pick<ShelfEntry, 'title' | 'content' | 'target' | 'icon' | 'accent'>>): Promise<ShelfEntry>
    remove(id: string): Promise<void>
    reorder(ids: string[]): Promise<ShelfEntry[]>
    open(id: string): Promise<OpenResult>
  }
  settings: {
    get(): Promise<AppSettings>
    update(patch: SettingsPatch): Promise<AppSettings>
  }
  capture: {
    getContext(): Promise<LensCaptureContext>
    setLensCaptureDisplay(displayId: string): Promise<boolean>
  }
  widget: {
    showSettings(): Promise<void>
    hide(id: WidgetId): Promise<void>
    beginDrag(screenX: number, screenY: number): void
    updateDrag(screenX: number, screenY: number): void
    endDrag(screenX: number, screenY: number): void
  }
  events: {
    onSettingsChanged(callback: (settings: AppSettings) => void): () => void
    onShelfChanged(callback: (entries: ShelfEntry[]) => void): () => void
    onLensCaptureContext(callback: (context: LensCaptureContext) => void): () => void
    onRuntimeChanged(callback: (state: RuntimeState) => void): () => void
  }
}
