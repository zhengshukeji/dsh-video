/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, type ReactNode } from 'react'
import { useWork } from '@/work'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'

export function Modal({
  title,
  close,
  children,
  style = '',
  drawer = false,
}: {
  title: ReactNode
  close: () => void
  children: ReactNode
  style?: string
  drawer?: boolean
}) {
  const { error } = useWork()
  const [trigger] = useState(() => document.activeElement)
  const Root = drawer ? Sheet : Dialog
  const Content = drawer ? SheetContent : DialogContent
  const Title = drawer ? SheetTitle : DialogTitle
  return (
    <Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Content
        className={cn('zf-modal zf:flex zf:flex-col zf:overflow-hidden', style)}
        aria-describedby={undefined}
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (trigger instanceof HTMLElement && document.activeElement === document.body) trigger.focus()
        }}
      >
        <Title className="zf:shrink-0">{title}</Title>
        <div className="zf-modal-body">
          {error && (
            <div role="alert" className="zf-fail">
              {error}
            </div>
          )}
          {children}
        </div>
      </Content>
    </Root>
  )
}
