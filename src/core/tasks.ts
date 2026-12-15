/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { rmSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { active } from '../shared/studio.ts'
import type { Asset, Catalog, Concurrency, Episode, Generate, Location, Project, Task } from '../shared/studio.ts'
import { neutralStyle } from '../shared/styles.ts'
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

function appearance(asset: Asset) {
  const details = asset.description.trim()
  const name = asset.kind + '「' + asset.name + '」'
  if (!details) return name
  const scope = asset.kind === '场景' ? '（空间布局和主光方向以此为准）' : ''
  return name + scope + '：' + details
}

function videoSpeech(script: string, dialogue: string) {
  if (!dialogue) return '无对白，无旁白。'
  // 旧分镜会把一段旁白拆给多个镜头。只匹配整行或按停顿切出的完整短句，不凭单个词猜说话人。
  if (!/[：:\n]/.test(dialogue)) {
    const phrases = (line: string) => line.replace(/[\s\p{P}]+/gu, ' ').trim()
    const spoken = phrases(dialogue)
    for (const line of script.split('\n')) {
      const narration = line.match(/^\s*(?:旁白|画外音)\s*([（(][^）)]+[）)])?\s*[：:](.+)$/)
      if (!narration || !spoken) continue
      const body = phrases(narration[2])
      const whole = body.replaceAll(' ', '') === spoken.replaceAll(' ', '')
      if (whole || ` ${body} `.includes(` ${spoken} `)) {
        const voice = narration[1] || '（清晰自然的中音，语速平稳）'
        return '画外音' + voice + '：“' + dialogue + '”'
      }
    }
  }
  return '只说以下台词。人物对白匹配口型，画外音不配口型。画面中无人说话时用画外音，不新增出镜人物。\n' + dialogue
}

export function generatePlan(p: Project, ep: Episode, input: Generate, models: Catalog, key: string): Entry[] {
  const ids = unique(input.ids)
  check(ids.length, '请先选择生成目标')
  const { kind } = input
  check(kind === 'video' || kind === 'image', '请选择生图或视频')
  if (input.size) check(/^\d{2,5}x\d{2,5}$/.test(input.size), '尺寸应为宽x高，例如 1280x720')
  if (input.quality) check(['auto', 'low', 'medium', 'high'].includes(input.quality), '不支持该质量')
  const style = neutralStyle(p.style)
  return ids.map((id) => {
    const target = item(p, ep, id)
    const asset = 'kind' in target
    const title = asset ? target.name : '镜头 ' + (ep.shots.indexOf(target) + 1)
    const refs: string[] = []
    const desc: string[] = []
    let seconds: number | undefined
    const useRef = input.reference !== false
    if (kind === 'video') {
      check(!asset, '资产不能直接生成视频，请添加分镜')
      if (target.image.selected && useRef) refs.push(target.image.selected)
      const summary = target.description.trim()
      const frame = target.prompt.trim()
      const motion = target.motion.trim()
      check(summary || frame || motion, '请填写有效文字')
      if (refs.length) {
        desc.push('从所给首帧连续拍摄，延续图中主体外观、空间关系和光线。', motion || summary || frame)
      } else {
        // 只用概括补齐缺失的画面或动作，避免把同一个过程描述三次。
        const visual = frame || summary
        const action = motion || summary
        if (visual && action && visual !== action) {
          desc.push('主体、景别和构图参考以下画面，光线以场景设定为准：' + visual)
          desc.push('从动作发生前起拍，一个连续镜头，按以下顺序完成一次：' + action)
        } else {
          desc.push(action || visual)
        }
        if (target.assets.length) {
          desc.push('沿用以下外观，只呈现镜头中指定的主体和部位。')
          for (const assetId of target.assets) desc.push(appearance(lookup(p.assets, assetId)))
        }
      }
      desc.push(
        videoSpeech(ep.script, target.dialogue.trim()),
        '保留现场环境声和同步动作音效，不加背景音乐或额外字幕。',
      )
      seconds = integer(input.seconds ?? target.seconds, 1, 30)
    } else if (asset) {
      if (target.image.selected && useRef) refs.push(target.image.selected)
      if (target.kind === '场景' && target.description.trim()) {
        desc.push(appearance(target))
        if (target.prompt.trim() !== target.description.trim()) desc.push(target.prompt)
      } else {
        desc.push(target.kind + '「' + target.name + '」', target.prompt || target.description)
      }
      if (refs.length) desc.push('以原图为基础修改，保留未指定变更的外观细节。')
      if (target.kind === '场景') desc.push('未指定人物时拍摄无人空镜，清楚展示空间布局和光源方向。')
      if (target.kind === '道具') desc.push('突出道具轮廓和材质，未指定人物时单独展示道具。')
      if (target.kind === '角色') desc.push('只展示指定角色和出镜部位，清楚呈现外观特征。')
      desc.push('单幅画面，不额外添加文字、标识或水印。')
    } else {
      desc.push(
        '按指定景别和位置绘制一张首帧。若描述包含动作过程，只画动作即将开始的状态，结果留到视频中。',
        string(target.prompt || target.description, true),
      )
      if (target.assets.length) desc.push('按以下设定匹配外观和场景，姿态和取景以本镜头为准。')
      for (const assetId of target.assets) {
        const a = lookup(p.assets, assetId)
        if (useRef && a.image.selected) refs.push(a.image.selected)
        desc.push((useRef && a.image.selected ? '参考图' + refs.length + ' ' : '') + appearance(a))
      }
      if (useRef && input.reference === true && target.image.selected) {
        refs.push(target.image.selected)
        desc.push('以参考图' + refs.length + '为原图修改，保留未指定变更的内容。')
      }
      desc.push('只呈现指定的主体和部位，不额外添加分格、字幕或水印。')
    }
    if (style) desc.push('画面风格：' + style)
    if (!input.size) desc.push('画幅 ' + p.ratio)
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
