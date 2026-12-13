/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useContext } from 'react'
import { ArrowDown, ArrowUp, Copy, Ellipsis, Pencil, Trash2 } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { StudioPortal } from '@/components/ui/portal'
import { Modal } from './modal'

type Kind = '项目' | '资产' | '镜头'

export function ItemActions({
  kind,
  name,
  edit,
  copy,
  remove,
  moveUp,
  moveDown,
}: {
  kind: Kind
  name: string
  edit: () => void
  copy: () => void
  remove: () => void
  moveUp?: () => void
  moveDown?: () => void
}) {
  const portal = useContext(StudioPortal)
  return (
    <>
      <Button
        variant="ghost"
        size={kind === '镜头' ? 'sm' : 'icon-sm'}
        title={'编辑' + kind}
        aria-label={'编辑' + kind + '「' + name + '」'}
        onClick={edit}
      >
        <Pencil />
        {kind === '镜头' && '编辑'}
      </Button>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <Button variant="ghost" size="icon-sm" title="更多操作" aria-label={kind + '「' + name + '」的更多操作'}>
            <Ellipsis />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal container={portal}>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            collisionPadding={10}
            className="zf:grid zf:min-w-32 zf:rounded-lg zf:border zf:border-border zf:bg-popover zf:p-1 zf:shadow-md"
          >
            {moveUp && (
              <DropdownMenu.Item asChild onSelect={moveUp}>
                <Button variant="ghost" size="sm" className="zf:justify-start zf:data-highlighted:bg-accent">
                  <ArrowUp data-icon="inline-start" />
                  上移镜头
                </Button>
              </DropdownMenu.Item>
            )}
            {moveDown && (
              <DropdownMenu.Item asChild onSelect={moveDown}>
                <Button variant="ghost" size="sm" className="zf:justify-start zf:data-highlighted:bg-accent">
                  <ArrowDown data-icon="inline-start" />
                  下移镜头
                </Button>
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item asChild onSelect={copy}>
              <Button variant="ghost" size="sm" className="zf:justify-start zf:data-highlighted:bg-accent">
                <Copy data-icon="inline-start" />
                复制{kind}
              </Button>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild onSelect={remove}>
              <Button variant="danger-ghost" size="sm" className="zf:justify-start zf:data-highlighted:bg-destructive/10">
                <Trash2 data-icon="inline-start" />
                删除{kind}
              </Button>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  )
}

export function DeleteDialog({
  kind,
  name,
  busy,
  close,
  confirm,
}: {
  kind: Kind
  name: string
  busy: boolean
  close: () => void
  confirm: () => Promise<boolean>
}) {
  return (
    <Modal title={'删除' + kind} close={close}>
      <p>
        确定删除{kind}「{name}」吗？
        {kind === '项目'
          ? '整个项目会移到存储目录下的「已删除项目」文件夹，移回原目录即可恢复。'
          : '原始文件保留在项目目录。'}
      </p>
      <footer>
        <Button variant="outline" onClick={close}>
          取消
        </Button>
        <Button
          variant="destructive"
          disabled={busy}
          onClick={async () => {
            if (await confirm()) close()
          }}
        >
          确认删除
        </Button>
      </footer>
    </Modal>
  )
}
