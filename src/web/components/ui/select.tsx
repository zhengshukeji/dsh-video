/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { StudioPortal } from './portal'
import * as React from 'react'
import { cn } from '@/lib/utils'
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'

function Select({ ...props }: React.ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />
}

const SelectGroup = SelectPrimitive.Group

function SelectValue({ ...props }: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />
}

function SelectTrigger({
  className,
  size = 'default',
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: 'sm' | 'default'
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        'zf:flex zf:min-w-0 zf:w-full zf:cursor-pointer zf:items-center zf:justify-between zf:gap-2',
        'zf:rounded-md zf:border zf:border-input zf:bg-background zf:text-foreground zf:px-3 zf:py-2',
        'zf:text-sm zf:whitespace-nowrap zf:transition-[color,box-shadow] zf:outline-none',
        'zf:focus-visible:border-ring zf:focus-visible:ring-2 zf:focus-visible:ring-ring/25',
        'zf:disabled:cursor-not-allowed zf:disabled:opacity-50 zf:aria-invalid:border-destructive',
        'zf:aria-invalid:ring-destructive/20 zf:data-[placeholder]:text-muted-foreground',
        'zf:data-[size=default]:h-9 zf:data-[size=sm]:h-8 zf:*:data-[slot=select-value]:truncate',
        "zf:[&_svg]:pointer-events-none zf:[&_svg]:shrink-0 zf:[&_svg:not([class*='size-'])]:size-4",
        "zf:[&_svg:not([class*='text-'])]:text-muted-foreground",
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="zf:size-4 zf:opacity-50" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  position = 'popper',
  align = 'start',
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal container={React.useContext(StudioPortal)}>
      <SelectPrimitive.Content
        data-slot="select-content"
        className={cn(
          'zf:relative zf:z-[60] zf:max-w-(--radix-select-content-available-width)',
          'zf:max-h-(--radix-select-content-available-height) zf:min-w-[8rem]',
          'zf:origin-(--radix-select-content-transform-origin) zf:overflow-x-hidden zf:overflow-y-auto',
          'zf:rounded-md zf:border zf:border-border zf:bg-popover zf:text-popover-foreground zf:shadow-md',
          position === 'popper' &&
            'zf:data-[side=bottom]:translate-y-1 zf:data-[side=left]:-translate-x-1 zf:data-[side=right]:translate-x-1 zf:data-[side=top]:-translate-y-1',
          className,
        )}
        position={position}
        align={align}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          className={cn(
            'zf:p-1',
            position === 'popper' && 'zf:w-full zf:min-w-[var(--radix-select-trigger-width)] zf:scroll-my-1',
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

function SelectItem({ className, children, ...props }: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        'zf:relative zf:flex zf:w-full zf:cursor-pointer zf:items-center zf:gap-2 zf:wrap-anywhere',
        'zf:rounded-sm zf:py-1.5 zf:pr-8 zf:pl-2 zf:text-sm zf:outline-hidden zf:select-none',
        'zf:focus:bg-accent zf:focus:text-accent-foreground zf:data-[disabled]:pointer-events-none',
        'zf:data-[disabled]:opacity-50 zf:[&_svg]:pointer-events-none zf:[&_svg]:shrink-0',
        "zf:[&_svg:not([class*='size-'])]:size-4 zf:[&_svg:not([class*='text-'])]:text-muted-foreground",
        'zf:*:[span]:last:flex zf:*:[span]:last:items-center zf:*:[span]:last:gap-2',
        className,
      )}
      {...props}
    >
      <span
        data-slot="select-item-indicator"
        className="zf:absolute zf:right-2 zf:flex zf:size-3.5 zf:items-center zf:justify-center"
      >
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="zf:size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn('zf:flex zf:cursor-default zf:items-center zf:justify-center zf:py-1', className)}
      {...props}
    >
      <ChevronUpIcon className="zf:size-4" />
    </SelectPrimitive.ScrollUpButton>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn('zf:flex zf:cursor-default zf:items-center zf:justify-center zf:py-1', className)}
      {...props}
    >
      <ChevronDownIcon className="zf:size-4" />
    </SelectPrimitive.ScrollDownButton>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectTrigger,
  SelectValue,
}
