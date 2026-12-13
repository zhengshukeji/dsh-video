/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ComponentProps } from 'react'
import { Label } from 'radix-ui'
import { cn } from '@/lib/utils'

function FieldGroup({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="field-group" className={cn('zf:flex zf:w-full zf:flex-col zf:gap-5', className)} {...props} />
  )
}

function Field({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      role="group"
      data-slot="field"
      className={cn('zf:flex zf:w-full zf:flex-col zf:gap-2 zf:data-[invalid=true]:text-destructive', className)}
      {...props}
    />
  )
}

function FieldLabel({ className, ...props }: ComponentProps<typeof Label.Root>) {
  return <Label.Root data-slot="field-label" className={cn('zf:font-medium', className)} {...props} />
}

function FieldTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="field-label" className={cn('zf:text-[13px] zf:font-medium', className)} {...props} />
}

export { Field, FieldGroup, FieldLabel, FieldTitle }
