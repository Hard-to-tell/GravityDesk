const { app, shell } = require('electron')
const { access, mkdtemp, rm, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')

async function run() {
  const directory = await mkdtemp(join(tmpdir(), 'gravity-desk-trash-test-'))
  const file = join(directory, 'GravityDesk recycle-bin smoke test.txt')
  await writeFile(file, 'This disposable file verifies Windows Recycle Bin integration.', 'utf8')
  await shell.trashItem(file)

  let stillExists = true
  try {
    await access(file)
  } catch {
    stillExists = false
  }
  await rm(directory, { recursive: true, force: true })
  if (stillExists) throw new Error('The smoke-test file still exists after shell.trashItem().')
}

app.whenReady().then(run).then(
  () => app.exit(0),
  (error) => {
    console.error(error)
    app.exit(1)
  }
)
