/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react'
import { XIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { StudioPortal } from './portal'

const Dialog = DialogPrimitive.Root

function DialogPortal({ children }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return (
    <DialogPrimitive.Portal container={React.useContext(StudioPortal)}>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className="zf:fixed zf:inset-0 zf:z-50 zf:bg-overlay" />
      {children}
    </DialogPrimitive.Portal>
  )
}

function DialogCloseButton() {
  return (
    <DialogPrimitive.Close asChild>
      <Button
        data-slot="dialog-close"
        variant="ghost"
        size="icon-sm"
        className="zf:absolute zf:top-4 zf:right-4"
        aria-label="关闭"
      >
        <XIcon size={17} />
      </Button>
    </DialogPrimitive.Close>
  )
}

function DialogContent({ className, children, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPortal>
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          'zf:fixed zf:top-1/2 zf:left-1/2 zf:z-50 zf:-translate-x-1/2 zf:-translate-y-1/2',
          'zf:grid zf:grid-cols-1 zf:w-[min(92vw,480px)] zf:max-w-[95%] zf:max-h-[90dvh] zf:gap-4 zf:overflow-y-auto',
          'zf:rounded-xl zf:border zf:border-border zf:bg-card zf:p-6 zf:shadow-lg zf:outline-none',
          className,
        )}
        {...props}
      >
        {children}
        <DialogCloseButton />
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('zf:text-lg zf:font-semibold', className)}
      {...props}
    />
  )
}

export { Dialog, DialogCloseButton, DialogContent, DialogPortal, DialogTitle }
