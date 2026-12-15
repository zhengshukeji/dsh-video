/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Clapperboard, Download, Film, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Progress } from '@/components/ui/progress'
import { Choice } from '@/components/common/choice'
import { FileView, ResultFolder, Upload, When } from '@/components/common/media'
import { panel } from '@/components/common/layout'
import { cn } from '@/lib/utils'
import { useWork } from '@/work'
import { active, mediaUrl } from '../shared/studio.ts'

const volume = z.number().min(0).max(100)
const renderSchema = z.object({ music: z.string(), original: volume, background: volume })

export function FilmPage() {
  const { p, ep, snapshot, busy, run, tasks } = useWork()
  const { control, handleSubmit, setValue, formState: { isSubmitting } } = useForm({
    resolver: zodResolver(renderSchema),
    defaultValues: { music: '', original: 100, background: 20 },
  })
  const music = useWatch({ control, name: 'music' })
  const renders = snapshot.jobs.filter((job) =>
    job.project === p.id && job.episode === ep.id && job.kind === 'render',
  )
  const pending = renders.find(active)
  const running = pending?.state === 'running' || pending?.state === 'queued'
  const failed = !pending && renders[0]?.state === 'failed' ? renders[0] : undefined
  const versions = renders.filter((job) => job.state === 'done' && job.result)
  // 新成片生成后自动显示最新版本，合成期间仍可播放此前的成片。
  const [selection, select] = useState<{ latest: string; id: string }>()
  const latest = versions[0]
  const current = selection && selection.latest === latest?.id
    ? versions.find((v) => v.id === selection.id) ?? latest
    : latest
  const count = ep.shots.length
  const missing = ep.shots.flatMap((shot, index) => shot.video.selected ? [] : [index + 1])
  const ready = count > 0 && !missing.length
  const message = pending?.state === 'queued' ? '等待合成' : running ? '正在合成' : '合成任务待处理'
  const placeholder = !count ? '本集还没有镜头' : ready ? '合成后可在这里播放完整视频' : `还缺 ${missing.length} 段视频`

  return (
    <div className="zf-movie">
      <div className="zf-bar">
        <h1 className="zf:truncate">成片 <small title={ep.name}>{ep.name}</small></h1>
        {(count > 0 || ep.script || p.assets.length > 0) && (
          <Button
            variant="outline"
            title="导出本集剧本、分镜和项目资产"
            disabled={busy}
            onClick={() => run({ op: 'publish', input: { kind: 'export' } })}
          >
            <Download data-icon="inline-start" />
            导出素材
          </Button>
        )}
      </div>

      <div className="zf-movie-layout">
        <section className="zf:min-w-0" aria-label="成片预览">
          <div className="zf-movie-screen">
            {current?.result ? (
              <FileView kind="video" file={current.result} full name={ep.name + '成片'} />
            ) : (
              <div>
                {running ? <LoaderCircle className="zf:motion-safe:animate-spin" /> : <Clapperboard />}
                <strong>{pending ? message : '成片预览'}</strong>
                <span>{pending ? '合成完成后会在这里显示' : placeholder}</span>
              </div>
            )}
          </div>
          {current && (
            <div className="zf-bar zf:mt-3">
              <div className="zf-row">
                {versions.length > 1 ? (
                  <Choice
                    label="选择成片版本"
                    className="zf:w-auto"
                    value={current.id}
                    onValueChange={(id) => select({ latest: latest.id, id })}
                    options={versions.map((v, i) => ({
                      value: v.id,
                      label: `成片 V${versions.length - i}${i === 0 ? ' · 最新' : ''}`,
                    }))}
                  />
                ) : <strong>成片 V1</strong>}
                <small><When time={current.created} /></small>
              </div>
              <ResultFolder key={current.id} job={current} />
            </div>
          )}
        </section>

        <form
          className={cn(panel, 'zf-movie-settings')}
          noValidate
          onSubmit={handleSubmit(async (values) => {
            if (!ready || pending) return
            await run({ op: 'publish', input: { kind: 'render', ...values } })
          })}
        >
          <div className="zf:grid zf:gap-1">
            <h2>合成设置</h2>
            <small>{count} 个镜头 · {p.ratio} · MP4</small>
          </div>
          <div className="zf:grid zf:min-w-0 zf:gap-2">
            <div className="zf-between">
              <strong>背景音乐</strong>
              <Upload kind="audio" title="导入音乐" done={(file) => setValue('music', file)} />
            </div>
            <Controller
              name="music"
              control={control}
              render={({ field }) => (
                <Choice
                  label="背景音乐"
                  value={field.value || 'none'}
                  onValueChange={(file) => field.onChange(file === 'none' ? '' : file)}
                  options={[
                    { value: 'none', label: '不添加背景音乐' },
                    ...p.music.map((m) => ({ value: m.file, label: m.name })),
                  ]}
                />
              )}
            />
            {music && <audio controls src={mediaUrl(snapshot.workspace, p.id, music)} />}
          </div>
          {(['original', 'background'] as const).map((name) => {
            if (name === 'background' && !music) return null
            const label = name === 'original' ? '原声音量' : '背景音量'
            return (
              <Controller
                key={name}
                name={name}
                control={control}
                render={({ field }) => (
                  <div className="zf:grid zf:gap-3">
                    <div className="zf-between">
                      <strong>{label}</strong>
                      <small className="zf:tabular-nums">{field.value}%</small>
                    </div>
                    <Slider
                      aria-label={label}
                      value={[field.value]}
                      onValueChange={([level]) => field.onChange(level)}
                    />
                  </div>
                )}
              />
            )
          })}
          <small>
            {latest ? '调整镜头或音量后需重新合成，原版本会保留。' : '按镜头顺序和视频实际时长合成。'}
            {music && '背景音乐会自动循环或截短。'}
          </small>
          <div className="zf:grid zf:gap-3" role="status">
            {pending ? (
              <>
                <div className="zf-between">
                  <strong>{message}{pending.progress !== undefined && ` ${pending.progress}%`}</strong>
                  <Button variant="link" size="auto" onClick={tasks}>查看任务</Button>
                </div>
                {running && <Progress value={pending.progress} aria-label="合成进度" />}
              </>
            ) : failed && <p className="zf-fail">上次合成失败。{failed.message}</p>}
            {!ready && (
              <p className="zf:text-[13px]">
                {count ? `镜头 ${missing.slice(0, 8).join('、')}${missing.length > 8 ? ' 等' : ''} 缺少视频，补齐后即可合成。` : '本集有镜头视频后即可合成。'}
              </p>
            )}
            <Button type="submit" size="lg" disabled={busy || isSubmitting || !!pending || !ready}>
              <Film data-icon="inline-start" />
              {pending ? message : latest ? '重新合成' : '一键成片'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
