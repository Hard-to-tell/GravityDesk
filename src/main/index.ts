import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, type ChildProcess } from 'node:child_process'
import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  screen,
  session,
  shell,
  Tray
} from 'electron'
import type {
  AppSettings,
  RuntimeState,
  SettingsPatch,
  ShelfEntryInput,
  WidgetId
} from '../shared/contracts'
import { GRAVITY_DESK_BUILD_ID } from '../shared/build-info'
import { getProtectedRoots } from './path-safety'
import { previewPaths, ShelfService, TrashService } from './services'
import { GravityStore } from './store'
import { GravityWindows } from './window-manager'

const currentDirectory = dirname(fileURLToPath(import.meta.url))
const qaDesktopActive = !app.isPackaged && process.env.GRAVITY_DESK_QA_DESKTOP === '1'
const qaGate = !app.isPackaged ? process.env.GRAVITY_DESK_QA_GATE : undefined
const qaUserDataPath = !app.isPackaged ? process.env.GRAVITY_DESK_QA_USER_DATA : undefined
if (qaUserDataPath) app.setPath('userData', qaUserDataPath)
const trayIconData =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAANaSURBVFhH7VZfSFNRGPdF7GVSgtnDTPCt6MFAKAItgnlPC4SsB+ulCKV6KK0wiHwqKNAHnf1Rd7dpy6VbhsJAsSQRK5eSprZQt3WnhDWEJZluKufc+M52r/ce/DOLoGA/+CGTc36/7/vO+b5zExLiiCOO/wmi+XgmMelyCc9dIUauHD8/34Gdl7pxe3EX4dEd+n8+Tyca9Vns3j8CMesPECOyEJ7z4vbiGTLyYFH0O0SWZPRRiLwsm4V1hOecpD7vJKu1JUA2VAiMLcd8+PXtOaXhktuyEnxbFV4cqV9RBTJcvYCtJwQaiJHrFU3cOVZ7QxADSoqWFDKh5uRjfVgy6OCvCWk7dy0nJmlEiZrkFNFw88wU9tqWaBCeJkyaC6ckDWJCNmJAyazXmpDKLbP/7iyIhidtX4/mZPuVxiwztOmB2SHzKKzHY3XzNPhVLeemQSgzp9l3XXfSjPyO0JFD+2dYw7WoSd4xt+Jrmab7Bio7VcmYkI31lEHMKFW12MiVEb99GISsVSWDrNFGPKU//E4KnDTkF6p0+Twd601BDWVzZBGFhm3SuWuSU0KsyWZc8ti8dL/gyFJVdr0qEJ5rXV2kyyVCy0EQ+PnJOs6Kx0JP7/0+WgXBfpEYkVZRhSHWm4LwXL+iAlrYCAJjXVVbKr9Em+Fqd/QYaqP6blnfjFJZf1hAex4I04wIdgQCwZFGNyseCwedFa8iFWgpjbS2XAE3601BeFSxWgGuXBTattN2EuxhVjwWwtFFjwDBMFJov2C9KejIXY3SS3/7HQKIFBWiMdZgI+5O105DB9AAOi7vhXOXq7vRZFRdRNjkrmsCkWVv82xqalrMlfj23hRpQ8+TPhjHiux74ThYXxnRWSBfRjrJxi0BEJvoqXmTmKTZtB2bDKVt1Nz3NIQfF4wpEnLH9FISXr9HFTXMdF8zAdGFUbM/J3vfJGsKzEzPCAZcDydo70MAnSUBVTVNulzWa13AzFa+Cbj17Bc83iC/enOu6vCH5huLnTUXvrsaSxfhVZSCpA+R2twJ3xKsR0ygHyGR7nDjxvzP2HXvhxTEWlQ9xTyqhYvMav4W4G5EWglVY2vBM9JWNIl7bgXJQOU8/MXtxVO45XQ7NaVfTEjLavwVxHSp4ojjX8YvDajZphKlPoMAAAAASUVORK5CYII='

let store: GravityStore
let windows: GravityWindows
let shelfService: ShelfService
let trashService: TrashService
let tray: Tray
let requestedCaptureDisplayId: string | undefined
let runtime: RuntimeState = {
  onBattery: false,
  fullScreenApp: false,
  desktopActive: qaDesktopActive,
  foregroundKind: qaDesktopActive ? 'desktop' : 'unknown',
  locked: false
}
let foregroundProbe: ChildProcess | undefined
let qaBackgroundWindow: BrowserWindow | undefined

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) app.quit()

function assertTrustedSender(event: Electron.IpcMainInvokeEvent): void {
  const senderWindow = BrowserWindow.fromWebContents(event.sender)
  if (!senderWindow || !windows.all().includes(senderWindow)) {
    throw new Error('拒绝未知窗口的请求')
  }
}

function sendRuntimeState(): void {
  windows.setRuntimeState(runtime)
  windows.broadcast('runtime:changed', runtime)
  broadcastLensCaptureContext()
}

function broadcastLensCaptureContext(): void {
  const context = windows.lensCaptureContext(runtime)
  if (!context.captureActive || requestedCaptureDisplayId !== context.displayId) {
    requestedCaptureDisplayId = undefined
  }
  windows.broadcast('capture:context', context)
}

function normalizeForegroundBounds(bounds: { x: number; y: number; width: number; height: number }) {
  if (process.platform !== 'win32') return bounds
  const topLeft = screen.screenToDipPoint({ x: bounds.x, y: bounds.y })
  const bottomRight = screen.screenToDipPoint({
    x: bounds.x + bounds.width,
    y: bounds.y + bounds.height
  })
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y
  }
}

function nearlyEqual(left: number, right: number, scale: number): boolean {
  return Math.abs(left - right) <= Math.max(3, scale * 0.015)
}

function foregroundIsFullScreen(
  processId: number,
  bounds: { x: number; y: number; width: number; height: number }
): boolean {
  if (processId === process.pid) return false
  const candidate = normalizeForegroundBounds(bounds)
  return screen.getAllDisplays().some((display) => {
    const target = display.bounds
    return (
      nearlyEqual(candidate.x, target.x, target.width) &&
      nearlyEqual(candidate.y, target.y, target.height) &&
      nearlyEqual(candidate.width, target.width, target.width) &&
      nearlyEqual(candidate.height, target.height, target.height)
    )
  })
}

function startForegroundProbe(): void {
  const probePath = app.isPackaged
    ? join(process.resourcesPath, 'native', 'GravityDesk.ForegroundProbe.exe')
    : join(app.getAppPath(), 'native', 'bin', 'GravityDesk.ForegroundProbe.exe')
  foregroundProbe = spawn(probePath, [], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let buffered = ''
  foregroundProbe.stdout?.setEncoding('utf8')
  foregroundProbe.stdout?.on('data', (chunk: string) => {
    buffered += chunk
    const lines = buffered.split(/\r?\n/)
    buffered = lines.pop() ?? ''
    for (const line of lines) {
      const [handle, pidValue, kindValue, , xValue, yValue, widthValue, heightValue] =
        line.split('|')
      const pid = Number(pidValue)
      const x = Number(xValue)
      const y = Number(yValue)
      const width = Number(widthValue)
      const height = Number(heightValue)
      if (![pid, x, y, width, height].every(Number.isFinite)) continue
      const foregroundKind =
        kindValue === 'desktop' || kindValue === 'app' || kindValue === 'system'
          ? kindValue
          : 'unknown'
      const blackHoleWindow = windows.get('black-hole')
      const ownBlackHole =
        blackHoleWindow && !blackHoleWindow.isDestroyed()
          ? nativeWindowHandle(blackHoleWindow) === handle
          : false
      const desktopActive = qaDesktopActive || ownBlackHole || foregroundKind === 'desktop'
      const fullScreenApp =
        !ownBlackHole &&
        foregroundKind === 'app' &&
        foregroundIsFullScreen(pid, { x, y, width, height })
      const effectiveKind = qaDesktopActive || ownBlackHole ? 'desktop' : foregroundKind
      if (
        runtime.desktopActive !== desktopActive ||
        runtime.fullScreenApp !== fullScreenApp ||
        runtime.foregroundKind !== effectiveKind
      ) {
        runtime = { ...runtime, desktopActive, fullScreenApp, foregroundKind: effectiveKind }
        sendRuntimeState()
      }
    }
  })
  foregroundProbe.stderr?.setEncoding('utf8')
  foregroundProbe.stderr?.on('data', (message: string) => {
    console.error(`GravityDesk foreground probe: ${message.trim()}`)
  })
  foregroundProbe.once('error', (error) => {
    console.error('GravityDesk foreground probe failed to start:', error)
  })
}

function nativeWindowHandle(window: BrowserWindow): string {
  const value = window.getNativeWindowHandle()
  return value.length >= 8
    ? value.readBigUInt64LE(0).toString()
    : value.readUInt32LE(0).toString()
}

function isBlackHoleSender(event: Electron.IpcMainEvent): boolean {
  const senderWindow = BrowserWindow.fromWebContents(event.sender)
  return Boolean(senderWindow && senderWindow === windows.get('black-hole'))
}

function validDragPoint(screenX: number, screenY: number): boolean {
  return (
    Number.isFinite(screenX) &&
    Number.isFinite(screenY) &&
    Math.abs(screenX) < 100_000 &&
    Math.abs(screenY) < 100_000
  )
}

function startRuntimeMonitoring(): void {
  runtime.onBattery = powerMonitor.isOnBatteryPower()
  powerMonitor.on('on-battery', () => {
    runtime = { ...runtime, onBattery: true }
    sendRuntimeState()
  })
  powerMonitor.on('on-ac', () => {
    runtime = { ...runtime, onBattery: false }
    sendRuntimeState()
  })
  powerMonitor.on('lock-screen', () => {
    runtime = { ...runtime, locked: true }
    sendRuntimeState()
  })
  powerMonitor.on('unlock-screen', () => {
    runtime = { ...runtime, locked: false }
    sendRuntimeState()
  })
  powerMonitor.on('suspend', () => {
    runtime = { ...runtime, locked: true }
    sendRuntimeState()
  })
  powerMonitor.on('resume', () => {
    runtime = { ...runtime, locked: false }
    sendRuntimeState()
  })

  startForegroundProbe()
}

function rebuildTray(): void {
  const settings = store.getSettings()
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: '黑洞回收站',
        type: 'checkbox',
        checked: settings.blackHole.visible,
        click: () => void updateSettings({ blackHole: { visible: !settings.blackHole.visible } })
      },
      {
        label: '悬浮书架',
        type: 'checkbox',
        checked: settings.shelf.visible,
        click: () => void updateSettings({ shelf: { visible: !settings.shelf.visible } })
      },
      { type: 'separator' },
      {
        label: '真实桌面透镜',
        type: 'checkbox',
        checked: settings.lensEnabled,
        click: () => void updateSettings({ lensEnabled: !settings.lensEnabled })
      },
      {
        label: '声音',
        type: 'checkbox',
        checked: settings.soundEnabled,
        click: () => void updateSettings({ soundEnabled: !settings.soundEnabled })
      },
      {
        label: '随 Windows 启动',
        type: 'checkbox',
        checked: settings.launchAtLogin,
        click: () => void updateSettings({ launchAtLogin: !settings.launchAtLogin })
      },
      { type: 'separator' },
      {
        label: '设置…',
        click: () => windows.showSettings()
      },
      {
        label: '退出 GravityDesk',
        click: () => app.quit()
      }
    ])
  )
}

async function updateSettings(patch: SettingsPatch): Promise<AppSettings> {
  const settings = await store.updateSettings(patch)
  app.setLoginItemSettings({
    openAtLogin: settings.launchAtLogin,
    openAsHidden: false
  })
  await windows.applySettings(settings)
  windows.broadcast('settings:changed', settings)
  broadcastLensCaptureContext()
  rebuildTray()
  return settings
}

function configureDisplayMediaCapture(): void {
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const blackHoleWindow = windows.get('black-hole')
    const context = windows.lensCaptureContext(runtime)
    const trustedFrame =
      request.frame !== null &&
      blackHoleWindow !== undefined &&
      !blackHoleWindow.isDestroyed() &&
      request.frame === blackHoleWindow.webContents.mainFrame
    if (
      !trustedFrame ||
      !request.videoRequested ||
      request.audioRequested ||
      !context.captureActive ||
      requestedCaptureDisplayId !== context.displayId
    ) {
      callback({})
      return
    }

    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 0, height: 0 },
        fetchWindowIcons: false
      })
      const latestContext = windows.lensCaptureContext(runtime)
      if (
        !latestContext.captureActive ||
        requestedCaptureDisplayId !== latestContext.displayId
      ) {
        callback({})
        return
      }
      const exactSource = sources.find(
        (source) => source.display_id === requestedCaptureDisplayId
      )
      const source =
        exactSource ??
        (sources.length === 1 && screen.getAllDisplays().length === 1
          ? sources[0]
          : undefined)
      callback(source ? { video: source } : {})
    } catch (error) {
      console.error('GravityDesk desktop capture failed:', error)
      callback({})
    }
  })
}

function registerIpc(): void {
  ipcMain.handle('files:preview', async (event, paths: string[]) => {
    assertTrustedSender(event)
    return previewPaths(paths)
  })
  ipcMain.handle('files:open', async (event, path: string) => {
    assertTrustedSender(event)
    const error = await shell.openPath(path)
    return error ? { ok: false, error } : { ok: true }
  })
  ipcMain.handle('trash:commit', async (event, paths: string[]) => {
    assertTrustedSender(event)
    const senderWindow = BrowserWindow.fromWebContents(event.sender)
    const confirmationOptions: Electron.MessageBoxOptions = {
      type: 'warning',
      title: '移入回收站',
      message: `要把 ${paths.length} 个项目移入 Windows 回收站吗？`,
      detail: '你之后仍可从 Windows 回收站恢复这些项目。',
      buttons: ['移入回收站', '取消'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    }
    const confirmation = senderWindow
      ? await dialog.showMessageBox(senderWindow, confirmationOptions)
      : await dialog.showMessageBox(confirmationOptions)
    if (confirmation.response !== 0) {
      return paths.map((path) => ({
        path,
        ok: false,
        error: '已取消回收'
      }))
    }
    return trashService.commit(paths)
  })
  ipcMain.handle('shelf:list', (event) => {
    assertTrustedSender(event)
    return shelfService.list()
  })
  ipcMain.handle('shelf:add-paths', async (event, paths: string[]) => {
    assertTrustedSender(event)
    const entries = await shelfService.addPaths(paths)
    windows.broadcast('shelf:changed', entries)
    return entries
  })
  ipcMain.handle('shelf:add', async (event, input: ShelfEntryInput) => {
    assertTrustedSender(event)
    const entry = await shelfService.add(input)
    windows.broadcast('shelf:changed', shelfService.list())
    return entry
  })
  ipcMain.handle('shelf:update', async (event, id: string, patch) => {
    assertTrustedSender(event)
    const entry = await shelfService.update(id, patch)
    windows.broadcast('shelf:changed', shelfService.list())
    return entry
  })
  ipcMain.handle('shelf:remove', async (event, id: string) => {
    assertTrustedSender(event)
    await shelfService.remove(id)
    windows.broadcast('shelf:changed', shelfService.list())
  })
  ipcMain.handle('shelf:reorder', async (event, ids: string[]) => {
    assertTrustedSender(event)
    const entries = await shelfService.reorder(ids)
    windows.broadcast('shelf:changed', entries)
    return entries
  })
  ipcMain.handle('shelf:open', async (event, id: string) => {
    assertTrustedSender(event)
    return shelfService.open(id)
  })
  ipcMain.handle('settings:get', (event) => {
    assertTrustedSender(event)
    return store.getSettings()
  })
  ipcMain.handle('settings:update', async (event, patch: SettingsPatch) => {
    assertTrustedSender(event)
    return updateSettings(patch)
  })
  ipcMain.handle('capture:get-context', (event) => {
    assertTrustedSender(event)
    return windows.lensCaptureContext(runtime)
  })
  ipcMain.handle('capture:set-lens-display', (event, displayId: string) => {
    assertTrustedSender(event)
    const senderWindow = BrowserWindow.fromWebContents(event.sender)
    const context = windows.lensCaptureContext(runtime)
    if (
      senderWindow !== windows.get('black-hole') ||
      typeof displayId !== 'string' ||
      displayId !== context.displayId ||
      !context.captureActive
    ) {
      return false
    }
    requestedCaptureDisplayId = displayId
    return true
  })
  ipcMain.handle('widget:show-settings', (event) => {
    assertTrustedSender(event)
    windows.showSettings()
  })
  ipcMain.handle('widget:hide', async (event, id: WidgetId) => {
    assertTrustedSender(event)
    await windows.hide(id)
    const settings = store.getSettings()
    windows.broadcast('settings:changed', settings)
    rebuildTray()
  })
  ipcMain.on('widget:drag-begin', (event, screenX: number, screenY: number) => {
    if (
      isBlackHoleSender(event) &&
      !runtime.locked &&
      validDragPoint(screenX, screenY)
    ) {
      windows.beginBlackHoleDrag(screenX, screenY)
    }
  })
  ipcMain.on('widget:drag-update', (event, screenX: number, screenY: number) => {
    if (isBlackHoleSender(event) && validDragPoint(screenX, screenY)) {
      windows.updateBlackHoleDrag(screenX, screenY)
    }
  })
  ipcMain.on('widget:drag-end', (event, screenX: number, screenY: number) => {
    if (isBlackHoleSender(event) && validDragPoint(screenX, screenY)) {
      windows.endBlackHoleDrag(screenX, screenY)
    }
  })
}

function loadQaView(window: BrowserWindow, view: string): void {
  const developmentUrl = process.env.ELECTRON_RENDERER_URL
  if (developmentUrl) {
    void window.loadURL(`${developmentUrl}?view=${encodeURIComponent(view)}`)
  } else {
    void window.loadFile(join(currentDirectory, '../renderer/index.html'), {
      query: { view }
    })
  }
}

function createLensProofBackground(): void {
  if (
    qaGate !== 'lens-proof' &&
    qaGate !== 'upstream-live' &&
    qaGate !== 'interaction'
  ) {
    return
  }
  const display = screen.getPrimaryDisplay()
  const { x, y, width, height } = display.workArea
  const backgroundWidth = Math.min(720, width)
  const backgroundHeight = Math.min(520, height)
  const backgroundX = Math.round(x + (width - backgroundWidth) / 2)
  const backgroundY = Math.round(y + (height - backgroundHeight) / 2)
  qaBackgroundWindow = new BrowserWindow({
    x: backgroundX,
    y: backgroundY,
    width: backgroundWidth,
    height: backgroundHeight,
    title: 'GravityDesk Lens Proof Background',
    frame: false,
    show: false,
    autoHideMenuBar: true,
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  loadQaView(qaBackgroundWindow, 'lens-proof-background')
  qaBackgroundWindow.once('ready-to-show', () => {
    qaBackgroundWindow?.setAlwaysOnTop(true, 'normal')
    qaBackgroundWindow?.show()
    const blackHoleWindow = windows.get('black-hole')
    const proofSize =
      qaGate === 'lens-proof'
        ? { width: 360, height: 240 }
        : { width: 252, height: 168 }
    blackHoleWindow?.setBounds({
      x: Math.round(x + (width - proofSize.width) / 2),
      y: Math.round(y + (height - proofSize.height) / 2),
      ...proofSize
    })
    blackHoleWindow?.setAlwaysOnTop(true, 'floating')
    blackHoleWindow?.showInactive()
  })
}

async function boot(): Promise<void> {
  store = await GravityStore.create(app.getPath('userData'))
  shelfService = new ShelfService(store)
  trashService = new TrashService(getProtectedRoots(app.getAppPath(), app.getPath('userData')))
  windows = new GravityWindows(store, join(currentDirectory, '../preload/index.cjs'))
  configureDisplayMediaCapture()
  registerIpc()
  windows.createWidgets()
  createLensProofBackground()
  const blackHoleWindow = windows.get('black-hole')
  const syncBlackHole = () => {
    broadcastLensCaptureContext()
  }
  blackHoleWindow?.on('move', syncBlackHole)
  blackHoleWindow?.on('resize', syncBlackHole)
  blackHoleWindow?.on('show', syncBlackHole)
  blackHoleWindow?.on('hide', syncBlackHole)
  screen.on('display-added', syncBlackHole)
  screen.on('display-removed', syncBlackHole)
  screen.on('display-metrics-changed', syncBlackHole)

  const trayIcon = nativeImage.createFromDataURL(`data:image/png;base64,${trayIconData}`)
  tray = new Tray(trayIcon.resize({ width: 20, height: 20 }))
  tray.setToolTip(`GravityDesk ${GRAVITY_DESK_BUILD_ID}`)
  tray.on('double-click', () => windows.showSettings())
  rebuildTray()

  startRuntimeMonitoring()
  sendRuntimeState()
  const qaPrivacyAccepted =
    Boolean(process.env.ELECTRON_RENDERER_URL) && process.env.GRAVITY_DESK_QA_PRIVACY === '1'
  if (!store.getSettings().privacyAcknowledged && !qaPrivacyAccepted) windows.showSettings()
}

app.on('second-instance', () => windows?.showSettings())
app.on('before-quit', () => {
  foregroundProbe?.kill()
  session.defaultSession.setDisplayMediaRequestHandler(null)
  windows?.setQuitting()
})
app.on('window-all-closed', () => {
  // The tray owns the application lifetime.
})

void app.whenReady().then(boot)
