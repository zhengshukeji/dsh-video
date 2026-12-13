/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { Popover } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StudioPortal } from '@/components/ui/portal'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export function CategoryFilter({
  options,
  value,
  onChange,
}: {
  options: string[]
  value: string
  onChange: (next: string) => void
}) {
  const portal = useContext(StudioPortal)
  const container = useRef<HTMLDivElement>(null)
  const measure = useRef<HTMLDivElement>(null)
  const [limit, setLimit] = useState(options.length)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  useLayoutEffect(() => {
    const box = container.current!
    const row = measure.current!
    function fit() {
      const widths = Array.from(row.children, (item) => item.getBoundingClientRect().width)
      const more = widths.pop()!
      const style = getComputedStyle(row)
      const gap = parseFloat(style.columnGap)
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
      const available = box.getBoundingClientRect().width
      const full = row.getBoundingClientRect().width
      if (full - more - gap <= available) {
        setLimit(options.length)
        setOpen(false)
        return
      }
      // 先给当前项和「更多」留位置，其余类别按原顺序填满单行。
      const selected = options.indexOf(value)
      let used = padding + widths[selected] + gap + more
      let count = 0
      for (; count < widths.length; count++) {
        if (count === selected) continue
        if (used + widths[count] + gap > available) break
        used += widths[count] + gap
      }
      setLimit(count)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    observer.observe(row)
    return () => observer.disconnect()
  }, [options, value])

  const visible = options.filter((name, i) => i < limit || name === value)
  const hidden = options.filter((name, i) => i >= limit && name !== value)
  const search = query.trim().toLowerCase()
  const results = search ? options.filter((name) => name.toLowerCase().includes(search)) : hidden
  function choose(next: string) {
    if (!next) return
    setOpen(false)
    if (next !== value) onChange(next)
  }
  const item = (name: string) => (
    <ToggleGroupItem key={name} value={name} title={name} className="zf:min-w-0 zf:flex-initial">
      <span className="zf:truncate">{name}</span>
    </ToggleGroupItem>
  )
  const moreButton = (
    <Button variant="ghost" size="sm" aria-label="更多类别">
      更多 <ChevronDown data-icon="inline-end" />
    </Button>
  )
  return (
    <div ref={container} className="zf:relative zf:min-w-0 zf:flex-[1_1_180px]">
      <div className="zf:invisible zf:absolute zf:inset-0 zf:overflow-hidden" inert aria-hidden>
        <ToggleGroup ref={measure} type="single" className="zf:w-max">
          {options.map(item)}
          {moreButton}
        </ToggleGroup>
      </div>
      <ToggleGroup type="single" aria-label="资产类别" className="zf:max-w-full" value={value} onValueChange={choose}>
        {visible.map(item)}
        {hidden.length > 0 && (
          <Popover.Root
            open={open}
            onOpenChange={(next) => {
              if (next) setQuery('')
              setOpen(next)
            }}
          >
            <Popover.Trigger asChild>{moreButton}</Popover.Trigger>
            <Popover.Portal container={portal}>
              <Popover.Content
                aria-label="更多资产类别"
                align="end"
                sideOffset={6}
                collisionPadding={12}
                className="zf:flex zf:w-[min(260px,85vw)] zf:max-h-(--radix-popover-content-available-height) zf:flex-col zf:gap-1 zf:rounded-lg zf:border zf:border-border zf:bg-popover zf:p-1.5 zf:text-popover-foreground zf:shadow-md"
              >
                <label className="zf-search zf-category-search">
                  <Search aria-hidden />
                  <Input
                    type="search"
                    aria-label="搜索类别"
                    placeholder="搜索类别"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (!event.nativeEvent.isComposing && event.key === 'Enter' && results.length) choose(results[0])
                    }}
                  />
                </label>
                <div className="zf:grid zf:max-h-64 zf:overflow-y-auto">
                  {results.map((name) => (
                    <Button
                      variant="ghost"
                      size="sm"
                      key={name}
                      className="zf:min-w-0 zf:justify-start"
                      onClick={() => choose(name)}
                    >
                      <span className="zf:truncate" title={name}>
                        {name}
                      </span>
                    </Button>
                  ))}
                  {!results.length && <small className="zf:p-3 zf:text-center">没有匹配的类别</small>}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </ToggleGroup>
    </div>
  )
}
