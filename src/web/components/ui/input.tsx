/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react'
import { cn } from '@/lib/utils'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'zf:h-9 zf:w-full zf:min-w-0 zf:rounded-md zf:border zf:border-input zf:bg-background',
        'zf:text-foreground zf:px-3 zf:py-1 zf:text-sm zf:transition-[color,box-shadow]',
        'zf:outline-none zf:selection:bg-primary zf:selection:text-primary-foreground zf:file:inline-flex',
        'zf:file:h-7 zf:file:border-0 zf:file:bg-transparent zf:file:text-sm zf:file:font-medium',
        'zf:file:text-foreground zf:placeholder:text-muted-foreground zf:disabled:pointer-events-none',
        'zf:disabled:cursor-not-allowed zf:disabled:opacity-50',
        'zf:focus-visible:border-ring zf:focus-visible:ring-2 zf:focus-visible:ring-ring/25',
        'zf:aria-invalid:border-destructive zf:aria-invalid:ring-destructive/20',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
