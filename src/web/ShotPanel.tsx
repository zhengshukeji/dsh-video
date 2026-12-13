/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight, History, ImageIcon, ImagePlus, ListChecks, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { FileView, Upload } from '@/components/common/media'
import { panel } from '@/components/common/layout'
import { cn } from '@/lib/utils'
import { useWork } from '@/work'
import type { Media } from '../shared/studio.ts'
import { useMedia, type MediaActions } from './Generation.tsx'

type Props = MediaActions & {
  index: number
  kind: Media
  setKind: (kind: Media) => void
  focusShot: (id: string) => void
  actions: ReactNode
}

export function ShotPanel({ index, kind, setKind, focusShot, actions, ...media }: Props) {
  const { ep } = useWork()
  const shot = ep.shots[index]
  const { title, action, task, reel, version, openVersions, onGenerate } = useMedia(shot, kind, media)
  const Icon = kind === 'image' ? ImageIcon : Video
  const GenerateIcon = task ? ListChecks : kind === 'image' ? ImagePlus : Video
  const number = String(index + 1).padStart(2, '0')
  return (
    <aside className={cn(panel, 'zf-shot-panel')} aria-label="当前镜头">
      <div className="zf-between">
        <h2 aria-live="polite">
          镜头 {number}
          <small>{shot.seconds} 秒</small>
        </h2>
        <div className="zf:flex zf:items-center">
          {reel.versions.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              title={title + '历史版本'}
              onClick={openVersions}
            >
              <History />
              <span className="zf-version-label">历史版本</span>
              <span className="zf-version-count">V{version}/{reel.versions.length}</span>
            </Button>
          )}
          {actions}
        </div>
      </div>
      <ToggleGroup
        type="single"
        className="zf:w-full"
        aria-label="预览类型"
        value={kind}
        onValueChange={(value) => {
          if (value === 'image' || value === 'video') setKind(value)
        }}
      >
        <ToggleGroupItem value="image"><ImageIcon aria-hidden />分镜图</ToggleGroupItem>
        <ToggleGroupItem value="video"><Video aria-hidden />视频</ToggleGroupItem>
      </ToggleGroup>
      <div className="zf-shot-preview">
        {!reel.selected ? (
          <div className="zf:flex zf:flex-col zf:items-center zf:gap-3 zf:text-muted-foreground zf:text-[13px]">
            <Icon aria-hidden />
            {task?.state === 'running' || task?.state === 'queued' ? action : '暂无' + title}
          </div>
        ) : kind === 'image' ? (
          <Button variant="ghost" size="auto" title="查看分镜图和历史版本" onClick={openVersions}>
            <FileView file={reel.selected} name="分镜图" kind="image" full />
          </Button>
        ) : (
          <FileView key={shot.id} file={reel.selected} name="镜头视频" kind="video" full />
        )}
      </div>
      <div className="zf-shot-controls">
        <div className="zf:flex zf:items-center zf:gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            title="上一个镜头"
            disabled={index === 0}
            onClick={() => focusShot(ep.shots[index - 1].id)}
          >
            <ChevronLeft />
          </Button>
          <small className="zf:tabular-nums">{index + 1} / {ep.shots.length}</small>
          <Button
            variant="ghost"
            size="icon-sm"
            title="下一个镜头"
            disabled={index === ep.shots.length - 1}
            onClick={() => focusShot(ep.shots[index + 1].id)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="zf-row zf:justify-end">
          <Upload
            key={shot.id + kind}
            id={shot.id}
            kind={kind}
            title={kind === 'image' ? '导入图片' : '导入视频'}
          />
          <Button onClick={onGenerate}>
            <GenerateIcon data-icon="inline-start" />
            {task ? '查看任务' : action}
          </Button>
        </div>
      </div>
    </aside>
  )
}
