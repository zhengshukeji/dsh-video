/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, type ReactNode } from 'react'
import { useWork } from '@/work'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

export function Modal({
  title,
  close,
  children,
  style = '',
}: {
  title: ReactNode
  close: () => void
  children: ReactNode
  style?: string
}) {
  const { error, registerModal } = useWork()
  const [trigger] = useState(() => document.activeElement)
  useEffect(registerModal, [registerModal])
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        className={cn('zf-modal zf:flex zf:flex-col zf:overflow-hidden', style)}
        aria-describedby={undefined}
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (trigger instanceof HTMLElement && document.activeElement === document.body) trigger.focus()
        }}
      >
        <DialogTitle className="zf:shrink-0">{title}</DialogTitle>
        <div className="zf-modal-body">
          {error && (
            <div role="alert" className="zf-fail">
              {error}
            </div>
          )}
          {children}
        </div>
      </DialogContent>
    </Dialog>
  )
}
