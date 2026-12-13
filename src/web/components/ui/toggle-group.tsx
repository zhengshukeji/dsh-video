/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ComponentProps } from 'react'
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

function ToggleGroup({
  className,
  variant = 'default',
  ...props
}: ComponentProps<typeof ToggleGroupPrimitive.Root> & {
  variant?: 'default' | 'frames'
}) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      className={cn(
        'zf:flex zf:w-fit zf:items-stretch zf:rounded-lg',
        variant === 'frames' ? 'zf:w-full zf:gap-2' : 'zf:gap-0.5 zf:bg-muted zf:p-0.75',
        className,
      )}
      {...props}
    />
  )
}

function ToggleGroupItem({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(
        'zf:flex zf:flex-1 zf:items-center zf:justify-center zf:gap-1.5 zf:rounded-md zf:px-3 zf:py-1.5',
        'zf:cursor-pointer zf:whitespace-nowrap zf:text-[13px] zf:font-medium zf:text-muted-foreground',
        'zf:hover:text-foreground zf:data-[state=on]:text-foreground zf:data-[state=on]:bg-card',
        'zf:data-[state=on]:shadow-sm zf:focus-visible:outline-2 zf:focus-visible:outline-ring',
        'zf:disabled:pointer-events-none zf:disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
