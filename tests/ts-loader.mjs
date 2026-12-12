// 测试专用 ESM 钩子：用 TypeScript 编译器即时转译 .ts，并解析无扩展名相对导入。
// 生产构建仍由 Vite 完成，此文件只服务 node --test。
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const tsLib = require('typescript')

const candidates = href => [
  href + '.ts',
  href + '.js',
  href + '/index.ts',
  href + '/index.js',
]

export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('.json')) return nextResolve(specifier, context)
  if (specifier.startsWith('.') || specifier.startsWith('file:')) {
    const base = new URL(specifier, context.parentURL)
    const basePath = fileURLToPath(base.href.split('?')[0].split('#')[0])
    if (existsSync(basePath)) return nextResolve(specifier, context)
    for (const candidate of candidates(base.href.split('?')[0].split('#')[0])) {
      if (existsSync(fileURLToPath(candidate))) {
        const suffix = base.href.includes('?') ? '?' + base.href.split('?')[1] : ''
        return { url: candidate + suffix, shortCircuit: true }
      }
    }
  }
  return nextResolve(specifier, context)
}

export async function load(url, context, nextLoad) {
  const pathname = url.startsWith('/') ? url : new URL(url).pathname
  if (pathname.endsWith('.json')) {
    const filename = fileURLToPath('file://' + pathname)
    const source = await readFile(filename, 'utf8')
    return { format: 'module', source: 'export default ' + source, shortCircuit: true }
  }
  if (pathname.endsWith('.ts')) {
    const filename = fileURLToPath('file://' + pathname)
    const source = await readFile(filename, 'utf8')
    const { outputText } = tsLib.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        isolatedModules: true,
        resolveJsonModule: true,
      },
      fileName: filename,
    })
    return { format: 'module', source: outputText, shortCircuit: true }
  }
  return nextLoad(url, context)
}
