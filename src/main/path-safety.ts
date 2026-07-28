import { lstat } from 'node:fs/promises'
import { isAbsolute, normalize, parse, resolve } from 'node:path'

export interface PathSafetyResult {
  ok: boolean
  path?: string
  error?: string
  kind?: 'file' | 'folder'
}

function canonicalForComparison(value: string): string {
  return normalize(resolve(value)).replace(/[\\/]+$/, '').toLocaleLowerCase()
}

function isWithin(candidate: string, root: string): boolean {
  return candidate === root || candidate.startsWith(`${root}\\`) || candidate.startsWith(`${root}/`)
}

export async function inspectUserPath(
  value: string,
  protectedRoots: string[]
): Promise<PathSafetyResult> {
  if (!value || typeof value !== 'string' || !isAbsolute(value)) {
    return { ok: false, error: '路径无效' }
  }
  if (value.startsWith('\\\\')) {
    return { ok: false, error: '网络位置无法保证进入 Windows 回收站' }
  }

  const absolute = normalize(resolve(value))
  const comparable = canonicalForComparison(absolute)
  const root = canonicalForComparison(parse(absolute).root)
  if (comparable === root) {
    return { ok: false, error: '不能处理整个磁盘根目录' }
  }

  const protectedMatch = protectedRoots
    .filter(Boolean)
    .map(canonicalForComparison)
    .find((protectedRoot) => isWithin(comparable, protectedRoot))
  if (protectedMatch) {
    return { ok: false, error: '这是受保护的系统或 GravityDesk 目录' }
  }

  try {
    const stats = await lstat(absolute)
    if (!stats.isFile() && !stats.isDirectory() && !stats.isSymbolicLink()) {
      return { ok: false, error: '暂不支持这种项目类型' }
    }
    return {
      ok: true,
      path: absolute,
      kind: stats.isDirectory() ? 'folder' : 'file'
    }
  } catch {
    return { ok: false, error: '文件不存在或无法访问' }
  }
}

export function getProtectedRoots(appPath: string, userDataPath: string): string[] {
  return [
    process.env.WINDIR ?? '',
    process.env.ProgramFiles ?? '',
    process.env['ProgramFiles(x86)'] ?? '',
    appPath,
    userDataPath
  ].filter(Boolean)
}
