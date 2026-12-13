/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { build } from 'vite'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { copyFile, cp, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import pkg from '../package.json' with { type: 'json' }
import { studioTitle } from '../src/shared/studio.ts'

// 先在临时目录构建，成功后再更新仓库中可直接安装的 lib 目录。
const plugin = resolve('dist/plugin')
await rm(plugin, { recursive: true, force: true })
await mkdir(plugin, { recursive: true })
// 只在内存中编译工作台的样式与字体，不生成独立站点或调试服务。
const styles = await build({
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rolldownOptions: { input: 'src/web/styles.ts' },
  },
})
const assets = (Array.isArray(styles) ? styles : [styles])
  .flatMap((b) => ('output' in b ? b.output : []))
  .filter((c) => c.type === 'asset')
const sheets = assets.filter((c) => c.fileName.endsWith('.css'))
if (sheets.length !== 1) throw new Error('工作台必须生成一份样式表')
const css = Buffer.from(sheets[0].source).toString('utf8')
const sources = new Map(assets.map((asset) => ['/' + asset.fileName, asset.source]))

// DSH 按包名和内容摘要寻址，让浏览器根据 unicode-range 只取用到的字体分片。
const fonts = join(plugin, 'assets')
await mkdir(fonts, { recursive: true })
const stylesheet: string[] = []
let offset = 0
for (const match of css.matchAll(/\/assets\/([\w-]+)\.woff2/g)) {
  const bytes = sources.get(match[0])
  if (!bytes) throw new Error('找不到字体资源 ' + match[0])
  const revision = createHash('sha1').update(bytes).digest('hex').slice(0, 12)
  const file = match[1] + '-' + revision + '.woff2'
  await writeFile(join(fonts, file), bytes)
  const ref = 'plugins/' + pkg.name + '/assets/' + file
  stylesheet.push(JSON.stringify(css.slice(offset, match.index)), 'context.asset(' + JSON.stringify(ref) + ')')
  offset = match.index + match[0].length
}
if (!offset) throw new Error('工作台样式表中缺少本地字体')
stylesheet.push(JSON.stringify(css.slice(offset)))

await build({
  configFile: false,
  build: {
    target: 'node24',
    ssr: 'src/plugin/index.ts',
    outDir: plugin,
    emptyOutDir: false,
    minify: false,
    rolldownOptions: { output: { format: 'es', entryFileNames: 'index.js' } },
  },
})
await cp('src/plugin/skills', join(plugin, 'skills'), { recursive: true })

// 桌面端通过自己的模块加载器提供 React，避免打入第二个 React 运行时。
const client = await build({
  configFile: false,
  resolve: { tsconfigPaths: true },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    lib: { entry: 'src/plugin/client.tsx', formats: ['cjs'], fileName: () => 'client.cjs' },
    write: false,
    minify: false,
    target: 'es2022',
    rolldownOptions: { external: ['react', 'react/jsx-runtime', 'react-dom'], output: { exports: 'named' } },
  },
})
const chunks = (Array.isArray(client) ? client : [client])
  .flatMap((b) => ('output' in b ? b.output : []))
  .filter((c) => c.type === 'chunk')
if (chunks.length !== 1) throw new Error('插件客户端必须构建为单个模块')
await writeFile(
  join(plugin, 'client.js'),
  `window.__ModuleLoader__.load({
  id: ${JSON.stringify(pkg.name)},
  meta: () => ({ stylesheets: { 'studio.css': { text: (context) => ${stylesheet.join(' + ')} } } }),
  factory(require) {
    var module = { exports: {} }, exports = module.exports;
    ${chunks[0].code}
    return module.exports;
  }
});\n`,
)
await copyFile('src/web/icon.svg', join(plugin, 'icon.svg'))
// DSH 从 en.json 发现展示文案，默认语言和中文都使用同一份中文内容。
const display = JSON.stringify({
  meta: { title: studioTitle, description: '创作剧本、管理资产、生成分镜图和视频，一键成片。' },
}, null, 2)
await mkdir(join(plugin, 'locale'), { recursive: true })
for (const language of ['en', 'zh']) {
  await writeFile(join(plugin, 'locale', language + '.json'), display)
}

for (const family of ['geist', 'noto-sans-sc']) {
  await copyFile(
    'node_modules/@fontsource-variable/' + family + '/LICENSE',
    join(plugin, 'LICENSE-' + family + '.txt'),
  )
}
await copyFile('src/web/components/ui/LICENSE.md', join(plugin, 'LICENSE-shadcn.md'))

await rm('lib', { recursive: true, force: true })
await rename(plugin, 'lib')
