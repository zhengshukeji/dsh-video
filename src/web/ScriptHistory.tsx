/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { ChevronRight, History } from 'lucide-react'
import { Modal } from '@/components/common/modal'
import { Button } from '@/components/ui/button'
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

export function ScriptHistory({ disabled, preview, breakdowns = false }: {
  breakdowns?: boolean
  disabled: boolean
  preview: (value: ScriptPreview) => void
}) {
  const { ep, at, send, report } = useWork()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const current = ep.currentVersion
  const title = breakdowns ? '拆解记录' : '版本历史'
  // 旧项目和创作冲突中保留下来的剧本也能在版本历史里找回。
  const records = ep.drafts.filter((item) => breakdowns ? item.mode === 'split' : item.mode !== 'split')
  if (breakdowns && !records.length) return null
  const items = open && !breakdowns
    ? [...(ep.history ?? []), ...records].sort((a, b) => b.created - a.created)
    : records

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
      <Button
        variant={breakdowns ? 'link' : 'outline'}
        size={breakdowns ? 'auto' : 'default'}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {!breakdowns && <History data-icon="inline-start" />}
        {title}
      </Button>
      {open && (
        <Modal title={title} style="zf-form" close={() => setOpen(false)}>
          {!breakdowns && (
            <div className="zf-between zf:flex-wrap zf:rounded-lg zf:bg-muted zf:p-3">
              <strong>当前正文{ep.script && current && ' · V' + current.number + ' · ' + labels[current.source]}</strong>
              <small className="zf:truncate">{ep.name} · {ep.script.length} 字</small>
            </div>
          )}
          <div className="zf:grid zf:max-h-[52dvh] zf:min-w-0 zf:auto-rows-max zf:grid-cols-1 zf:overflow-y-auto zf:overscroll-contain zf:p-1">
            {!items.length && (
              <p>暂无历史版本。手动编辑每 5 分钟合并为一个版本，替换正文前会自动留存原文。</p>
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
                      : item.mode === 'split'
                        ? item.applied ? '已追加分镜' : '待确认'
                        : labels[item.mode]}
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
