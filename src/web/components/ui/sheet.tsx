/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ComponentProps } from 'react'
import { Dialog as SheetPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'
import { DialogPortal, DialogCloseButton } from './dialog'

const Sheet = SheetPrimitive.Root

function SheetContent({ className, children, ...props }: ComponentProps<typeof SheetPrimitive.Content>) {
  return (
    <DialogPortal>
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          'zf:fixed zf:inset-y-0 zf:right-0 zf:z-50 zf:h-full zf:w-[min(95vw,435px)]',
          'zf:flex zf:flex-col zf:gap-4 zf:overflow-y-auto zf:border-l zf:border-border zf:bg-card zf:p-6 zf:shadow-lg zf:outline-none',
          className,
        )}
        {...props}
      >
        {children}
        <DialogCloseButton />
      </SheetPrimitive.Content>
    </DialogPortal>
  )
}

function SheetTitle({ className, ...props }: ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn('zf:font-semibold zf:text-foreground', className)}
      {...props}
    />
  )
}

export { Sheet, SheetContent, SheetTitle }
