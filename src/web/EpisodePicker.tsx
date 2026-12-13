/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useContext, useState } from 'react'
import { Check, ChevronDown, Pencil, Plus } from 'lucide-react'
import { Popover } from 'radix-ui'
import { NameDialog } from '@/components/common/form'
import { Button } from '@/components/ui/button'
import { StudioPortal } from '@/components/ui/portal'
import { useWork } from '@/work'

export function EpisodePicker() {
  const { p, ep, busy, run, report } = useWork()
  const portal = useContext(StudioPortal)
  const [open, setOpen] = useState(false)
  const [dialog, show] = useState<{ id?: string; name: string }>()

  function add() {
    const used = new Set(p.episodes.map((e) => e.name))
    let index = p.episodes.length + 1
    while (used.has(`第 ${index} 集`)) index++
    setOpen(false)
    show({ name: `第 ${index} 集` })
  }

  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="zf:min-w-14 zf:max-w-[min(150px,25cqw)] zf:shrink zf:gap-1 zf:px-1 zf:data-[state=open]:bg-accent"
            aria-label={'切换分集，当前为' + ep.name}
            title={ep.name}
          >
            <span className="zf:truncate zf:font-normal">{ep.name}</span>
            <ChevronDown data-icon="inline-end" />
          </Button>
        </Popover.Trigger>
        <Popover.Portal container={portal}>
          <Popover.Content
            aria-label="分集"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            onCloseAutoFocus={(event) => {
              if (dialog) event.preventDefault()
            }}
            className="zf:flex zf:w-[min(260px,85vw)] zf:max-h-(--radix-popover-content-available-height) zf:flex-col zf:rounded-lg zf:border zf:border-border zf:bg-popover zf:p-1 zf:text-popover-foreground zf:shadow-md"
          >
            <div className="zf:max-h-72 zf:overflow-y-auto">
              {p.episodes.map(({ id, name }) => (
                <div key={id} className="zf:flex zf:items-center zf:gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="zf:min-w-0 zf:flex-1 zf:justify-start zf:aria-[current=true]:text-foreground"
                    aria-current={ep.id === id ? 'true' : undefined}
                    title={name}
                    onClick={() => {
                      setOpen(false)
                      if (ep.id !== id) void run({ op: 'open', project: p.id, episode: id })
                    }}
                  >
                    <Check data-icon="inline-start" className={ep.id === id ? undefined : 'zf:invisible'} />
                    <span className="zf:truncate">{name}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title="重命名分集"
                    aria-label={`重命名分集「${name}」`}
                    onClick={() => {
                      setOpen(false)
                      show({ id, name })
                    }}
                  >
                    <Pencil />
                  </Button>
                </div>
              ))}
            </div>
            <div className="zf:mt-1 zf:border-t zf:border-border zf:pt-1">
              <Button variant="ghost" size="sm" className="zf:w-full zf:justify-start" onClick={add}>
                <Plus data-icon="inline-start" />
                添加分集
              </Button>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {dialog && (
        <NameDialog
          title={dialog.id ? '重命名分集' : '添加分集'}
          label="分集名称"
          initial={dialog.name}
          note={dialog.id ? '修改名称不会影响剧本、分镜和已提交的任务。' : '所有分集共用资产库，各自保存剧本和分镜。'}
          action={dialog.id ? '保存' : '添加'}
          busy={busy}
          onSave={async (name) => {
            if (!dialog.id) return run({ op: 'episode', name })
            if (p.episodes.find((e) => e.id === dialog.id)?.name !== dialog.name) {
              report('分集名称已被修改，请关闭弹窗后重新编辑')
              return false
            }
            return name === dialog.name || run({ op: 'renameEpisode', id: dialog.id, name })
          }}
          close={() => show(undefined)}
        />
      )}
    </>
  )
}
