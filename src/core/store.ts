/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { cp } from 'node:fs/promises'
import { active, defaultConcurrency, emptyModels, maxConcurrency, ratios } from '../shared/studio.ts'
import type { Concurrency, Project, Episode, Settings } from '../shared/studio.ts'

export const configDir = join(homedir(), '.zhengshuyun-studio')
const storageFile = join(configDir, 'storage.json')
const concurrencyFile = join(configDir, 'concurrency.json')
const defaultRoot = join(homedir(), 'Documents', '整数云视频')
const legacyRoot = join(homedir(), 'Documents', '整数云影视')
// 升级时沿用已有的旧目录，避免创建空项目库后找不到原来的作品。
const initialRoot = resolve(
  process.env.DSH_STUDIO_DIR || (!existsSync(defaultRoot) && existsSync(legacyRoot) ? legacyRoot : defaultRoot),
)

export function configuredConcurrency(): Concurrency {
  if (!existsSync(concurrencyFile)) return defaultConcurrency
  const saved = json(concurrencyFile)
  return {
    image: integer(saved.image, 1, maxConcurrency.image),
    video: integer(saved.video, 1, maxConcurrency.video),
    render: integer(saved.render, 1, maxConcurrency.render),
  }
}

export function saveConcurrency(kind: keyof Concurrency, value: number) {
  check(kind === 'image' || kind === 'video' || kind === 'render', '未知任务类型')
  const next = { ...configuredConcurrency(), [kind]: integer(value, 1, maxConcurrency[kind]) }
  mkdirSync(configDir, { recursive: true, mode: 0o700 })
  atomic(concurrencyFile, next)
  return next
}

export function configuredRoot(): string {
  if (!existsSync(storageFile)) return initialRoot
  const { directory } = json(storageFile)
  check(typeof directory === 'string' && isAbsolute(directory), '项目目录配置无效，请检查 ' + storageFile)
  return directory
}

export let root = configuredRoot()
export function setRoot(directory: string) {
  root = directory
}

export function saveRoot(path: string) {
  check(typeof path === 'string' && isAbsolute(path), '请选择文件夹或填写绝对路径')
  check(existsSync(path) && statSync(path).isDirectory(), '目录不存在或无法访问，请选择已有文件夹')
  const directory = realpathSync(path)
  for (let parent = directory; parent !== dirname(parent); parent = dirname(parent)) {
    check(
      !idPattern.test(basename(parent)) || !existsSync(join(parent, 'project.json')),
      '请选择项目的上级目录，不能使用单个项目或其子目录',
    )
  }
  try {
    accessSync(directory, constants.R_OK | constants.W_OK | constants.X_OK)
    readdirSync(directory)
  } catch (error) {
    throw new Error('请确认文件夹可读写。' + String(error), { cause: error })
  }
  mkdirSync(dirname(storageFile), { recursive: true, mode: 0o700 })
  atomic(storageFile, { directory })
}
export const uuid = randomUUID
export const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
export function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
export function string(value: unknown, required = false) {
  check(typeof value === 'string' && (!required || value.trim()), '请填写有效文字')
  return required ? value.trim() : value
}
export function unique(ids: unknown): string[] {
  check(Array.isArray(ids) && ids.every((id) => typeof id === 'string'), '请选择有效的条目')
  return [...new Set(ids)]
}
export function integer(value: unknown, min: number, max: number) {
  check(
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max,
    `请输入 ${min} 到 ${max} 的整数`,
  )
  return value
}
export function lookup<T extends { id: string }>(items: T[], id: string) {
  const result = items.find((v) => v.id === id)
  check(result, '条目不存在，请刷新后重试')
  return result
}
export function dir(id: string) {
  check(typeof id === 'string' && idPattern.test(id), '无效的项目编号')
  const path = join(root, id)
  check(!lstatSync(path).isSymbolicLink(), '项目目录不能是符号链接')
  return path
}
export function local(id: string, file: string) {
  check(
    typeof file === 'string' &&
      /^(?:images|videos|audio|assets|episodes|tasks|exports)\/[0-9a-f-]{36}(?:\.[a-z0-9]+)?$/.test(file),
    '无效的资源路径',
  )
  const path = join(dir(id), file)
  const base = realpathSync(dir(id)) + sep
  check(
    realpathSync(join(path, '..')).startsWith(base) && (!existsSync(path) || !lstatSync(path).isSymbolicLink()),
    '资源必须位于项目目录',
  )
  return path
}
export function json(file: string) {
  check(!lstatSync(file).isSymbolicLink(), '拒绝读取符号链接')
  return JSON.parse(readFileSync(file, 'utf8'))
}
export function atomic(file: string, data: unknown) {
  const temp = file + '.' + uuid() + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600, flag: 'wx' })
    renameSync(temp, file)
  } finally {
    rmSync(temp, { force: true })
  }
}
export function alive(pid?: number) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}
export function read(id: string): Project {
  const p = json(join(dir(id), 'project.json')) as Project
  check(p.id === id && p.episodes?.length && p.assets && p.tasks, '项目索引损坏或目录名与项目编号不符')
  return p
}
export function library() {
  const projects: Project[] = []
  const warnings: string[] = []
  let entries: string[]
  try {
    if (root === initialRoot && !existsSync(storageFile)) mkdirSync(root, { recursive: true })
    entries = readdirSync(root)
  } catch (error) {
    // 移动硬盘离线时仍允许从设置切换目录，避免在挂载点重建空项目库。
    warnings.push('项目目录无法读取，请检查磁盘或在设置中更换目录。' + String(error))
    return { projects, warnings }
  }
  for (const id of entries) {
    if (!idPattern.test(id)) continue
    try {
      projects.push(read(id))
    } catch (err) {
      warnings.push(id + ' ' + String(err))
    }
  }
  return { projects: projects.sort((a, b) => b.updated - a.updated), warnings }
}

// 锁只包住本机的读改写，生成和下载绝不持锁。
export function edit(id: string, revision: number | undefined, change: ((p: Project) => void) | 'archive') {
  const directory = dir(id)
  let lock = join(directory, '.writing')
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx' })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    const pid = Number(readFileSync(lock, 'utf8'))
    check(pid && !alive(pid), '项目正在保存，请稍后重试')
    rmSync(lock)
    writeFileSync(lock, String(process.pid), { flag: 'wx' })
  }
  try {
    const p = read(id)
    if (revision !== undefined) check(p.revision === revision, '项目已有新修改，请刷新后核对内容再保存')
    if (change === 'archive') {
      check(!p.tasks.some(active), '项目还有未完成的任务，请先处理任务再删除')
      const trash = join(root, '已删除项目')
      mkdirSync(trash, { recursive: true })
      check(!lstatSync(trash).isSymbolicLink(), '已删除项目目录不能是符号链接')
      const target = join(trash, id)
      check(!existsSync(target), '已删除项目中存在相同编号的目录，请先处理后再删除')
      // 整个目录连同写锁一起移动，保留项目索引、原始素材和导出文件。
      renameSync(directory, target)
      lock = join(target, '.writing')
      return p
    }
    change(p)
    if (revision !== undefined) {
      p.revision++
      p.updated = Date.now()
    }
    atomic(join(dir(id), 'project.json'), p)
    return p
  } finally {
    rmSync(lock, { force: true })
  }
}
export function episode(name: string): Episode {
  return { id: uuid(), name: string(name, true), script: '', shots: [], drafts: [] }
}
export function settings(p: Settings, values: Partial<Settings>) {
  if (values.name !== undefined) p.name = string(values.name, true)
  if (values.style !== undefined) p.style = string(values.style)
  if (values.ratio !== undefined) {
    check(ratios.includes(values.ratio), '画幅不支持')
    p.ratio = values.ratio
  }
  if (values.models)
    for (const key of Object.keys(emptyModels) as (keyof typeof emptyModels)[]) {
      if (values.models[key] !== undefined) p.models[key] = string(values.models[key])
    }
}
export async function create(name: string, ratio?: Settings['ratio'], from?: string) {
  const p: Project = from
    ? read(from)
    : {
        id: '',
        name: '',
        style: '',
        ratio: '16:9',
        models: { ...emptyModels },
        updated: 0,
        revision: 0,
        episodes: [episode('第 1 集')],
        assets: [],
        music: [],
        tasks: [],
      }
  check(!p.tasks.some(active), '请等原项目生成完成再复制')
  settings(p, { name, ratio })
  p.id = uuid()
  p.revision = 1
  p.tasks = []
  p.updated = Date.now()
  const tmp = join(root, '.new-' + p.id)
  mkdirSync(tmp)
  try {
    for (const folder of ['assets', 'images', 'videos', 'audio', 'episodes', 'tasks', 'exports']) {
      const path = join(tmp, folder)
      if (from && !['tasks', 'exports'].includes(folder))
        await cp(join(dir(from), folder), path, {
          recursive: true,
          filter: (source) => !lstatSync(source).isSymbolicLink() && !source.endsWith('.tmp'),
        })
      else mkdirSync(path)
    }
    atomic(join(tmp, 'project.json'), p)
    renameSync(tmp, join(root, p.id))
    return p
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
