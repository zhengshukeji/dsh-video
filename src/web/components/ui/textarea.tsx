/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react'
import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'zf:flex zf:resize-y zf:min-h-16 zf:w-full zf:rounded-md zf:border zf:border-input zf:bg-background',
        'zf:text-foreground zf:px-3 zf:py-2 zf:text-sm zf:transition-[color,box-shadow]',
        'zf:outline-none zf:placeholder:text-muted-foreground zf:focus-visible:border-ring',
        'zf:focus-visible:ring-2 zf:focus-visible:ring-ring/25 zf:disabled:cursor-not-allowed',
        'zf:disabled:opacity-50 zf:aria-invalid:border-destructive zf:aria-invalid:ring-destructive/20',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
