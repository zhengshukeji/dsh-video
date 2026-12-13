/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { History as HistoryIcon, TriangleAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FieldGroup } from '@/components/ui/field'
import { TextField, modelFields, duration } from '@/components/common/form'
import { Slider } from '@/components/ui/slider'
import type { Asset, Media, Shot } from '../shared/studio.ts'
import { active, mediaUrl } from '../shared/studio.ts'
import { useWork } from '@/work'
import { Modal } from '@/components/common/modal'
import { Choice, ModelSelect } from '@/components/common/choice'
import { FileView, Upload, VersionInfo } from '@/components/common/media'

const modelLabels = { video: '视频模型', edit: '参考图编辑模型', image: '文生图模型' }
type Entry = Asset | Shot
export type Preview = { kind: Media; id: string }
export type Batch = { kind: Media; ids: string[]; skipped?: number }
export function versions(item: Entry, kind: Media) {
  return kind === 'video' && 'video' in item ? item.video : item.image
}
export type MediaActions = {
  open: (v: Preview) => void
  generate: (b: Batch) => void
}

export function useMedia(entry: Entry, kind: Media, { open, generate }: MediaActions) {
  const { p, tasks } = useWork()
  const reel = versions(entry, kind)
  const task = p.tasks.find((job) => job.item === entry.id && job.kind === kind && active(job))
  const title = kind === 'video' ? '视频' : 'kind' in entry ? '图片' : '分镜图'
  const action = task
    ? task.state === 'running' ? '生成中' : task.state === 'queued' ? '排队中' : '查看任务'
    : reel.selected ? '重新生成' : '生成' + title
  const version = reel.versions.length - reel.versions.findIndex((v) => v.file === reel.selected)
  return {
    title, action, task, reel, version,
    openVersions: () => open({ kind, id: entry.id }),
    onGenerate: () => (task ? tasks() : generate({ kind, ids: [entry.id] })),
  }
}

export function AssetTile({ entry, ...actions }: { entry: Asset } & MediaActions) {
  const { reel, task, action, version, openVersions, onGenerate } = useMedia(entry, 'image', actions)
  return (
    <div className="zf-tile zf:flex zf:min-w-0 zf:grow zf:flex-col zf:gap-1.5">
      {reel.selected ? (
        <Button variant="outline" size="auto" className="zf-frame" aria-label="查看图片" onClick={openVersions}>
          <FileView file={reel.selected} name="图片" kind="image" />
          <Badge variant="media">V{version} / {reel.versions.length}</Badge>
        </Button>
      ) : (
        <Upload frame id={entry.id} kind="image" title="导入图片" />
      )}
      <div className="zf:flex zf:grow zf:flex-col zf:gap-1 zf:py-1.5">
        <strong className="zf-name zf:truncate" title={entry.name}>{entry.name}</strong>
        <p className="zf:line-clamp-2 zf:text-[13px]">{entry.description || entry.prompt || '尚未填写描述'}</p>
      </div>
      <div className="zf-row">
        {reel.versions.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="zf-history-button"
            title="图片历史版本"
            onClick={openVersions}
          >
            <HistoryIcon data-icon="inline-start" />
            <span>历史版本</span>
          </Button>
        )}
        <Button
          variant="outline"
          className="zf:ml-auto"
          size="sm"
          title={task ? '查看任务' : undefined}
          onClick={onGenerate}
        >
          {action}
        </Button>
      </div>
    </div>
  )
}

export function History({ input, close }: { input: Preview; close: () => void }) {
  const { p, ep, run, busy } = useWork()
  const { kind, id } = input
  const target = p.assets.find((a) => a.id === id) ?? ep.shots.find((s) => s.id === id)
  const r = target && versions(target, kind)
  const [file, choose] = useState(r?.selected)
  const [deleting, confirm] = useState<string>()
  const current = r?.versions.find((v) => v.file === file) ?? r?.versions[0]
  return (
    <Modal title={kind === 'image' ? '图片版本' : '视频版本'} close={close} style="zf-wide">
      {current && r ? (
        <>
          <div className="zf-preview zf:flex zf:justify-center zf:rounded-lg zf:bg-preview">
            <FileView file={current.file} name="当前预览" kind={kind} full />
          </div>
          <div className="zf-strip">
            {r.versions.map((v, i) => (
              <Button
                variant="outline"
                size="sm"
                key={v.file}
                aria-pressed={current.file === v.file}
                onClick={() => {
                  choose(v.file)
                  confirm(undefined)
                }}
              >
                V{r.versions.length - i} {r.selected === v.file ? '· 已采用' : ''}
              </Button>
            ))}
          </div>
          <VersionInfo value={current} />
        </>
      ) : (
        <p>导入本地文件，或返回工作台生成第一个版本。</p>
      )}
      <footer>
        <Upload id={id} kind={kind} title="导入新版本" done={choose} />
        {current && (
          <>
            {deleting === current.file ? (
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  if (await run({ op: 'discard', id, kind, file: current.file })) {
                    choose(undefined)
                    confirm(undefined)
                  }
                }}
              >
                确认删除此版本
              </Button>
            ) : (
              <Button variant="outline" onClick={() => confirm(current.file)}>
                删除
              </Button>
            )}
            <Button
              disabled={busy || current.file === r?.selected}
              onClick={async () => {
                if (await run({ op: 'version', id, kind, file: current.file })) close()
              }}
            >
              采用此版本
            </Button>
          </>
        )}
      </footer>
    </Modal>
  )
}

const outputSizes = {
  image: [
    ['16:9', '1536x864'],
    ['9:16', '864x1536'],
    ['1:1', '1024x1024'],
    ['3:2', '1536x1024'],
    ['2:3', '1024x1536'],
  ],
  video: [
    ['16:9', '1280x720'],
    ['9:16', '720x1280'],
    ['16:9', '1920x1080'],
    ['9:16', '1080x1920'],
    ['1:1', '720x720'],
  ],
}

const generationSchema = z
  .object({
    reference: z.enum(['auto', 'yes', 'no']),
    models: modelFields,
    seconds: z.union([z.literal(''), z.string().transform(Number).pipe(duration)]),
    size: z.string(),
    customSize: z.string().trim().transform((s) => s.replace(/\s*[xX×]\s*/, 'x')),
    quality: z.enum(['', 'high', 'medium', 'low']),
  })
  .refine(({ size, customSize }) => size !== 'custom' || /^[1-9]\d{1,4}x[1-9]\d{1,4}$/.test(customSize), {
    path: ['customSize'],
    message: '请输入宽 × 高，例如 1280 × 720',
  })

export function Generator({ batch, close, editShot, selectMissingFrames }: {
  batch: Batch
  close: () => void
  editShot: (shot: Shot) => void
  selectMissingFrames?: (ids: string[]) => void
}) {
  const { at, p, ep, models, run, modelError, busy, tasks, snapshot, tab } = useWork()
  const { kind, ids, skipped = 0 } = batch
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof generationSchema>, unknown, z.output<typeof generationSchema>>({
    resolver: zodResolver(generationSchema),
    defaultValues: { reference: 'auto', models: p.models, seconds: '', size: 'default', customSize: '', quality: '' },
  })
  const [auto, selected, seconds, size] = useWatch({
    control,
    name: ['reference', 'models', 'seconds', 'size'],
  })
  const targets = [...p.assets, ...ep.shots].filter((item) => ids.includes(item.id))
  const shots = ep.shots.filter((s) => ids.includes(s.id))
  const video = kind === 'video'
  const multiple = targets.length > 1
  const hasVersions = targets.some((item) => versions(item, kind).versions.length > 0)
  const hasFrames = shots.some((s) => s.image.selected)
  const withImages = new Set(p.assets.filter((a) => a.image.selected).map((a) => a.id))
  const usesAsset = (item: Entry) =>
    'kind' in item ? !!item.image.selected : item.assets.some((id) => withImages.has(id))
  const hasAssets = !video && targets.some(usesAsset)
  const needsEdit = (item: Entry) =>
    auto !== 'no' && (usesAsset(item) || (auto === 'yes' && !!item.image.selected))
  const edit = !video && targets.some(needsEdit)
  const image = !video && targets.some((t) => !needsEdit(t))
  const modes = (['image', 'edit', 'video'] as const).filter((m) => ({ image, edit, video })[m])
  const get = (key: (typeof modes)[number]) => selected[key] || models[key][0] || ''
  const valid = modes.every((m) => models[m].includes(get(m)))
  const title = video ? '生成视频' : shots.length ? '生成分镜图' : '生成图片'
  const pending = new Set(p.tasks.filter((t) => t.kind === kind && active(t)).map((t) => t.item))
  const conflicts = targets.filter((item) => pending.has(item.id))
  if (conflicts.length) {
    const names = conflicts.map((item) => 'name' in item ? item.name : '镜头 ' + (ep.shots.indexOf(item) + 1))
    return (
      <Modal title={title} close={close}>
        <p>{names.join('、')} 已有未完成的{video ? '视频' : '图片'}任务。可以取消勾选这些项，或等任务结束后再生成。</p>
        <footer>
          <Button variant="outline" onClick={close}>返回调整</Button>
          <Button onClick={() => {
            close()
            tasks()
          }}>查看任务</Button>
        </footer>
      </Modal>
    )
  }
  const missing = shots.filter((s) => !s.description && !s.prompt && !(video && s.motion))
  if (missing.length) {
    return (
      <Modal title={title} close={close}>
        <p>
          镜头 {missing.map((s) => ep.shots.indexOf(s) + 1).join('、')} 缺少画面描述。
          请先填写镜头描述或{video ? '视频' : '分镜图'}提示词。
        </p>
        <footer>
          <Button variant="outline" onClick={close}>取消</Button>
          <Button onClick={() => editShot(missing[0])}>编辑镜头 {ep.shots.indexOf(missing[0]) + 1}</Button>
        </footer>
      </Modal>
    )
  }
  const linked = new Set(shots.flatMap((s) => s.assets))
  const missingRefs = video
    ? shots.filter((s) => !s.image.selected)
    : p.assets.filter((a) => linked.has(a.id) && !a.image.selected)
  const names = missingRefs.slice(0, 4).map((item) =>
    'name' in item ? item.name : '镜头 ' + String(ep.shots.indexOf(item) + 1).padStart(2, '0'),
  )
  return (
    <Modal title={title} close={close}>
      {auto !== 'no' && missingRefs.length > 0 && (
        <div role="note" className="zf-reference-note">
          <TriangleAlert aria-hidden className="zf:mt-0.5" />
          <div className="zf:min-w-0">
            {video
              ? `${missingRefs.length} 个镜头还没有分镜图，将仅用文字生成这些视频。`
              : `${missingRefs.length} 个关联资产还没有图片，可能影响画面一致性。`}
            <div className="zf:truncate" title={names.join('、')}>
              {names.join('、')}{missingRefs.length > names.length && ' 等'}
            </div>
            <Button
              variant="link"
              size="auto"
              className="zf:mt-1 zf:text-[13px]"
              disabled={busy || isSubmitting}
              onClick={() => {
                const missingIds = missingRefs.map((item) => item.id)
                close()
                if (video) selectMissingFrames?.(missingIds)
                else tab('资产库', missingIds)
              }}
            >
              {video ? '选中缺图镜头' : '前往资产库'}
            </Button>
          </div>
        </div>
      )}
      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          const ok = await run(
            {
              op: 'generate',
              input: {
                ids,
                kind,
                model: get(kind),
                editModel: get('edit'),
                reference: values.reference === 'auto' ? undefined : values.reference === 'yes',
                seconds: values.seconds === '' ? undefined : values.seconds,
                size: values.size === 'default' ? undefined : values.size === 'custom' ? values.customSize : values.size,
                quality: values.quality,
              },
            },
            at,
          )
          if (ok) close()
        })}
      >
        {skipped > 0 && <small>{skipped} 个镜头的{video ? '视频' : '分镜图'}任务尚未完成，本次已跳过。</small>}
        <FieldGroup className="zf:gap-4">
          {(hasAssets || hasFrames) && (
            <label>
              参考方式
              <Controller
                name="reference"
                control={control}
                render={({ field }) => (
                  <Choice
                    label="参考方式"
                    value={field.value}
                    onValueChange={field.onChange}
                    options={[
                      { value: 'auto', label: video ? '有分镜图时作为首帧' : hasAssets ? '参考资产图' : '仅使用文字' },
                      ...(!video && hasFrames
                        ? [{ value: 'yes', label: hasAssets ? '参考资产图和现有分镜图' : '参考现有分镜图' }]
                        : []),
                      ...(video || hasAssets ? [{ value: 'no', label: '仅使用文字' }] : []),
                    ]}
                  />
                )}
              />
            </label>
          )}
          {modes.map((m) => (
            <label key={m}>
              {modelLabels[m]}
              <Controller
                name={`models.${m}`}
                control={control}
                render={({ field }) => (
                  <ModelSelect
                    label={modelLabels[m]}
                    value={get(m)}
                    onValueChange={field.onChange}
                    models={models[m]}
                    placeholder="请选择可用模型"
                  />
                )}
              />
            </label>
          ))}
          {video && (
            <TextField
              label={multiple ? '统一时长（秒）' : '时长（秒）'}
              type="number"
              min={1}
              max={30}
              {...register('seconds')}
              error={errors.seconds?.message}
              placeholder={multiple ? '留空沿用各镜头时长' : '沿用镜头时长'}
            />
          )}
          <label>
            输出尺寸
            <Controller
              name="size"
              control={control}
              render={({ field }) => (
                <Choice
                  label="输出尺寸"
                  value={field.value}
                  onValueChange={field.onChange}
                  options={[
                    { value: 'default', label: '模型默认' },
                    ...outputSizes[kind].map(([ratio, value]) => ({
                      value,
                      label: ratio + '　' + value.replace('x', ' × ') + (ratio === p.ratio ? '（项目画幅）' : ''),
                    })),
                    { value: 'custom', label: '自定义尺寸' },
                  ]}
                />
              )}
            />
          </label>
          {size === 'custom' && (
            <TextField
              label="宽 × 高（像素）"
              {...register('customSize')}
              error={errors.customSize?.message}
              placeholder={video ? '例如 1280 × 720' : '例如 1024 × 1024'}
            />
          )}
          {!video && (
            <label>
              质量
              <Controller
                control={control}
                name="quality"
                render={({ field }) => (
                  <Choice
                    label="质量"
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder="模型默认"
                    clearable
                    options={[
                      { value: 'high', label: '高' },
                      { value: 'medium', label: '中' },
                      { value: 'low', label: '低' },
                    ]}
                  />
                )}
              />
            </label>
          )}
        </FieldGroup>
        {!valid && (
          <p className="zf-fail">{modelError || '当前模型不可用，请切换模型或在设置中检查 API 密钥的权限。'}</p>
        )}
        {(video || multiple || hasVersions) && (
          <small>
            {video && '预计总时长 ' + shots.reduce((sum, s) => sum + (Number(seconds) || s.seconds), 0) + ' 秒。'}
            {multiple && `最多同时生成 ${snapshot.concurrency[kind]} ${video ? '条视频' : '张图片'}。`}
            {hasVersions && '生成结果将保存为新版本，可随时在历史版本中查看和切换。'}
          </small>
        )}
        <footer>
          <Button type="submit" disabled={busy || isSubmitting || !valid || targets.length !== ids.length}>
            {multiple || skipped > 0 ? `生成 ${targets.length} ${video ? '条视频' : '张图片'}` : title}
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
const volume = z.number().min(0).max(100)
const renderSchema = z.object({ music: z.string(), original: volume, background: volume })

export function Render({ close, selectMissing }: { close: () => void; selectMissing: (ids: string[]) => void }) {
  const { p, ep, run, tasks, busy, snapshot } = useWork()
  const {
    control,
    handleSubmit,
    setValue,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(renderSchema),
    defaultValues: { music: '', original: 100, background: 20 },
  })
  const music = useWatch({ control, name: 'music' })
  const missing = ep.shots.filter((s) => !s.video.selected)
  if (missing.length) {
    return (
      <Modal title="一键成片" close={close}>
        <p>镜头 {missing.map((s) => ep.shots.indexOf(s) + 1).join('、')} 还没有视频。导入或生成视频后即可合成。</p>
        <footer>
          <Button variant="outline" onClick={close}>取消</Button>
          <Button onClick={() => selectMissing(missing.map((s) => s.id))}>选中缺视频的镜头</Button>
        </footer>
      </Modal>
    )
  }
  return (
    <Modal title="一键成片" close={close}>
      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          if (await run({ op: 'publish', input: { kind: 'render', ...values } })) {
            close()
            tasks()
          }
        })}
      >
        <p>
          {ep.shots.length} 个镜头　·　{p.ratio}　·　MP4
        </p>
        <FieldGroup className="zf:gap-4">
          <label>
            背景音乐
            <Controller
              name="music"
              control={control}
              render={({ field }) => (
                <Choice
                  label="背景音乐"
                  value={field.value}
                  onValueChange={field.onChange}
                  placeholder="不添加"
                  clearable
                  options={p.music.map((m) => ({ value: m.file, label: m.name }))}
                />
              )}
            />
          </label>
          <div className="zf-row">
            <Upload kind="audio" title="导入音乐" done={(file) => setValue('music', file)} />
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
                  <label>
                    {label} {field.value}%
                    <Slider
                      aria-label={label}
                      value={[field.value]}
                      onValueChange={([level]) => field.onChange(level)}
                    />
                  </label>
                )}
              />
            )
          })}
        </FieldGroup>
        <small>按分镜顺序和视频实际时长合成，背景音乐会自动循环或截短。</small>
        <footer>
          <Button type="submit" disabled={busy || isSubmitting || !ep.shots.length}>
            导出 MP4
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
