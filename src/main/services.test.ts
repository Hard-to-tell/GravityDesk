import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ShelfService } from './services'
import { GravityStore } from './store'

vi.mock('electron', () => ({
  app: {
    getFileIcon: vi.fn(async () => ({ toDataURL: () => 'data:image/png;base64,AA==' }))
  },
  shell: {
    openExternal: vi.fn(async () => undefined),
    openPath: vi.fn(async () => ''),
    trashItem: vi.fn(async () => undefined)
  }
}))

let directory: string
let shelf: ShelfService

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'gravity-desk-shelf-'))
  shelf = new ShelfService(await GravityStore.create(directory))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe('ShelfService', () => {
  it('stores file references without changing or copying the source', async () => {
    const source = join(directory, 'research.txt')
    await writeFile(source, 'original source', 'utf8')

    const entries = await shelf.addPaths([source, source])

    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ kind: 'file', target: source })
    expect(await readFile(source, 'utf8')).toBe('original source')
  })

  it('validates URLs and supports note update, reorder, and removal', async () => {
    const web = await shelf.add({ kind: 'url', title: 'Docs', target: 'https://example.com' })
    const note = await shelf.add({ kind: 'note', title: 'Idea', content: 'first' })
    await expect(
      shelf.add({ kind: 'url', title: 'Unsafe', target: 'file:///C:/Windows' })
    ).rejects.toThrow()

    await shelf.update(note.id, { content: 'updated' })
    expect((await shelf.reorder([note.id, web.id])).map((entry) => entry.id)).toEqual([
      note.id,
      web.id
    ])
    expect(shelf.list()[0].content).toBe('updated')

    await shelf.remove(web.id)
    expect(shelf.list().map((entry) => entry.id)).toEqual([note.id])
  })
})
