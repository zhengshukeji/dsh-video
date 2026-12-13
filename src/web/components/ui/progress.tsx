/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Progress as ProgressPrimitive } from 'radix-ui'

function Progress({ className, value, ...props }: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn(
        'zf:relative zf:h-1.5 zf:w-full zf:overflow-hidden zf:rounded-full zf:bg-primary/20',
        className,
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="zf:h-full zf:w-full zf:flex-1 zf:bg-primary zf:transition-all"
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
