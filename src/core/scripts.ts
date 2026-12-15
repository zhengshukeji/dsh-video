/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Draft, Episode, Project, ScriptVersion } from '../shared/studio.ts'
import { atomic, check, json, local, lookup, string, uuid } from './store.ts'

const editWindow = 5 * 60_000

export function writeScript(p: Project, ep: Episode, value: string, source: ScriptVersion['source']) {
  const next = string(value)
  if (ep.script === next) return
  const now = Date.now()
  const current = ep.currentVersion ?? { number: 1, created: p.updated, source: 'original' }
  // 自动保存只更新正文。按首次编辑计时，避免连续输入时永远不生成新版本。
  const merge =
    source === 'manual' && current.source === 'manual' &&
    now - current.created < editWindow && !!next.trim() && !!ep.script.trim()
  if (!merge) {
    let number = current.number
    if (ep.script.trim()) {
      const id = uuid()
      atomic(local(p.id, 'episodes/' + id + '.json'), { script: ep.script })
      ep.history ??= []
      ep.history.unshift({ ...current, id })
      number++
    }
    ep.currentVersion = { number, created: now, source }
  }
  ep.script = next
}

export function readText(p: Project, ep: Episode, id: string) {
  const record = ep.history?.find((v) => v.id === id) ?? lookup(ep.drafts, id)
  const draft: Draft = json(local(p.id, 'episodes/' + record.id + '.json'))
  return { record, draft }
}

export function discardText(ep: Episode, id: string) {
  const list = ep.history?.some((v) => v.id === id) ? ep.history : ep.drafts
  const index = list.findIndex((v) => v.id === id)
  check(index >= 0, '剧本版本或拆解记录已删除，请刷新后重试')
  list.splice(index, 1)
  return 'episodes/' + id + '.json'
}
