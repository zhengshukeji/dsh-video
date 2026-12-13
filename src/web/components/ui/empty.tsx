/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

function Empty({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty"
      className={cn(
        'zf:flex zf:flex-col zf:items-center zf:justify-center zf:gap-5 zf:px-5 zf:py-14 zf:text-center',
        className,
      )}
      {...props}
    />
  )
}

function EmptyHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-header"
      className={cn('zf:flex zf:max-w-sm zf:flex-col zf:items-center zf:gap-2', className)}
      {...props}
    />
  )
}

function EmptyTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="empty-title" className={cn('zf:text-base zf:font-medium', className)} {...props} />
}

function EmptyDescription({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-description"
      className={cn('zf:text-sm/relaxed zf:text-muted-foreground', className)}
      {...props}
    />
  )
}

export { Empty, EmptyHeader, EmptyTitle, EmptyDescription }
