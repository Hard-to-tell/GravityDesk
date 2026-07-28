import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ShelfEntry } from '../shared/contracts'
import { GravityStore } from './store'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true })
    )
  )
})

describe('GravityStore', () => {
  it('persists settings and shelf entries across reloads', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'gravity-desk-store-'))
    temporaryDirectories.push(directory)
    const store = await GravityStore.create(directory)
    await store.updateSettings({
      privacyAcknowledged: true,
      soundEnabled: true,
      blackHole: { scale: 1.25 }
    })
    const entry: ShelfEntry = {
      id: 'entry-1',
      kind: 'note',
      title: '测试笔记',
      content: '只保存在本机',
      accent: '#d99b62',
      order: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    }
    await store.setShelf([entry])

    const reloaded = await GravityStore.create(directory)
    expect(reloaded.getSettings()).toMatchObject({
      privacyAcknowledged: true,
      soundEnabled: true,
      blackHole: { scale: 1.25 }
    })
    expect(reloaded.getShelf()).toEqual([entry])
    expect(JSON.parse(await readFile(join(directory, 'gravity-desk.json'), 'utf8'))).toBeTruthy()
  })

  it('clamps unsafe visual settings', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'gravity-desk-clamp-'))
    temporaryDirectories.push(directory)
    const store = await GravityStore.create(directory)
    const settings = await store.updateSettings({
      shelf: { opacity: 0, scale: 9 }
    })

    expect(settings.shelf.opacity).toBe(0.35)
    expect(settings.shelf.scale).toBe(1.5)
  })

  it('requires renewed consent when migrating pre-capture settings', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'gravity-desk-migrate-'))
    temporaryDirectories.push(directory)
    const statePath = join(directory, 'gravity-desk.json')
    await writeFile(
      statePath,
      JSON.stringify({
        settings: {
          schemaVersion: 1,
          privacyAcknowledged: true,
          lensEnabled: true,
          blackHole: { visible: true, opacity: 1, scale: 1 },
          shelf: { visible: true, opacity: 1, scale: 1 },
          positions: {}
        },
        shelf: []
      }),
      'utf8'
    )

    const store = await GravityStore.create(directory)
    expect(store.getSettings()).toMatchObject({
      schemaVersion: 2,
      privacyAcknowledged: false,
      lensEnabled: false
    })
  })
})
