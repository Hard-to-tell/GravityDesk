import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BrowserWindow, screen } from 'electron'
import type {
  AppSettings,
  Bounds,
  LensCaptureContext,
  RuntimeState,
  ShelfEntry,
  WidgetId
} from '../shared/contracts'
import type { GravityStore } from './store'

const currentDirectory = dirname(fileURLToPath(import.meta.url))
const WIDGET_BASE_SIZE: Record<WidgetId, { width: number; height: number }> = {
  'black-hole': { width: 252, height: 168 },
  shelf: { width: 620, height: 184 }
}

export class GravityWindows {
  private readonly widgets = new Map<WidgetId, BrowserWindow>()
  private settingsWindow?: BrowserWindow
  private runtime: RuntimeState = {
    onBattery: false,
    fullScreenApp: false,
    desktopActive: false,
    foregroundKind: 'unknown',
    locked: false
  }
  private quitting = false
  private moveTimers = new Map<WidgetId, NodeJS.Timeout>()
  private blackHoleDrag?: {
    offsetX: number
    offsetY: number
    cursorX: number
    cursorY: number
  }
  private dragFrame?: NodeJS.Timeout
  private dragPoll?: NodeJS.Timeout

  constructor(
    private readonly store: GravityStore,
    private readonly preloadPath: string
  ) {}

  createWidgets(): void {
    const settings = this.store.getSettings()
    for (const id of ['black-hole', 'shelf'] as const) {
      const window = this.createWidget(id, settings)
      this.widgets.set(id, window)
    }
  }

  all(): BrowserWindow[] {
    return [...this.widgets.values(), ...(this.settingsWindow ? [this.settingsWindow] : [])]
  }

  get(id: WidgetId): BrowserWindow | undefined {
    return this.widgets.get(id)
  }

  getWidgetId(window: BrowserWindow): WidgetId | undefined {
    return [...this.widgets.entries()].find(([, candidate]) => candidate === window)?.[0]
  }

  showSettings(): void {
    if (
      Boolean(process.env.ELECTRON_RENDERER_URL) &&
      process.env.GRAVITY_DESK_QA_GATE
    ) {
      return
    }
    if (this.settingsWindow && !this.settingsWindow.isDestroyed()) {
      this.settingsWindow.show()
      this.settingsWindow.focus()
      return
    }
    this.settingsWindow = new BrowserWindow({
      width: 540,
      height: 690,
      minWidth: 480,
      minHeight: 600,
      title: 'GravityDesk 设置',
      backgroundColor: '#0c1018',
      autoHideMenuBar: true,
      webPreferences: this.webPreferences()
    })
    for (const widget of this.widgets.values()) {
      widget.setAlwaysOnTop(false)
      widget.hide()
    }
    this.secureWindow(this.settingsWindow)
    this.loadView(this.settingsWindow, 'settings')
    this.settingsWindow.on('closed', () => {
      this.settingsWindow = undefined
      const settings = this.store.getSettings()
      for (const [id, widget] of this.widgets) {
        widget.setAlwaysOnTop(true, 'floating')
        if (this.shouldShow(id, settings)) widget.showInactive()
      }
    })
  }

  async applySettings(settings: AppSettings): Promise<void> {
    for (const id of ['black-hole', 'shelf'] as const) {
      const window = this.widgets.get(id)
      if (!window || window.isDestroyed()) continue
      const preferences = id === 'black-hole' ? settings.blackHole : settings.shelf
      const base = WIDGET_BASE_SIZE[id]
      const size = {
        width: Math.round(base.width * preferences.scale),
        height: Math.round(base.height * preferences.scale)
      }
      const current = window.getBounds()
      window.setBounds({ ...current, ...size }, true)
      window.setOpacity(preferences.opacity)
      if (this.shouldShow(id, settings)) window.showInactive()
      else {
        if (id === 'black-hole') this.cancelBlackHoleDrag()
        window.hide()
      }
    }
  }

  setRuntimeState(runtime: RuntimeState): void {
    this.runtime = runtime
    const settings = this.store.getSettings()
    for (const id of ['black-hole', 'shelf'] as const) {
      const window = this.widgets.get(id)
      if (!window || window.isDestroyed()) continue
      if (this.shouldShow(id, settings)) window.showInactive()
      else {
        if (id === 'black-hole') this.cancelBlackHoleDrag()
        window.hide()
      }
    }
  }

  beginBlackHoleDrag(cursorX: number, cursorY: number): void {
    const window = this.widgets.get('black-hole')
    if (!window || window.isDestroyed() || !window.isVisible()) return
    const bounds = window.getBounds()
    this.blackHoleDrag = {
      offsetX: cursorX - bounds.x,
      offsetY: cursorY - bounds.y,
      cursorX,
      cursorY
    }
    if (this.dragPoll) clearInterval(this.dragPoll)
    this.dragPoll = setInterval(() => {
      const point = screen.getCursorScreenPoint()
      if (!this.blackHoleDrag) return
      this.blackHoleDrag.cursorX = point.x
      this.blackHoleDrag.cursorY = point.y
      this.moveBlackHoleToCursor()
    }, 16)
  }

  updateBlackHoleDrag(cursorX: number, cursorY: number): void {
    if (!this.blackHoleDrag) return
    this.blackHoleDrag.cursorX = cursorX
    this.blackHoleDrag.cursorY = cursorY
    if (this.dragPoll) return
    if (this.dragFrame) return
    this.dragFrame = setTimeout(() => {
      this.dragFrame = undefined
      this.moveBlackHoleToCursor()
    }, 16)
  }

  endBlackHoleDrag(cursorX: number, cursorY: number): void {
    if (!this.blackHoleDrag) return
    const point = screen.getCursorScreenPoint()
    this.blackHoleDrag.cursorX = Number.isFinite(point.x) ? point.x : cursorX
    this.blackHoleDrag.cursorY = Number.isFinite(point.y) ? point.y : cursorY
    if (this.dragFrame) {
      clearTimeout(this.dragFrame)
      this.dragFrame = undefined
    }
    this.moveBlackHoleToCursor()
    this.blackHoleDrag = undefined
    if (this.dragPoll) clearInterval(this.dragPoll)
    this.dragPoll = undefined
    const window = this.widgets.get('black-hole')
    if (window && !window.isDestroyed()) {
      void this.store.setWidgetPosition('black-hole', window.getBounds())
    }
  }

  async hide(id: WidgetId): Promise<void> {
    const patch = id === 'black-hole' ? { blackHole: { visible: false } } : { shelf: { visible: false } }
    await this.store.updateSettings(patch)
    this.widgets.get(id)?.hide()
  }

  lensCaptureContext(runtime: RuntimeState): LensCaptureContext {
    const window = this.widgets.get('black-hole')
    const fallbackDisplay = screen.getPrimaryDisplay()
    const bounds = window && !window.isDestroyed() ? window.getBounds() : { x: 0, y: 0, width: 1, height: 1 }
    const display = window ? screen.getDisplayMatching(bounds) : fallbackDisplay
    const settings = this.store.getSettings()
    const visible = Boolean(window?.isVisible()) && settings.blackHole.visible
    const frameRate = !visible || runtime.locked ? 0 : runtime.onBattery ? 20 : 30
    return {
      displayId: String(display.id),
      displayBounds: display.bounds,
      windowBounds: bounds,
      scaleFactor: display.scaleFactor,
      rotation: display.rotation,
      frameRate,
      captureActive: frameRate > 0 && settings.lensEnabled && this.captureConsent(settings)
    }
  }

  broadcast(channel: string, payload: AppSettings | ShelfEntry[] | LensCaptureContext | RuntimeState): void {
    for (const window of this.all()) {
      if (!window.isDestroyed()) window.webContents.send(channel, payload)
    }
  }

  setQuitting(): void {
    this.quitting = true
  }

  private createWidget(id: WidgetId, settings: AppSettings): BrowserWindow {
    const preferences = id === 'black-hole' ? settings.blackHole : settings.shelf
    const base = WIDGET_BASE_SIZE[id]
    const size = {
      width: Math.round(base.width * preferences.scale),
      height: Math.round(base.height * preferences.scale)
    }
    const bounds = this.initialBounds(id, size, settings.positions[id])
    const window = new BrowserWindow({
      ...bounds,
      title: id === 'black-hole' ? 'GravityDesk 黑洞' : 'GravityDesk 书架',
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: true,
      show: false,
      webPreferences: this.webPreferences()
    })
    window.setAlwaysOnTop(true, 'floating')
    const interactionQa =
      Boolean(process.env.ELECTRON_RENDERER_URL) &&
      process.env.GRAVITY_DESK_QA_GATE === 'interaction'
    if (id === 'black-hole' && !interactionQa) window.setContentProtection(true)
    window.setOpacity(preferences.opacity)
    this.secureWindow(window)
    window.once('ready-to-show', () => {
      if (this.shouldShow(id, this.store.getSettings())) window.showInactive()
    })
    this.loadView(window, id)

    window.on('move', () => {
      this.schedulePositionSave(id, window)
    })
    window.on('resize', () => this.schedulePositionSave(id, window))
    window.on('close', (event) => {
      if (!this.quitting) {
        event.preventDefault()
        window.hide()
      }
    })
    return window
  }

  private initialBounds(
    id: WidgetId,
    size: { width: number; height: number },
    saved?: Bounds
  ): Bounds {
    const display = saved ? screen.getDisplayMatching(saved) : screen.getPrimaryDisplay()
    const workArea = display.workArea
    if (saved) {
      const savedCenterX = saved.x + saved.width / 2
      const savedCenterY = saved.y + saved.height / 2
      const desiredX = id === 'black-hole' ? savedCenterX - size.width / 2 : saved.x
      const desiredY = id === 'black-hole' ? savedCenterY - size.height / 2 : saved.y
      return {
        x: Math.round(
          Math.min(workArea.x + workArea.width - size.width, Math.max(workArea.x, desiredX))
        ),
        y: Math.round(
          Math.min(workArea.y + workArea.height - size.height, Math.max(workArea.y, desiredY))
        ),
        ...size
      }
    }
    return id === 'black-hole'
      ? {
          x: workArea.x + workArea.width - size.width - 36,
          y: workArea.y + workArea.height - size.height - 32,
          ...size
        }
      : {
          x: workArea.x + 40,
          y: workArea.y + workArea.height - size.height - 40,
          ...size
        }
  }

  private webPreferences(): Electron.WebPreferences {
    return {
      preload: this.preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      navigateOnDragDrop: false,
      backgroundThrottling: false
    }
  }

  private secureWindow(window: BrowserWindow): void {
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    if (process.env.ELECTRON_RENDERER_URL) {
      window.webContents.on('did-fail-load', (_event, code, description, url) => {
        console.error(`[renderer] failed ${code} ${description} ${url}`)
      })
      window.webContents.on('preload-error', (_event, preloadPath, error) => {
        console.error(`[preload] ${preloadPath}`, error)
      })
      window.webContents.on('render-process-gone', (_event, details) => {
        console.error(`[renderer] gone ${details.reason}`)
      })
    }
  }

  private loadView(window: BrowserWindow, view: WidgetId | 'settings'): void {
    const effectiveView =
      view === 'black-hole' &&
      Boolean(process.env.ELECTRON_RENDERER_URL) &&
      process.env.GRAVITY_DESK_QA_GATE === 'lens-proof'
        ? 'lens-proof'
        : view
    const developmentUrl = process.env.ELECTRON_RENDERER_URL
    if (developmentUrl) {
      void window.loadURL(`${developmentUrl}?view=${encodeURIComponent(effectiveView)}`)
    } else {
      void window.loadFile(join(currentDirectory, '../renderer/index.html'), {
        query: { view: effectiveView }
      })
    }
  }

  private captureConsent(settings: AppSettings): boolean {
    return (
      settings.privacyAcknowledged ||
      (Boolean(process.env.ELECTRON_RENDERER_URL) && process.env.GRAVITY_DESK_QA_PRIVACY === '1')
    )
  }

  private schedulePositionSave(id: WidgetId, window: BrowserWindow): void {
    const previous = this.moveTimers.get(id)
    if (previous) clearTimeout(previous)
    this.moveTimers.set(
      id,
      setTimeout(() => {
        if (!window.isDestroyed()) void this.store.setWidgetPosition(id, window.getBounds())
      }, 300)
    )
  }

  private shouldShow(id: WidgetId, settings: AppSettings): boolean {
    if (this.settingsWindow) return false
    const preferences = id === 'black-hole' ? settings.blackHole : settings.shelf
    if (!preferences.visible || this.runtime.locked) return false
    return id === 'black-hole'
      ? this.runtime.foregroundKind !== 'system' && !this.runtime.fullScreenApp
      : !this.runtime.fullScreenApp
  }

  private moveBlackHoleToCursor(): void {
    const drag = this.blackHoleDrag
    const window = this.widgets.get('black-hole')
    if (!drag || !window || window.isDestroyed()) return
    const scale = this.store.getSettings().blackHole.scale
    const size = {
      width: Math.round(WIDGET_BASE_SIZE['black-hole'].width * scale),
      height: Math.round(WIDGET_BASE_SIZE['black-hole'].height * scale)
    }
    const display = screen.getDisplayNearestPoint({ x: drag.cursorX, y: drag.cursorY })
    const workArea = display.workArea
    const x = Math.round(
      Math.min(
        workArea.x + workArea.width - size.width,
        Math.max(workArea.x, drag.cursorX - drag.offsetX)
      )
    )
    const y = Math.round(
      Math.min(
        workArea.y + workArea.height - size.height,
        Math.max(workArea.y, drag.cursorY - drag.offsetY)
      )
    )
    window.setBounds({ x, y, ...size }, false)
  }

  private cancelBlackHoleDrag(): void {
    if (this.dragFrame) clearTimeout(this.dragFrame)
    if (this.dragPoll) clearInterval(this.dragPoll)
    this.dragFrame = undefined
    this.dragPoll = undefined
    this.blackHoleDrag = undefined
  }
}
