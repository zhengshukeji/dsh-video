/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { rmSync } from 'node:fs'
import { api, place } from '../shared/studio.ts'
import type { Command, Episode, Location, Project, Snapshot, Target, TextMode } from '../shared/studio.ts'
import { addVersion, item, mutate } from './editor.ts'
import { readText, writeScript } from './scripts.ts'
import {
  alive,
  check,
  configuredConcurrency,
  configuredRoot,
  create,
  edit,
  integer,
  library,
  local,
  lookup,
  read,
  root,
  saveConcurrency,
  saveRoot,
  settings,
  string,
  setRoot,
  uuid,
} from './store.ts'
import { generatePlan, taskInfo, Tasks } from './tasks.ts'
import { StudioEvents } from './events.ts'
import { openResult } from './open-result.ts'
import { outputPlan } from '../media/output.ts'
import { receive, serve } from '../media/files.ts'
import { ModelCatalog, safeError } from '../models/gateway.ts'
import type { Credential } from '../models/gateway.ts'

type AgentRequest = {
  approve(summary: string): Promise<boolean>
}
export type Access = {
  key: Credential
  defaultModel?: () => string | undefined
  prepareText?: (p: Project, ep: Episode, mode: TextMode, session: string, workspace: string) => { request: string; id: string }
  setKey?: (value: string) => void
  pickDirectory?: () => Promise<string | null>
}

export class Studio {
  current?: Target
  access: Access
  jobs: Tasks
  readonly events = new StudioEvents()
  private catalog = new ModelCatalog()
  private keyVersion = 0
  private workspace = uuid()
  private pending = 0
  constructor(access: Access) {
    this.access = access
    this.jobs = new Tasks(access.key, () => this.events.notify('state'))
  }
  close() {
    this.events.close()
    this.catalog.clear()
    this.jobs.close()
  }
  async models(signal: AbortSignal, refresh = false) {
    const { available } = await this.loadCatalog(signal, refresh)
    return available
  }
  private async loadCatalog(signal: AbortSignal, refresh = false) {
    const version = this.keyVersion
    const key = await this.access.key(signal)
    check(version === this.keyVersion, '整数云 Key 已切换，请重新读取模型')
    return { key, available: await this.catalog.read(key, signal, refresh) }
  }
  keyChanged() {
    this.keyVersion++
    this.catalog.clear()
    this.events.notify('models')
  }
  // 当前进程中的异步操作全部结束后，才应用另一个入口保存的新目录。
  private syncRoot() {
    const next = configuredRoot()
    if (next === root) return true
    if (this.pending || this.jobs.running) return false
    setRoot(next)
    this.current = undefined
    this.workspace = uuid()
    this.jobs.recover()
    this.events.notify('state')
    return true
  }
  private checkWorkspace(expected: string) {
    check(this.syncRoot() && expected === this.workspace, '项目目录已变化，请刷新后重新操作')
  }
  private async inWorkspace<T>(action: () => Promise<T>) {
    this.pending++
    try {
      return await action()
    } finally {
      this.pending--
    }
  }
  snapshot(): Snapshot {
    this.syncRoot()
    const concurrency = configuredConcurrency()
    this.jobs.setConcurrency(concurrency)
    const { projects, warnings } = library()
    this.events.track(projects, !!this.access.setKey)
    const project = projects.find((p) => p.id === this.current?.project)
    const ep = project?.episodes.find((e) => e.id === this.current?.episode)
    const current = project && ep ? place(project, ep.id) : undefined
    if (!current && !warnings.length) this.current = undefined
    return {
      concurrency,
      projects: projects.map((p) => {
        const shots = p.episodes.flatMap((e) => e.shots)
        return {
          id: p.id,
          name: p.name,
          revision: p.revision,
          style: p.style,
          models: p.models,
          updated: p.updated,
          ratio: p.ratio,
          count: shots.length,
          cover:
            shots.find((s) => s.image.selected)?.image.selected ||
            p.assets.find((a) => a.image.selected)?.image.selected,
        }
      }),
      root,
      workspace: this.workspace,
      plugin: !this.access.setKey,
      textModel: this.access.defaultModel?.(),
      current,
      project: current && project,
      warnings,
      jobs: projects
        .flatMap((p) => {
          // 任务始终绑定原 ID，展示时按所属分集的最新顺序计算镜头编号。
          const numbers = new Map<string, number>()
          for (const ep of p.episodes) ep.shots.forEach((shot, i) => numbers.set(shot.id, i + 1))
          const assets = new Map(p.assets.map((a) => [a.id, a.name]))
          return p.tasks.map((t) => {
            const no = numbers.get(t.item)
            let label = t.label
            if (no) label = '镜头 ' + String(no).padStart(2, '0') + (t.kind === 'video' ? ' · 视频' : ' · 分镜图')
            else if (t.item) label = assets.get(t.item) ?? t.label + '（已删除）'
            return {
              ...t,
              label,
              project: p.id,
              title: p.name + ' / ' + p.episodes.find((e) => e.id === t.episode)?.name,
            }
          })
        })
        .sort((a, b) => b.created - a.created),
    }
  }
  private ensureCurrent(at: Target) {
    check(
      this.current && this.current.project === at.project && this.current.episode === at.episode,
      '当前项目或分集已变化，请重新查看后操作',
    )
  }
  async perform(
    cmd: Command,
    at: Location | undefined,
    signal: AbortSignal,
    agent?: AgentRequest,
    expected: string = this.workspace,
  ): Promise<unknown> {
    this.checkWorkspace(expected)
    const result = await this.inWorkspace(() => this.execute(cmd, at, signal, agent))
    if (cmd.op !== 'draft' && cmd.op !== 'text') this.events.notify('state')
    return result
  }
  private async execute(
    cmd: Command,
    at: Location | undefined,
    signal: AbortSignal,
    agent?: AgentRequest,
  ): Promise<unknown> {
    signal.throwIfAborted()
    switch (cmd.op) {
      case 'concurrency':
        this.jobs.setConcurrency(saveConcurrency(cmd.kind, cmd.value))
        return {}
      case 'home':
        this.current = undefined
        return {}
      case 'open': {
        const p = read(cmd.project)
        const e = cmd.episode ? lookup(p.episodes, cmd.episode) : p.episodes[0]
        this.current = { project: p.id, episode: e.id }
        return place(p, e.id)
      }
      case 'editProject':
      case 'archiveProject': {
        check(!agent && !this.current, '请在项目首页操作')
        const revision = integer(cmd.revision, 1, Number.MAX_SAFE_INTEGER)
        if (cmd.op === 'archiveProject') {
          check(this.pending === 1, '工作台正在处理操作，请稍后再删除项目')
          edit(cmd.project, revision, 'archive')
        } else {
          edit(cmd.project, revision, (p) => settings(p, cmd.values))
        }
        return {}
      }
      case 'copy':
      case 'new': {
        const p =
          cmd.op === 'copy' ? await create(cmd.name, undefined, cmd.project) : await create(cmd.name, cmd.ratio)
        this.current = { project: p.id, episode: p.episodes[0].id }
        return place(p, this.current.episode)
      }
      case 'resume':
      case 'stop':
        this.jobs.control(cmd, cmd.op)
        return {}
    }
    check(at, '请先选择或新建视频项目')
    // 延迟保存可能在主聊天框切换项目后到达，仍须写回编辑开始时的分集。
    if (!agent && cmd.op === 'script' && cmd.previous !== undefined) {
      const updated = edit(at.project, undefined, (p) => {
        const e = lookup(p.episodes, at.episode)
        check(e.script === cmd.previous, '剧本已被其他入口修改，请核对后再保存')
        writeScript(p, e, cmd.script, 'manual')
        p.updated = Date.now()
        p.revision++
      })
      return place(updated, at.episode)
    }
    this.ensureCurrent(at)
    const p = read(at.project)
    check(p.revision === at.revision, '内容已更新，请核对最新修改后再操作')
    const ep = lookup(p.episodes, at.episode)
    if (cmd.op === 'draft') {
      const { record, draft } = readText(p, ep, cmd.id)
      return { at, id: record.id, draft }
    }
    if (cmd.op === 'publish') {
      const output = outputPlan(p, ep, cmd.input)
      return this.jobs.enqueue(at, [
        { task: taskInfo(ep, output.kind, output.kind === 'render' ? '一键成片' : '导出素材'), plan: { output } },
      ])
    }
    if (cmd.op === 'text') {
      check(this.access.prepareText, '请在整数云桌面端使用主会话创作')
      return this.access.prepareText(p, ep, cmd.mode, cmd.session, this.workspace)
    }
    if (cmd.op === 'generate') {
      const approve = async (detail: string) => {
        if (agent) check(await agent.approve(p.name + ' / ' + ep.name + '\n' + detail), '已取消，未发起生成请求')
        signal.throwIfAborted()
        this.ensureCurrent(at)
        check(read(p.id).revision === at.revision, '项目已更新，请重新提交')
      }
      const { key, available } = await this.loadCatalog(signal)
      const entries = generatePlan(p, ep, cmd.input, available, key)
      const summary = new Map<string, { count: number; seconds: number }>()
      for (const { plan } of entries)
        if ('media' in plan) {
          const { model, seconds } = plan.media
          const row = summary.get(model) ?? { count: 0, seconds: 0 }
          row.count++
          row.seconds += seconds ?? 0
          summary.set(model, row)
        }
      await approve(
        [...summary]
          .map(
            ([name, row]) =>
              name + ' · ' + row.count + (row.seconds ? ' 条视频，共 ' + row.seconds + ' 秒' : ' 张图片'),
          )
          .join('\n'),
      )
      check((await this.access.key(signal)) === key, '整数云 Key 已切换，请重新提交')
      signal.throwIfAborted()
      this.ensureCurrent(at)
      return this.jobs.enqueue(at, entries)
    }
    let result: ReturnType<typeof mutate> = {}
    const updated = edit(p.id, at.revision, (latest) => {
      result = mutate(latest, lookup(latest.episodes, ep.id), cmd)
    })
    if (result.episode) this.current = { project: p.id, episode: result.episode }
    if (result.discard) rmSync(local(p.id, result.discard), { force: true })
    return { ...result, ...place(updated, this.current!.episode) }
  }

  private async upload(request: Request, params: URLSearchParams) {
    const at = {
      project: params.get('project')!,
      episode: params.get('episode')!,
      revision: integer(Number(params.get('revision')), 1, Number.MAX_SAFE_INTEGER),
    }
    this.ensureCurrent(at)
    const kind = params.get('kind')
    check(kind === 'image' || kind === 'video' || kind === 'audio', '未知文件类型')
    const id = params.get('id')!
    const p = read(at.project)
    const asset = p.assets.some((a) => a.id === id)
    const file = await receive(at.project, request, kind, asset, request.signal)
    try {
      edit(at.project, at.revision, (latest) => {
        const name = string(params.get('name'), true)
        if (kind === 'audio') latest.music.push({ name, file })
        else
          addVersion(item(latest, lookup(latest.episodes, at.episode), id), kind, {
            file,
            created: Date.now(),
            model: '本地导入',
            prompt: name,
          })
      })
    } catch (err) {
      rmSync(local(at.project, file), { force: true })
      throw err
    }
    return { file }
  }

  async handle(request: Request): Promise<Response> {
    try {
      const { pathname, searchParams } = new URL(request.url)
      const result = (data: unknown) => Response.json(data, { headers: { 'cache-control': 'no-store' } })
      if (request.method === 'POST') {
        check(request.headers.get('x-studio') === '1', '无效的工作台请求')
        // 旧版上传和命令请求没有目录标识，沿用请求刚到达时的目录。
        const expected = request.headers.get('x-studio-workspace') ?? this.workspace
        if (pathname === api + '/upload') {
          this.checkWorkspace(expected)
          const uploaded = await this.inWorkspace(() => this.upload(request, searchParams))
          this.events.notify('state')
          return result(uploaded)
        }
        const input = (await request.json()) as {
          cmd: Command
          at: Location
          key: string
          directory: string
          action: string
          project: string
          task: string
        }
        if (pathname === api + '/key' && this.access.setKey) {
          this.access.setKey(string(input.key).trim())
          this.keyChanged()
          return result({})
        }
        if (pathname === api + '/storage') {
          this.checkWorkspace(expected)
          if (input.action === 'pick' && this.access.pickDirectory)
            return result(await this.access.pickDirectory())
          if (input.action === 'openResult') {
            await openResult(input.project, input.task)
            return result({})
          }
          check(input.action === 'change', '未知目录操作')
          check(
            !this.pending &&
              !this.jobs.running &&
              !library().projects.some((p) =>
                p.tasks.some((task) => (task.state === 'running' || task.state === 'queued') && alive(task.owner)),
              ),
            '工作台正在处理任务，请完成后再切换项目目录',
          )
          saveRoot(input.directory)
          this.syncRoot()
          return result({})
        }
        if (pathname === api + '/command')
          return result(await this.perform(input.cmd, input.at, request.signal, undefined, expected))
      } else if (pathname === api + '/events') return this.events.connect(request.signal)
      else if (pathname === api + '/state') return result(this.snapshot())
      else if (pathname === api + '/media') {
        const workspace = searchParams.get('workspace')
        check(workspace === null || workspace === this.workspace, '项目目录已变化，请刷新后重试')
        return serve(request, read(searchParams.get('project')!), searchParams.get('file')!)
      } else if (pathname === api + '/models')
        return result(await this.models(request.signal, searchParams.get('refresh') === '1'))
      return new Response(null, { status: 404 })
    } catch (err) {
      return Response.json({ error: safeError(err) }, { status: 400 })
    }
  }
}
