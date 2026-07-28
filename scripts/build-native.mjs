import { existsSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const compilerCandidates = [
  'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
  'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe'
]
const compiler = compilerCandidates.find(existsSync)
if (!compiler) {
  throw new Error('GravityDesk requires the Windows .NET Framework C# compiler.')
}

const outputDirectory = resolve('native/bin')
mkdirSync(outputDirectory, { recursive: true })

function compile(name, source, references = []) {
  const outputPath = resolve(outputDirectory, name)
  const argumentsList = [
    '/nologo',
    '/optimize+',
    '/target:exe',
    `/out:${outputPath}`,
    ...references.map((reference) => `/reference:${reference}`),
    resolve('native', source)
  ]
  const result = spawnSync(compiler, argumentsList, {
    encoding: 'utf8',
    windowsHide: true
  })
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `Failed to build ${name}.`)
  }
}

compile('GravityDesk.ForegroundProbe.exe', 'ForegroundProbe.cs')
