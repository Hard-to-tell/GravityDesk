import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { inspectUserPath } from './path-safety'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true })
    )
  )
})

describe('inspectUserPath', () => {
  it('accepts an existing ordinary file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'gravity-desk-path-'))
    temporaryDirectories.push(directory)
    const file = join(directory, 'sample.txt')
    await writeFile(file, 'test', 'utf8')

    await expect(inspectUserPath(file, [])).resolves.toMatchObject({
      ok: true,
      path: file,
      kind: 'file'
    })
  })

  it('rejects a protected directory and its descendants', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'gravity-desk-protected-'))
    temporaryDirectories.push(directory)
    const file = join(directory, 'private.txt')
    await writeFile(file, 'test', 'utf8')

    await expect(inspectUserPath(file, [directory])).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('受保护')
    })
  })

  it('rejects drive roots and UNC paths', async () => {
    const root = parse(process.cwd()).root
    await expect(inspectUserPath(root, [])).resolves.toMatchObject({ ok: false })
    await expect(inspectUserPath('\\\\server\\share\\file.txt', [])).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('网络位置')
    })
  })
})
