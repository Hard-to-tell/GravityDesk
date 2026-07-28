import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  AppSettings,
  Bounds,
  SettingsPatch,
  ShelfEntry,
  WidgetId,
  WidgetPreferences
} from '../shared/contracts'

interface PersistedState {
  settings: AppSettings
  shelf: ShelfEntry[]
}

const defaultWidget = (visible: boolean): WidgetPreferences => ({
  visible,
  opacity: 1,
  scale: 1
})

export const DEFAULT_SETTINGS: AppSettings = {
  schemaVersion: 2,
  privacyAcknowledged: false,
  lensEnabled: true,
  soundEnabled: false,
  launchAtLogin: false,
  powerMode: 'adaptive',
  blackHole: defaultWidget(true),
  shelf: defaultWidget(true),
  positions: {}
}

const DEFAULT_STATE: PersistedState = {
  settings: DEFAULT_SETTINGS,
  shelf: []
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value))
}

function normalizeWidget(value: unknown, fallback: WidgetPreferences): WidgetPreferences {
  const input = value && typeof value === 'object' ? (value as Partial<WidgetPreferences>) : {}
  return {
    visible: typeof input.visible === 'boolean' ? input.visible : fallback.visible,
    opacity: clamp(finite(input.opacity, fallback.opacity), 0.35, 1),
    scale: clamp(finite(input.scale, fallback.scale), 0.7, 1.5)
  }
}

function normalizeBounds(value: unknown): Bounds | undefined {
  if (!value || typeof value !== 'object') return undefined
  const input = value as Partial<Bounds>
  const x = finite(input.x, Number.NaN)
  const y = finite(input.y, Number.NaN)
  const width = finite(input.width, Number.NaN)
  const height = finite(input.height, Number.NaN)
  if (![x, y, width, height].every(Number.isFinite) || width < 40 || height < 40) return undefined
  return { x, y, width, height }
}

function normalizeSettings(value: unknown): AppSettings {
  const input = value && typeof value === 'object' ? (value as Partial<AppSettings>) : {}
  const hasCurrentPrivacyConsent = input.schemaVersion === 2
  const positions: AppSettings['positions'] = {}
  for (const id of ['black-hole', 'shelf'] as const) {
    const bounds = normalizeBounds(input.positions?.[id])
    if (bounds) positions[id] = bounds
  }
  return {
    schemaVersion: 2,
    privacyAcknowledged:
      hasCurrentPrivacyConsent && typeof input.privacyAcknowledged === 'boolean'
        ? input.privacyAcknowledged
        : false,
    lensEnabled:
      hasCurrentPrivacyConsent && typeof input.lensEnabled === 'boolean'
        ? input.lensEnabled
        : false,
    soundEnabled: typeof input.soundEnabled === 'boolean' ? input.soundEnabled : false,
    launchAtLogin: typeof input.launchAtLogin === 'boolean' ? input.launchAtLogin : false,
    powerMode: 'adaptive',
    blackHole: normalizeWidget(input.blackHole, DEFAULT_SETTINGS.blackHole),
    shelf: normalizeWidget(input.shelf, DEFAULT_SETTINGS.shelf),
    positions
  }
}

function normalizeShelf(value: unknown): ShelfEntry[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is ShelfEntry => {
      if (!entry || typeof entry !== 'object') return false
      const item = entry as Partial<ShelfEntry>
      return (
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        ['file', 'folder', 'url', 'note'].includes(item.kind ?? '')
      )
    })
    .map((entry, index) => ({
      ...entry,
      title: entry.title.slice(0, 160),
      accent: /^#[0-9a-f]{6}$/i.test(entry.accent) ? entry.accent : '#d99b62',
      order: index
    }))
}

async function readState(path: string): Promise<PersistedState | undefined> {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Partial<PersistedState>
    return {
      settings: normalizeSettings(parsed.settings),
      shelf: normalizeShelf(parsed.shelf)
    }
  } catch {
    return undefined
  }
}

export class GravityStore {
  private state: PersistedState
  private writeQueue: Promise<void> = Promise.resolve()

  private constructor(
    private readonly filePath: string,
    initialState: PersistedState
  ) {
    this.state = initialState
  }

  static async create(userDataPath: string): Promise<GravityStore> {
    const filePath = join(userDataPath, 'gravity-desk.json')
    const state =
      (await readState(filePath)) ??
      (await readState(`${filePath}.bak`)) ?? {
        settings: structuredClone(DEFAULT_STATE.settings),
        shelf: []
      }
    return new GravityStore(filePath, state)
  }

  getSettings(): AppSettings {
    return structuredClone(this.state.settings)
  }

  getShelf(): ShelfEntry[] {
    return structuredClone(this.state.shelf).sort((a, b) => a.order - b.order)
  }

  async updateSettings(patch: SettingsPatch): Promise<AppSettings> {
    const current = this.state.settings
    this.state.settings = normalizeSettings({
      ...current,
      ...patch,
      blackHole: patch.blackHole ? { ...current.blackHole, ...patch.blackHole } : current.blackHole,
      shelf: patch.shelf ? { ...current.shelf, ...patch.shelf } : current.shelf,
      positions: current.positions
    })
    await this.persist()
    return this.getSettings()
  }

  async setWidgetPosition(id: WidgetId, bounds: Bounds): Promise<void> {
    this.state.settings.positions[id] = normalizeBounds(bounds)
    await this.persist()
  }

  async setShelf(entries: ShelfEntry[]): Promise<ShelfEntry[]> {
    this.state.shelf = normalizeShelf(entries)
    await this.persist()
    return this.getShelf()
  }

  private async persist(): Promise<void> {
    const snapshot = JSON.stringify(this.state, null, 2)
    const target = this.filePath
    const temporary = `${target}.tmp`
    const backup = `${target}.bak`
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(target), { recursive: true })
      try {
        await copyFile(target, backup)
      } catch {
        // There is no previous state on first launch.
      }
      await writeFile(temporary, snapshot, 'utf8')
      await rename(temporary, target)
    })
    await this.writeQueue
  }
}
