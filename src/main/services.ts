import { randomUUID } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { basename, normalize, resolve } from 'node:path'
import { app, shell } from 'electron'
import type {
  FilePreview,
  OpenResult,
  ShelfEntry,
  ShelfEntryInput,
  TrashResult
} from '../shared/contracts'
import { inspectUserPath } from './path-safety'
import type { GravityStore } from './store'

const ACCENTS = ['#d99b62', '#8aa6b8', '#a68ac4', '#7eae98', '#c77c75', '#d1b66d']

function cleanTitle(value: string, fallback: string): string {
  const title = value.trim().slice(0, 160)
  return title || fallback
}

function cleanIcon(value: string | undefined): string | undefined {
  if (!value) return undefined
  const icon = value.trim().slice(0, 12)
  return icon || undefined
}

export async function previewPaths(paths: string[]): Promise<FilePreview[]> {
  const previews: FilePreview[] = []
  for (const rawPath of [...new Set(paths)].slice(0, 64)) {
    try {
      const path = normalize(resolve(rawPath))
      const stats = await lstat(path)
      const image = await app.getFileIcon(path, { size: 'large' })
      previews.push({
        path,
        name: basename(path),
        kind: stats.isDirectory() ? 'folder' : 'file',
        icon: image.toDataURL()
      })
    } catch {
      // Invalid paths are left out of the preview and rejected by the action itself.
    }
  }
  return previews
}

export class TrashService {
  constructor(private readonly protectedRoots: string[]) {}

  async commit(paths: string[]): Promise<TrashResult[]> {
    const results: TrashResult[] = []
    for (const rawPath of [...new Set(paths)].slice(0, 64)) {
      const inspected = await inspectUserPath(rawPath, this.protectedRoots)
      if (!inspected.ok || !inspected.path) {
        results.push({
          path: rawPath,
          ok: false,
          error: inspected.error ?? '无法处理此项目'
        })
        continue
      }
      try {
        await shell.trashItem(inspected.path)
        results.push({ path: inspected.path, ok: true })
      } catch (error) {
        results.push({
          path: inspected.path,
          ok: false,
          error: error instanceof Error ? error.message : 'Windows 拒绝了回收操作'
        })
      }
    }
    return results
  }
}

export class ShelfService {
  constructor(private readonly store: GravityStore) {}

  list(): ShelfEntry[] {
    return this.store.getShelf()
  }

  async addPaths(paths: string[]): Promise<ShelfEntry[]> {
    const previews = await previewPaths(paths)
    const existing = this.store.getShelf()
    const knownTargets = new Set(
      existing
        .filter((entry) => (entry.kind === 'file' || entry.kind === 'folder') && entry.target)
        .map((entry) => normalize(resolve(entry.target!)).toLocaleLowerCase())
    )
    const now = new Date().toISOString()
    for (const preview of previews) {
      const comparable = preview.path.toLocaleLowerCase()
      if (knownTargets.has(comparable)) continue
      existing.push({
        id: randomUUID(),
        kind: preview.kind,
        title: cleanTitle(preview.name, '未命名资料'),
        target: preview.path,
        icon: preview.icon,
        accent: ACCENTS[existing.length % ACCENTS.length],
        order: existing.length,
        createdAt: now,
        updatedAt: now
      })
      knownTargets.add(comparable)
    }
    return this.store.setShelf(existing)
  }

  async add(input: ShelfEntryInput): Promise<ShelfEntry> {
    const now = new Date().toISOString()
    const entries = this.store.getShelf()
    let target: string | undefined
    let content: string | undefined

    if (input.kind === 'url') {
      target = this.validateUrl(input.target ?? '')
    } else {
      content = (input.content ?? '').slice(0, 20_000)
    }

    const entry: ShelfEntry = {
      id: randomUUID(),
      kind: input.kind,
      title: cleanTitle(input.title, input.kind === 'url' ? '新网址' : '新笔记'),
      target,
      content,
      icon: cleanIcon(input.icon),
      accent: /^#[0-9a-f]{6}$/i.test(input.accent ?? '') ? input.accent! : ACCENTS[entries.length % ACCENTS.length],
      order: entries.length,
      createdAt: now,
      updatedAt: now
    }
    await this.store.setShelf([...entries, entry])
    return structuredClone(entry)
  }

  async update(
    id: string,
    patch: Partial<Pick<ShelfEntry, 'title' | 'content' | 'target' | 'icon' | 'accent'>>
  ): Promise<ShelfEntry> {
    const entries = this.store.getShelf()
    const entry = entries.find((candidate) => candidate.id === id)
    if (!entry) throw new Error('书架条目不存在')

    if (typeof patch.title === 'string') entry.title = cleanTitle(patch.title, entry.title)
    if (typeof patch.content === 'string' && entry.kind === 'note') {
      entry.content = patch.content.slice(0, 20_000)
    }
    if (typeof patch.target === 'string' && entry.kind === 'url') {
      entry.target = this.validateUrl(patch.target)
    }
    if (typeof patch.icon === 'string') entry.icon = cleanIcon(patch.icon)
    if (typeof patch.accent === 'string' && /^#[0-9a-f]{6}$/i.test(patch.accent)) {
      entry.accent = patch.accent
    }
    entry.updatedAt = new Date().toISOString()
    await this.store.setShelf(entries)
    return structuredClone(entry)
  }

  async remove(id: string): Promise<void> {
    await this.store.setShelf(this.store.getShelf().filter((entry) => entry.id !== id))
  }

  async reorder(ids: string[]): Promise<ShelfEntry[]> {
    const entries = this.store.getShelf()
    const byId = new Map(entries.map((entry) => [entry.id, entry]))
    const ordered = ids.map((id) => byId.get(id)).filter((entry): entry is ShelfEntry => Boolean(entry))
    for (const entry of entries) {
      if (!ids.includes(entry.id)) ordered.push(entry)
    }
    ordered.forEach((entry, order) => {
      entry.order = order
    })
    return this.store.setShelf(ordered)
  }

  async open(id: string): Promise<OpenResult> {
    const entry = this.store.getShelf().find((candidate) => candidate.id === id)
    if (!entry) return { ok: false, error: '书架条目不存在' }
    if (entry.kind === 'note') return { ok: true }
    if (!entry.target) return { ok: false, error: '条目缺少目标' }

    try {
      if (entry.kind === 'url') {
        await shell.openExternal(this.validateUrl(entry.target), { activate: true })
        return { ok: true }
      }
      const error = await shell.openPath(entry.target)
      return error ? { ok: false, error } : { ok: true }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : '无法打开这个条目'
      }
    }
  }

  private validateUrl(value: string): string {
    const url = new URL(value.trim())
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error('网址只支持 http 或 https')
    }
    return url.toString()
  }
}
