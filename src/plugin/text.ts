/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { checkOrigin } from '../models/gateway.ts'
import { assetFields, shotFields } from '../core/editor.ts'
import { writeScript } from '../core/scripts.ts'
import { atomic, check, edit, local, lookup, string, uuid } from '../core/store.ts'
import type { Draft, Episode, Project, Target, TextMode } from '../shared/studio.ts'
import { assetCategories, textModes } from '../shared/studio.ts'
import { neutralStyle } from '../shared/styles.ts'

export type Selection = { provider: string; model: string }
export type ChatAgent = { model: { current(): Selection | undefined }; session: { id: string } }

function source(p: Project, ep: Episode, mode: TextMode) {
  return {
    mode,
    project: p.name,
    episode: ep.name,
    style: mode === 'split' ? neutralStyle(p.style) : p.style,
    ratio: p.ratio,
    script: ep.script,
    assetCategories: assetCategories(p.assets),
    assets: p.assets.map(({ name, kind, description }) => ({ name, kind, description })),
  }
}

type DraftRequest = {
  expiry: NodeJS.Timeout
  phase: 'sending' | 'queued' | 'running' | 'idle'
  created: number
  id: string
  workspace: string
  session: string
  project: string
  episode: string
  source: ReturnType<typeof source>
}

function draftFrom(input: Draft, { mode, script, assets: existing }: DraftRequest['source']): Draft {
  if (mode === 'split') {
    check(Array.isArray(input.assets) && Array.isArray(input.shots) && input.shots.length, '请提供资产列表和分镜列表')
    const assets = input.assets.map(assetFields)
    const shots = input.shots.map(shotFields)
    const names = new Set([...existing, ...assets].map((a) => a.name))
    for (const shot of shots) {
      check(shot.description.trim(), '请填写每个镜头的描述')
      for (const name of shot.assets) check(names.has(name), '请在资产列表中补充「' + name + '」或修正镜头引用')
    }
    return { assets, shots }
  }
  const text = string(input.script, true)
  if (mode !== 'continue') return { script: text }
  const prefix = script.trim()
  const addition = text.startsWith(prefix + '\n') ? text.slice(prefix.length).trimStart() : text
  check(addition && addition !== prefix, '请只提交续写的新增正文')
  return { script: script + (script.endsWith('\n') ? '' : '\n') + addition }
}

// 主会话可能排队。用短编号关联提交时的资料，切换分集后仍保存到原处。
export class DraftRequests {
  private pending = new Map<string, DraftRequest>()

  close() {
    for (const task of this.pending.values()) clearTimeout(task.expiry)
    this.pending.clear()
  }

  // 只跟踪本插件发起的消息。编辑排队消息、改为插入当前轮时，宿主会先移除再重新入队。
  inbox(session: string, id: string, phase: 'queued' | 'running' | 'idle') {
    const task = this.pending.get(id.replaceAll('-', '').slice(0, 12))
    if (task?.id === id && task.session === session) task.phase = phase
  }

  running(session: string) {
    for (const [request, task] of this.pending) {
      if (task.session === session && task.phase === 'running') return request
    }
  }

  endTurn(session: string) {
    for (const task of this.pending.values()) {
      if (task.session === session && task.phase === 'running') task.phase = 'idle'
    }
  }

  prepare(p: Project, ep: Episode, mode: TextMode, session: string, workspace: string, fromChat = false) {
    checkOrigin()
    check(Object.hasOwn(textModes, mode), '未知剧本操作')
    check(mode === 'write' || ep.script.trim(), '请先填写剧本')
    for (const [request, task] of this.pending) {
      if (task.workspace !== workspace || task.project !== p.id || task.episode !== ep.id ||
          task.source.mode !== mode || task.phase === 'idle') continue
      if (task.phase === 'sending') {
        // 尚未收到宿主的入队事件。发送失败重试沿用相同 ID，避免丢失回执时重复执行。
        if (task.session === session && !fromChat) {
          task.source = source(p, ep, mode)
          return { request, id: task.id }
        }
        if (Date.now() - task.created > 30_000) continue
      }
      if (fromChat && task.session === session && task.phase === 'running') return { request, id: task.id }
      throw new Error('本集已有「' + textModes[mode] + '」任务正在排队或执行，请勿重复提交')
    }
    const id = uuid()
    const request = id.replaceAll('-', '').slice(0, 12)
    this.pending.set(request, {
      id,
      phase: fromChat ? 'running' : 'sending',
      created: Date.now(),
      workspace,
      session: string(session, true),
      project: p.id,
      episode: ep.id,
      source: source(p, ep, mode),
      // 回合结束即解除防重，保留原资料供后续对话继续处理。
      expiry: setTimeout(() => this.pending.delete(request), 2 * 60 * 60_000).unref(),
    })
    return { request, id }
  }

  get(request: string, session: string, workspace: string) {
    const task = this.pending.get(request)
    check(task && task.session === session, '当前会话找不到这次创作请求，可能已完成或过期，请勿改写其他分集')
    check(task.workspace === workspace, '项目目录已切换，未保存创作结果')
    return task
  }

  save(request: string, session: string, workspace: string, model: string, input: Draft, current: Target | undefined) {
    const task = this.get(request, session, workspace)
    const { id, project, episode, source } = task
    const draft = draftFrom(input, source)
    const active = task.phase === 'running' && current?.project === project && current.episode === episode
    let changed = false
    let applied = false
    edit(project, undefined, (p) => {
      const ep = lookup(p.episodes, episode)
      // 在同一把写锁内核对底稿并写入，避免覆盖排队或创作期间保存的手动修改。
      changed = ep.script !== source.script
      if (active && !changed && source.mode !== 'split' && draft.script !== undefined) {
        writeScript(p, ep, draft.script, source.mode)
        p.updated = Date.now()
        p.revision++
        applied = true
        return
      }
      atomic(local(project, 'episodes/' + id + '.json'), draft)
      ep.drafts.unshift({ id, mode: source.mode, created: Date.now(), model })
    })
    clearTimeout(task.expiry)
    this.pending.delete(request)
    return { id, project, episode, changed, split: source.mode === 'split', applied }
  }
}
