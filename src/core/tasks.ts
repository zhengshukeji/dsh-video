/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { rmSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { active } from '../shared/studio.ts'
import type { Catalog, Concurrency, Episode, Generate, Location, Project, Task } from '../shared/studio.ts'
import {
  alive,
  atomic,
  check,
  configuredConcurrency,
  edit,
  integer,
  json,
  library,
  local,
  lookup,
  read,
  string,
  unique,
  uuid,
} from './store.ts'
import { addVersion, item } from './editor.ts'
import { fingerprint, image, RequestIssue, safeError, video } from '../models/gateway.ts'
import type { Credential, MediaRequest } from '../models/gateway.ts'
import { publish } from '../media/output.ts'
import type { outputPlan } from '../media/output.ts'
import { receive } from '../media/files.ts'

type Plan = { media: MediaRequest; keyId: string } | { output: ReturnType<typeof outputPlan> }
export type Entry = { task: Task; plan: Plan }
type JobRef = { project: string; task: string }
type QueuedJob = JobRef & { kind: Task['kind'] }
const saved = (p: string, id: string) => local(p, 'tasks/' + id + '.json')
export function taskInfo(ep: Episode, kind: Task['kind'], label: string, target = '', model = ''): Task {
  return {
    id: uuid(),
    batch: '',
    episode: ep.id,
    item: target,
    model,
    label,
    kind,
    state: 'queued',
    created: Date.now(),
    owner: process.pid,
  }
}
export function generatePlan(p: Project, ep: Episode, input: Generate, models: Catalog, key: string): Entry[] {
  const ids = unique(input.ids)
  check(ids.length, '请先选择生成目标')
  const { kind } = input
  check(kind === 'video' || kind === 'image', '请选择生图或视频')
  if (input.size) check(/^\d{2,5}x\d{2,5}$/.test(input.size), '尺寸应为宽x高，例如 1280x720')
  if (input.quality) check(['auto', 'low', 'medium', 'high'].includes(input.quality), '不支持该质量')
  return ids.map((id) => {
    const target = item(p, ep, id)
    const asset = 'kind' in target
    const title = asset ? target.name : '镜头 ' + (ep.shots.indexOf(target) + 1)
    const refs: string[] = []
    const desc: string[] = [p.style]
    if (!input.size) desc.push('画幅 ' + p.ratio)
    let seconds: number | undefined
    const useRef = input.reference !== false
    if (kind === 'video') {
      check(!asset, '资产不能直接生成视频，请添加分镜')
      if (target.image.selected && useRef) refs.push(target.image.selected)
      if (!refs.length)
        for (const assetId of target.assets) {
          const a = lookup(p.assets, assetId)
          desc.push(a.name + '：' + a.description)
        }
      desc.push(
        string(target.motion || target.description || target.prompt, true),
        target.dialogue && '对白：' + target.dialogue,
        '保留对白与现场环境声，不加背景音乐。',
      )
      seconds = integer(input.seconds ?? target.seconds, 1, 30)
    } else if (asset) {
      if (target.image.selected && useRef) refs.push(target.image.selected)
      desc.push(target.kind + '：' + target.name, target.prompt || target.description)
    } else {
      desc.push(string(target.prompt || target.description, true))
      for (const assetId of target.assets) {
        const a = lookup(p.assets, assetId)
        if (useRef && a.image.selected) refs.push(a.image.selected)
        desc.push((useRef && a.image.selected ? '参考图' + refs.length + ' ' : '') + a.name + '：' + a.description)
      }
      if (useRef && input.reference === true && target.image.selected) {
        refs.push(target.image.selected)
        desc.push('以参考图' + refs.length + '为原图修改')
      }
    }
    const mode = kind === 'image' && refs.length ? 'edit' : kind
    const model =
      (mode === 'edit' && input.editModel) ||
      input.model ||
      p.models[mode] ||
      (mode === 'edit' && models.edit.includes(p.models.image) && p.models.image) ||
      models[mode][0]
    check(
      model && models[mode].includes(model),
      title + ' 请先选择有权限的' + (mode === 'edit' ? '参考图编辑' : mode === 'image' ? '生图' : '视频') + '模型',
    )
    const media: MediaRequest = {
      kind,
      model,
      prompt: desc.filter(Boolean).join('\n'),
      references: refs,
      seconds,
      size: input.size || undefined,
      quality: kind === 'image' ? input.quality || undefined : undefined,
    }
    return { task: taskInfo(ep, kind, title, id, model), plan: { media, keyId: fingerprint(key) } }
  })
}
export class Tasks {
  private pending: QueuedJob[] = []
  private limits = { ...configuredConcurrency(), export: 1 }
  private counts = { image: 0, video: 0, render: 0, export: 0 }
  private credential: Credential
  private changed: () => void
  private lifetime = new AbortController()
  private owned = new Set<string>()
  constructor(credential: Credential, changed: () => void) {
    this.credential = credential
    this.changed = changed
    this.recover()
  }
  get running() {
    return this.owned.size > 0
  }
  setConcurrency(limits: Concurrency) {
    if (
      limits.image === this.limits.image &&
      limits.video === this.limits.video &&
      limits.render === this.limits.render
    ) return
    this.limits = { ...limits, export: 1 }
    this.drain()
  }
  recover() {
    for (const p of library().projects) {
      const stale = (t: Task) => (t.state === 'queued' || t.state === 'running') && !alive(t.owner)
      if (p.tasks.some(stale))
        edit(p.id, undefined, (project) => {
          for (const t of project.tasks.filter(stale)) {
            t.state = 'paused'
            t.message = t.remote ? '进程已退出，可恢复查单' : '上次执行已中断，可继续原任务'
            delete t.owner
          }
        })
    }
  }
  close() {
    this.lifetime.abort()
    for (const ref of this.pending.splice(0)) {
      this.pause(ref)
      this.owned.delete(ref.task)
    }
  }
  private pause(ref: JobRef) {
    this.change(ref, (t) => {
      t.state = 'paused'
      delete t.owner
      t.message = '工作台已关闭，可恢复原任务'
    })
  }
  enqueue(at: Location, entries: Entry[]) {
    const batch = uuid()
    const written: string[] = []
    try {
      edit(at.project, at.revision, (p) => {
        for (const { task, plan } of entries) {
          task.batch = batch
          check(
            !p.tasks.some((t) => active(t) && t.kind === task.kind && t.item === task.item),
            '同一目标已有任务，请先处理原任务',
          )
          const file = saved(p.id, task.id)
          atomic(file, plan)
          written.push(file)
          p.tasks.unshift(task)
        }
      })
    } catch (err) {
      for (const file of written) rmSync(file, { force: true })
      throw err
    }
    this.schedule(entries.map(({ task }) => ({ project: at.project, task: task.id, kind: task.kind })))
    return { batch, tasks: entries.map((e) => e.task.id) }
  }
  control(ref: JobRef, op: 'stop' | 'resume') {
    const project = edit(ref.project, undefined, (p) => {
      const t = lookup(p.tasks, ref.task)
      if (op === 'stop') {
        check(
          ['queued', 'paused', 'review'].includes(t.state),
          '只能移除排队或暂停的本地任务，已提交任务将继续查单',
        )
        t.state = 'cancelled'
        t.message = t.remote ? '已停止本地跟踪，不会撤销远端生成或扣费' : '已停止本地任务'
        delete t.owner
      } else {
        check(['paused', 'review'].includes(t.state), '任务无需恢复')
        t.state = 'queued'
        t.owner = process.pid
        delete t.message
      }
    })
    if (op === 'resume') {
      this.schedule([{ ...ref, kind: lookup(project.tasks, ref.task).kind }])
    } else {
      this.pending = this.pending.filter((job) => job.task !== ref.task)
      this.owned.delete(ref.task)
    }
  }
  private schedule(refs: QueuedJob[]) {
    for (const ref of refs) {
      this.owned.add(ref.task)
      this.pending.push(ref)
    }
    this.drain()
  }
  private change(ref: JobRef, fn: (t: Task, p: Project) => void) {
    edit(ref.project, undefined, (p) => {
      const t = lookup(p.tasks, ref.task)
      if (this.owned.has(t.id) && t.owner === process.pid && active(t)) fn(t, p)
    })
    this.changed()
  }
  // 遇到另一个入口正在写索引时，只重试本地保存，不重发生成请求。
  private async persist(ref: JobRef, fn: (t: Task, p: Project) => void) {
    for (let i = 0; ; i++) {
      try {
        this.change(ref, fn)
        return
      } catch (err) {
        if (i >= 5 || !safeError(err).includes('正在保存')) throw err
        await delay(75)
      }
    }
  }
  private drain() {
    // 同类按提交顺序执行，满额的任务不阻塞其他类型。调低上限时等已有任务自然结束。
    while (this.pending.length && !this.lifetime.signal.aborted) {
      const index = this.pending.findIndex(({ kind }) => this.counts[kind] < this.limits[kind])
      if (index < 0) return
      const [ref] = this.pending.splice(index, 1)
      this.counts[ref.kind]++
      void this.run(ref)
    }
  }
  private async run(ref: QueuedJob) {
    try {
      await this.execute(ref)
    } catch (error) {
      try {
        await this.persist(ref, (t) => {
          t.state = this.lifetime.signal.aborted
            ? 'paused'
            : error instanceof RequestIssue
              ? error.state
              : t.kind === 'render' || t.kind === 'export'
                ? 'failed'
                : 'paused'
          t.message = safeError(error)
          delete t.owner
        })
      } catch (saveError) {
        console.error('无法保存任务状态', ref, safeError(saveError), safeError(error))
      }
    } finally {
      this.owned.delete(ref.task)
      this.counts[ref.kind]--
      this.drain()
    }
  }
  private async execute(ref: JobRef) {
    const { project, task: id } = ref
    const signal = this.lifetime.signal
    let start = false
    await this.persist(ref, (t) => {
      if (t.state === 'queued') {
        t.state = 'running'
        start = true
      }
    })
    if (!start) return
    const p = read(project)
    const t = lookup(p.tasks, id)
    const ep = lookup(p.episodes, t.episode)
    const plan = json(saved(project, id)) as Plan
    const progress = async (remote: string, value: number) => {
      if (t.remote === remote && t.progress === value) return
      await this.persist(ref, (current) => {
        current.remote = remote
        current.progress = value
      })
      t.remote = remote
      t.progress = value
    }
    let file: string
    if ('output' in plan) {
      file = await publish(project, plan.output, signal, (pct) => progress('', pct))
    } else {
      const key = await this.credential(signal)
      check(fingerprint(key) === plan.keyId, '当前 Key 已切换，请恢复原 Key 后继续原任务')
      const { media } = plan
      const response =
        media.kind === 'image'
          ? await image(project, id, media, key, signal)
          : await video(project, id, media, key, signal, t.remote, progress)
      file = await receive(project, response, media.kind, 'kind' in item(p, ep, t.item), signal)
    }
    await this.persist(ref, (current, latest) => {
      if ('media' in plan) {
        const dest = item(latest, lookup(latest.episodes, t.episode), t.item)
        addVersion(dest, plan.media.kind, { file, created: Date.now(), model: t.model, prompt: plan.media.prompt })
        latest.revision++
        latest.updated = Date.now()
      }
      current.result = file
      current.state = 'done'
      current.progress = 100
      delete current.owner
    })
  }
}
