/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button } from '@/components/ui/button'
import { useWork } from '@/work'
import { active, missingShotAssets } from '../shared/studio.ts'
import type { Page } from './navigation.ts'

const labels: Record<Page, string> = {
  剧本: '剧本',
  资产库: '资产库',
  分镜: '分镜图',
  视频: '视频',
  成片: '成片',
}
const pages = Object.keys(labels) as Page[]

export function Workflow({ page }: { page: Page }) {
  const { p, ep, tab } = useWork()
  const count = ep.shots.length
  const missing = missingShotAssets(p.assets, ep.shots).length
  const images = ep.shots.filter((s) => s.image.selected).length
  const clips = ep.shots.filter((s) => s.video.selected).length
  const renders = p.tasks.filter((t) => t.episode === ep.id && t.kind === 'render')
  const rendering = renders.find(active)
  const progress: Record<Page, string> = {
    剧本: ep.script ? ep.script.length + ' 字' : '暂无剧本',
    资产库: missing ? '本集缺 ' + missing + ' 张图' : p.assets.length + ' 个资产',
    分镜: images + ' / ' + count + ' 张',
    视频: clips + ' / ' + count + ' 段',
    成片: rendering ? (rendering.state === 'queued' || rendering.state === 'running' ? '合成中' : '待处理')
      : renders.some((t) => t.state === 'done' && t.result) ? '已有成片' : count && count === clips ? '可合成' : '待合成',
  }
  return (
    <div className="zf-workflow">
      <nav aria-label="本集制作流程">
        {pages.map((name, index) => (
          <Button
            key={name}
            variant="ghost"
            size="auto"
            onClick={() => tab(name)}
            aria-current={page === name ? 'page' : undefined}
            title={`${index + 1} ${labels[name]}，${progress[name]}`}
          >
            <span>{index + 1}</span>{labels[name]}
          </Button>
        ))}
      </nav>
    </div>
  )
}
