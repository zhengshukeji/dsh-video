/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useRef, type ComponentProps } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { motions } from './button-motion'

type Props = ComponentProps<typeof Button> & { effect: keyof typeof motions }

export function BurstButton({ effect, className, onClick, children, ...props }: Props) {
  const parts = useRef<HTMLSpanElement>(null)
  const playing = useRef<Animation | undefined>(undefined)
  // 把飞出的碎片限制在工作区留白内，避免动画期间出现横向滚动条。
  const right = effect === 'energy' ? 88 : 32
  const layer = (
    <span
      aria-hidden="true"
      className="zf:pointer-events-none zf:absolute zf:overflow-clip"
      style={{ inset: `-104px -${right}px -80px -88px` }}
    >
      <span ref={parts} className="zf-burst-parts zf:absolute" style={{ inset: `104px ${right}px 80px 88px` }} />
    </span>
  )

  return (
    <span className={cn('zf:relative zf:grid zf:min-w-0 zf:[&:has(.zf-burst-parts:not(:empty))]:z-10', className)}>
      {effect === 'impact' && layer}
      <Button
        {...props}
        className="zf:relative zf:motion-safe:active:scale-[.96] zf:duration-75"
        onClick={(event) => {
          const stage = parts.current
          if (stage && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            playing.current?.cancel()
            stage.replaceChildren()
            playing.current = motions[effect](stage, event)
          }
          onClick?.(event)
        }}
      >
        {children}
      </Button>
      {effect !== 'impact' && layer}
    </span>
  )
}
