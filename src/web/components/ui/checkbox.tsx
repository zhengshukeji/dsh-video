/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react'
import { cn } from '@/lib/utils'
import { CheckIcon, MinusIcon } from 'lucide-react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'zf:peer zf:cursor-pointer zf:size-4 zf:p-0 zf:bg-background zf:shrink-0 zf:rounded-[4px] zf:border',
        'zf:border-input zf:transition-shadow zf:outline-none zf:focus-visible:border-ring',
        'zf:focus-visible:ring-2 zf:focus-visible:ring-ring/25 zf:disabled:cursor-not-allowed',
        'zf:disabled:opacity-50 zf:aria-invalid:border-destructive zf:aria-invalid:ring-destructive/20',
        'zf:data-[state=indeterminate]:border-primary zf:data-[state=indeterminate]:text-primary',
        'zf:data-[state=checked]:border-primary zf:data-[state=checked]:bg-primary',
        'zf:data-[state=checked]:text-primary-foreground',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="zf:grid zf:place-content-center zf:text-current zf:transition-none"
      >
        {props.checked === 'indeterminate' ? (
          <MinusIcon className="zf:size-3.5" />
        ) : (
          <CheckIcon className="zf:size-3.5" />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
