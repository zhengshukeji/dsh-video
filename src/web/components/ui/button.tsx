/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { Slot } from 'radix-ui'

const buttonVariants = cva(
  [
    'zf:inline-flex zf:cursor-pointer zf:select-none zf:shrink-0 zf:items-center zf:justify-center',
    'zf:gap-1.5 zf:rounded-md zf:text-sm zf:font-medium zf:whitespace-nowrap zf:transition-all',
    'zf:outline-none zf:focus-visible:border-ring zf:focus-visible:ring-2',
    'zf:focus-visible:ring-ring/25 zf:disabled:pointer-events-none zf:disabled:opacity-50',
    'zf:aria-invalid:border-destructive zf:aria-invalid:ring-destructive/20',
    'zf:[&_svg]:pointer-events-none zf:[&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        default: 'zf:bg-primary zf:text-primary-foreground zf:hover:bg-primary/90',
        destructive:
          'zf:bg-destructive/15 zf:text-destructive zf:hover:bg-destructive/25 zf:focus-visible:ring-destructive/20',
        outline:
          'zf:border zf:border-input zf:bg-card zf:text-foreground zf:hover:bg-accent zf:hover:text-accent-foreground',
        secondary: 'zf:bg-secondary zf:text-secondary-foreground zf:hover:bg-secondary/80',
        'danger-ghost':
          'zf:bg-transparent zf:text-muted-foreground zf:hover:text-destructive zf:hover:bg-destructive/15',
        ghost: 'zf:bg-transparent zf:text-muted-foreground zf:hover:bg-accent zf:hover:text-accent-foreground',
        link: 'zf:text-primary zf:underline-offset-4 zf:hover:underline',
      },
      size: {
        default: 'zf:h-9 zf:px-3.5 zf:py-2',
        auto: 'zf:h-auto zf:p-0',
        xs: "zf:h-6 zf:gap-1 zf:rounded-md zf:px-2 zf:text-xs zf:has-[>svg]:px-1.5 zf:[&_svg:not([class*='size-'])]:size-3",
        sm: 'zf:h-8 zf:gap-1.5 zf:rounded-md zf:px-2.5 zf:text-[13px]',
        lg: 'zf:h-10 zf:rounded-md zf:px-6 zf:has-[>svg]:px-4',
        icon: 'zf:size-9',
        'icon-xs': "zf:size-6 zf:rounded-md zf:[&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'zf:size-8',
        'icon-lg': 'zf:size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : 'button'

  return (
    <Comp
      type={asChild ? undefined : 'button'}
      aria-label={props.title}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
