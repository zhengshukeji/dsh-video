/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { ChevronRight, History } from 'lucide-react'
import { Modal } from '@/components/common/modal'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useWork } from '@/work'
import type { Draft, Location, ScriptVersion, TextMode } from '../shared/studio.ts'

export type ScriptPreview = { at: Location; draft: Draft; id?: string }

const labels: Record<ScriptVersion['source'] | TextMode, string> = {
  original: '原有剧本',
  manual: '手动编辑',
  agent: '主聊天编辑',
  import: '导入剧本',
  write: 'AI 生成',
  continue: 'AI 续写',
  polish: 'AI 润色',
  split: '剧本拆解',
  restore: '恢复版本',
}

export function ScriptHistory({ disabled, preview }: {
  disabled: boolean
  preview: (value: ScriptPreview) => void
}) {
  const { ep, at, send, report } = useWork()
  const [open, setOpen] = useState(false)
  const [drafts, setDrafts] = useState(false)
  const [loading, setLoading] = useState(false)
  const versions = ep.history ?? []
  const current = ep.currentVersion
  const items = drafts ? ep.drafts : versions

  async function view(id: string) {
    setLoading(true)
    try {
      const value = await send<ScriptPreview>('/command', { at, cmd: { op: 'draft', id } })
      setOpen(false)
      preview(value)
    } catch (err) {
      report(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <Button variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        <History data-icon="inline-start" />
        版本历史
      </Button>
      {open && (
        <Modal title="版本历史" style="zf-form" close={() => setOpen(false)}>
          <ToggleGroup
            type="single"
            aria-label="版本类型"
            className="zf:w-full"
            value={drafts ? 'drafts' : 'versions'}
            onValueChange={(v) => { if (v) setDrafts(v === 'drafts') }}
          >
            <ToggleGroupItem value="versions">剧本版本</ToggleGroupItem>
            <ToggleGroupItem value="drafts">AI 草稿{ep.drafts.length > 0 && ' · ' + ep.drafts.length}</ToggleGroupItem>
          </ToggleGroup>
          {!drafts && (
            <div className="zf-between zf:flex-wrap zf:rounded-lg zf:bg-muted zf:p-3">
              <strong>当前正文{ep.script && current && ' · V' + current.number + ' · ' + labels[current.source]}</strong>
              <small className="zf:truncate">{ep.name} · {ep.script.length} 字</small>
            </div>
          )}
          <div
            key={drafts ? 'drafts' : 'versions'}
            className="zf:grid zf:max-h-[52dvh] zf:min-w-0 zf:auto-rows-max zf:grid-cols-1 zf:overflow-y-auto zf:overscroll-contain zf:p-1"
          >
            {!items.length && (
              <p>{drafts ? '生成的剧本和拆解草稿会保存在这里。' : '暂无历史版本。手动编辑每 5 分钟合并为一个版本，替换正文前会自动留存原文。'}</p>
            )}
            {items.map((item) => (
              <Button
                key={item.id}
                variant="ghost"
                disabled={loading || disabled}
                className="zf:h-auto zf:justify-between zf:py-3 zf:text-left"
                onClick={() => view(item.id)}
              >
                <span className="zf:grid zf:min-w-0 zf:gap-1">
                  <strong>
                    {'number' in item
                      ? 'V' + item.number + ' · ' + labels[item.source]
                      : labels[item.mode] + (item.applied ? ' · 已采用' : '')}
                  </strong>
                  <small className="zf:truncate">
                    {new Date(item.created).toLocaleString('zh-CN')}
                    {'model' in item && ' · ' + item.model}
                  </small>
                </span>
                <ChevronRight data-icon="inline-end" />
              </Button>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
