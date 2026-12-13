/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Slider as SliderPrimitive } from 'radix-ui'

function Slider({
  className,
  defaultValue,
  'aria-label': label,
  value,
  min = 0,
  max = 100,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  const _values = React.useMemo(
    () => (Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [min, max]),
    [value, defaultValue, min, max],
  )

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        'zf:relative zf:flex zf:cursor-pointer zf:min-h-6 zf:w-full zf:touch-none zf:items-center',
        'zf:select-none zf:data-[disabled]:opacity-50 zf:data-[orientation=vertical]:h-full',
        'zf:data-[orientation=vertical]:min-h-44 zf:data-[orientation=vertical]:w-auto',
        'zf:data-[orientation=vertical]:flex-col',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          'zf:relative zf:grow zf:overflow-hidden zf:rounded-full zf:bg-muted zf:data-[orientation=horizontal]:h-1.5 zf:data-[orientation=horizontal]:w-full zf:data-[orientation=vertical]:h-full zf:data-[orientation=vertical]:w-1.5',
        )}
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className={cn(
            'zf:absolute zf:bg-primary zf:data-[orientation=horizontal]:h-full zf:data-[orientation=vertical]:w-full',
          )}
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          aria-label={label}
          className="zf:block zf:size-4 zf:shrink-0 zf:rounded-full zf:border zf:border-primary zf:bg-card zf:shadow-sm zf:ring-ring/50 zf:transition-[color,box-shadow] zf:hover:ring-4 zf:focus-visible:ring-4 zf:focus-visible:outline-hidden zf:disabled:pointer-events-none zf:disabled:opacity-50"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
