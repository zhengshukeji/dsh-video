/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'zf:inline-flex zf:w-fit zf:shrink-0 zf:items-center zf:rounded zf:px-1.5 zf:py-0.5 zf:text-xs zf:font-medium zf:whitespace-nowrap zf:tabular-nums',
  {
    variants: {
      variant: {
        default: 'zf:bg-primary zf:text-primary-foreground',
        secondary: 'zf:bg-secondary zf:text-secondary-foreground',
        media: 'zf:bg-scrim zf:text-on-scrim',
        product: [
          'zf:h-[18px] zf:py-0 zf:pl-[5.5px] zf:pr-[4.5px] zf:rounded-[3px] zf:border zf:border-input',
          'zf:bg-foreground/4 zf:text-muted-foreground zf:text-[10px] zf:leading-none zf:tracking-[0.06em]',
        ],
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge }
