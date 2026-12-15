/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { Check, ChevronRight, Palette } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FieldTitle } from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { presets } from '../shared/styles.ts'
import previews from './style-previews.webp?inline'

const backgroundImage = `url("${previews}")`

function presetIndex(value: string) {
  return presets.findIndex(([, prompt]) => prompt === value.trim())
}

function StyleImage({ index }: { index: number }) {
  return (
    <span
      aria-hidden
      className="zf:absolute zf:inset-0 zf:scale-105"
      style={{
        backgroundImage,
        backgroundSize: '200% 400%',
        backgroundPosition: `${(index % 2) * 100}% ${Math.floor(index / 2) * 100 / 3}%`,
      }}
    />
  )
}

export function StyleButton({ value, open }: { value: string; open: () => void }) {
  const index = presetIndex(value)
  const label = presets[index]?.[0] ?? (value.trim() ? '自定义' : '选择画面风格')
  return (
    <Button
      type="button"
      variant="outline"
      className="zf:h-11 zf:w-full zf:justify-start zf:gap-2.5 zf:pl-1.5 zf:pr-3"
      aria-label={'画面风格，' + label + '，全项目生效'}
      aria-haspopup="dialog"
      onClick={open}
    >
      <span className="zf:relative zf:grid zf:h-7.5 zf:w-10 zf:shrink-0 zf:place-items-center zf:overflow-hidden zf:rounded-sm zf:bg-muted">
        {index >= 0 ? <StyleImage index={index} /> : <Palette aria-hidden />}
      </span>
      {label}
      <ChevronRight className="zf:ml-auto zf:text-muted-foreground" aria-hidden />
    </Button>
  )
}

export function StylePresets({ value, onChange, label = '全局画面风格' }: {
  value: string
  onChange: (style: string) => void
  label?: string
}) {
  const [custom, setCustom] = useState('')
  const selected = presets[presetIndex(value)]?.[0]
  function choose(name: string) {
    if (!selected) setCustom(value)
    onChange(presets.find(([label]) => label === name)?.[1] ?? custom)
  }
  return (
    <>
      <div className="zf-between">
        <FieldTitle>{label}</FieldTitle>
        {selected ? (
          <Button variant="link" size="auto" className="zf:text-xs" onClick={() => choose('')}>
            {custom ? '恢复自定义' : '取消预设'}
          </Button>
        ) : (
          <small>{value.trim() ? '自定义' : '可选'}</small>
        )}
      </div>
      <ToggleGroup
        type="single"
        aria-label="画面风格预设"
        value={selected ?? ''}
        onValueChange={choose}
        className="zf-style-presets zf:grid zf:w-full zf:grid-cols-4 zf:gap-2 zf:bg-transparent zf:p-0 zf:@max-[360px]:grid-cols-2"
      >
        {presets.map(([name], index) => (
          <ToggleGroupItem key={name} value={name} type="button">
            <span className="zf:relative zf:aspect-[4/3] zf:w-full zf:overflow-hidden zf:rounded-sm" aria-hidden>
              <StyleImage index={index} />
              {selected === name && (
                <span className="zf:absolute zf:top-1 zf:right-1 zf:grid zf:size-5 zf:place-items-center zf:rounded-full zf:bg-primary zf:text-primary-foreground">
                  <Check />
                </span>
              )}
            </span>
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </>
  )
}
