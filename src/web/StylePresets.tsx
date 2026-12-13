/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { Check, ChevronRight, Palette } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FieldTitle } from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import previews from './style-previews.webp?inline'

const backgroundImage = `url("${previews}")`

// 与预览图的两列四行一一对应。只写画面质感，人物和场景由项目决定。
const presets = [
  ['写实电影', '写实电影质感，低饱和色彩，冷暖光影对比，轮廓光勾勒主体，暗部保留细节，细腻胶片颗粒。'],
  ['真人短剧', '真人短剧风格，明亮柔和的自然光，通透暖色调，真实肤色和细微表情，主体清晰，背景轻微虚化。'],
  ['日系动漫', '日系二维动画，干净流畅的勾线，鲜明的赛璐璐明暗色块，细腻的手绘背景，光影层次清晰。'],
  ['国风水墨', '中国水墨画，宣纸肌理，干湿笔触交错，以浓淡墨色表现远近，疏密有致，留白处以少量朱红点睛。'],
  ['3D 动画', '风格化 3D 动画，圆润立体的造型，生动的表情，细腻的材质纹理，柔和的环境反光与通透的体积光。'],
  ['手绘插画', '手绘水粉插画，简洁的大色块，暖橙与青绿配色，保留不规则的笔触边缘、颜料叠色和纸张颗粒。'],
  ['赛博朋克', '赛博朋克科幻影像，深色基调，青蓝与品红霓虹交错，高反差轮廓光，金属反射与薄雾中的光晕。'],
  ['黏土动画', '黏土定格动画，手捏的圆润造型，哑光黏土表面可见细微指纹，微缩布景，柔和棚灯与自然投影。'],
]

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
