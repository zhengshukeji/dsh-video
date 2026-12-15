/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { cardGrid, fieldGrid, panel } from '@/components/common/layout'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  Pencil,
  ImageIcon,
  Video,
  Search,
  LayoutGrid,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FieldGroup } from '@/components/ui/field'
import { TextField, requiredName, duration } from '@/components/common/form'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { assetCategories, assetsToFill, defaultCategories, missingShotAssets, pendingMediaIds } from '../shared/studio.ts'
import type { Asset, Media, Shot } from '../shared/studio.ts'
import { AssetTile, Generator, History } from './Generation.tsx'
import { ShotPanel } from './ShotPanel.tsx'
import type { Batch, Preview } from './Generation.tsx'
import { useWork } from '@/work'
import { Modal } from '@/components/common/modal'
import { CategoryField } from '@/components/common/choice'
import { CategoryFilter } from '@/components/common/category-filter'
import { DeleteDialog, ItemActions } from '@/components/common/item-actions'

const commonFields = { description: z.string().trim(), prompt: z.string().trim() }
const editorSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('asset'),
    ...commonFields,
    name: requiredName,
    kind: z
      .string()
      .trim()
      .min(1, '请选择或输入资产类别')
      .refine((v) => v !== '全部', '「全部」用于筛选，请换一个类别名称'),
  }),
  z.object({
    op: z.literal('shot'),
    ...commonFields,
    seconds: duration,
    assets: z.array(z.string()),
    dialogue: z.string().trim(),
    motion: z.string().trim(),
  }),
])

function ShotAssets({ assets, value, onChange }: {
  assets: Asset[]
  value: string[]
  onChange: (ids: string[]) => void
}) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const matches = assets.filter((a) => (a.kind + ' ' + a.name).toLowerCase().includes(query))
  return (
    <fieldset>
      <legend className="zf:w-full">
        <span className="zf-between">
          <span>关联资产{value.length > 0 && <small> · 已选 {value.length}</small>}</span>
          {value.length > 0 && (
            <Button
              type="button"
              variant="link"
              size="auto"
              className="zf:text-xs zf:text-muted-foreground"
              title="清空本镜头的所有选择，包括搜索结果之外的资产"
              onClick={() => onChange([])}
            >
              清空选择
            </Button>
          )}
        </span>
      </legend>
      {(assets.length > 8 || search) && (
        <label className="zf-search zf-category-search">
          <Search aria-hidden />
          <Input
            type="search"
            aria-label="搜索资产名称或类别"
            placeholder="搜索资产名称或类别"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
          />
        </label>
      )}
      {matches.length ? (
        <ToggleGroup
          type="multiple"
          aria-label="关联资产"
          value={value}
          onValueChange={onChange}
          className="zf:max-h-36 zf:max-w-full zf:flex-wrap zf:overflow-y-auto"
        >
          {matches.map((a) => (
            <ToggleGroupItem
              key={a.id}
              value={a.id}
              title={a.kind + ' · ' + a.name}
              className="zf:min-w-0 zf:flex-none zf:max-w-full"
            >
              <span className="zf:truncate">{a.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : (
        <small>{assets.length ? '没有匹配的资产' : '在资产库创建资产后即可引用。'}</small>
      )}
    </fieldset>
  )
}

// 媒体生成会更新项目版本，只有表单涉及的字段发生变化才算编辑冲突。
function sameFields(original: Entry, latest: Entry, video = false) {
  const sameImage = original.description === latest.description && original.prompt === latest.prompt
  if ('kind' in original) {
    return 'kind' in latest && sameImage && original.name === latest.name && original.kind === latest.kind
  }
  if (!('video' in latest) || original.dialogue !== latest.dialogue || original.seconds !== latest.seconds) return false
  if (video) return original.motion === latest.motion
  return sameImage && original.assets.length === latest.assets.length &&
    original.assets.every((id, i) => id === latest.assets[i])
}

function Editor({ type, entry, category, close, focusShot, video }: {
  video?: boolean
  type: 'asset' | 'shot'
  entry?: Asset | Shot
  category?: Asset['kind']
  close: () => void
  focusShot?: (id: string) => void
}) {
  const { at, p, ep, run, busy } = useWork()
  const latest = entry && (type === 'asset' ? p.assets : ep.shots).find((item) => item.id === entry.id)
  const conflict = entry && (!latest || !sameFields(entry, latest, video))
  const shot = entry && 'video' in entry ? entry : undefined
  const asset = entry && 'kind' in entry ? entry : undefined
  const common = { description: entry?.description ?? '', prompt: entry?.prompt ?? '' }
  const { control, register, handleSubmit, getFieldState, formState } = useForm<z.infer<typeof editorSchema>>({
    resolver: zodResolver(editorSchema),
    defaultValues:
      type === 'asset'
        ? {
            op: 'asset',
            ...common,
            name: asset?.name ?? '',
            kind: asset?.kind ?? category ?? defaultCategories[0],
          }
        : {
            op: 'shot',
            ...common,
            seconds: shot?.seconds ?? 4,
            assets: shot?.assets ?? [],
            dialogue: shot?.dialogue ?? '',
            motion: shot?.motion ?? '',
          },
  })
  return (
    <Modal
      title={type === 'asset' ? (entry ? '编辑资产' : '新建资产') : video ? '编辑视频' : entry ? '编辑镜头' : '添加镜头'}
      close={close}
      style="zf-form"
    >
      <form
        noValidate
        onSubmit={handleSubmit(async (data) => {
          if (conflict) return
          const ok =
            data.op === 'asset'
              ? await run(
                  {
                    op: 'asset',
                    id: entry?.id,
                    values: {
                      name: data.name,
                      kind: data.kind,
                      description: data.description,
                      prompt: data.prompt,
                    },
                  },
                  at,
                )
              : await run(
                  {
                    op: 'shot',
                    id: entry?.id,
                    values: video
                      ? { motion: data.motion, seconds: data.seconds, dialogue: data.dialogue }
                      : {
                          description: data.description,
                          prompt: data.prompt,
                          seconds: data.seconds,
                          dialogue: data.dialogue,
                          assets: data.assets,
                        },
                  },
                  at,
                  focusShot,
                )
          if (ok) close()
        })}
      >
        <FieldGroup className="zf:gap-4">
          {type === 'asset' ? (
            <>
              <div className={fieldGrid}>
                <TextField
                  label="名称"
                  autoFocus
                  required
                  placeholder="例如，林川、片头标识"
                  {...register('name')}
                  error={getFieldState('name', formState).error?.message}
                />
                <Controller
                  control={control}
                  name="kind"
                  render={({ field, fieldState }) => (
                    <CategoryField {...field} options={assetCategories(p.assets)} error={fieldState.error?.message} />
                  )}
                />
              </div>
              <label>
                描述
                <Textarea {...register('description')} placeholder="外观特征、服装、材质或场景设定" />
              </label>
            </>
          ) : (
            <>
              {video ? (
                <label>
                  视频提示词
                  <Textarea
                    autoFocus
                    rows={4}
                    {...register('motion')}
                    placeholder="人物动作、运镜和环境音，留空时沿用镜头描述或分镜图提示词"
                  />
                </label>
              ) : (
                <label>
                  镜头描述
                  <Textarea
                    autoFocus
                    rows={3}
                    placeholder="写下镜头里的场景和动作。如果只导入素材，可以留空。"
                    {...register('description')}
                  />
                </label>
              )}
              <div className="zf:grid zf:grid-cols-[minmax(0,1fr)_104px] zf:gap-3">
                <TextField label="对白" {...register('dialogue')} placeholder="可选" />
                <TextField
                  label="时长（秒）"
                  type="number"
                  min={1}
                  max={30}
                  required
                  {...register('seconds', { valueAsNumber: true })}
                  error={getFieldState('seconds', formState).error?.message}
                />
              </div>
              {!video && (
                <Controller
                  name="assets"
                  control={control}
                  render={({ field }) => (
                    <ShotAssets assets={p.assets} value={field.value} onChange={field.onChange} />
                  )}
                />
              )}
            </>
          )}
          {!video && (
            <label>
              {type === 'shot' ? '分镜图提示词' : '图片提示词'}
              <Textarea {...register('prompt')} placeholder="构图、光线、细节，留空时使用描述" />
            </label>
          )}
        </FieldGroup>
        {conflict && (
          <p role="alert" className="zf-fail">
            {latest ? '其他入口已修改这条内容' : '这条内容已被删除'}，请先复制需要保留的修改，再关闭窗口核对。
          </p>
        )}
        <footer>
          <Button variant="outline" type="button" onClick={close}>
            取消
          </Button>
          <Button type="submit" disabled={busy || formState.isSubmitting || conflict}>
            保存
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
type Entry = Shot | Asset
function useBoard(
  type: 'shot' | 'asset',
  items: Entry[],
  { category, focusShot, video }: {
    category?: string
    focusShot?: (id: string) => void
    video?: boolean
  } = {},
) {
  const { run, busy } = useWork()
  const [edit, editing] = useState<{ entry?: Entry }>()
  const [targetId, remove] = useState<string>()
  const target = items.find((item) => item.id === targetId)
  const [preview, open] = useState<Preview>()
  const [batch, generate] = useState<Batch>()
  const [ids, select] = useState<string[]>([])
  const selected = items.filter((t) => ids.includes(t.id)).map((t) => t.id)
  function toggle(id: string) {
    select(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])
  }
  const selectAll = (
    <label className="zf-check">
      <Checkbox
        disabled={!items.length}
        checked={selected.length > 0 && selected.length < items.length ? 'indeterminate' : selected.length > 0}
        onCheckedChange={() => select(items.length === selected.length ? [] : items.map((t) => t.id))}
      />
      全选{selected.length > 0 && ' · ' + selected.length}
    </label>
  )
  const kind = type === 'shot' ? '镜头' : '资产'
  const label = (entry: Entry, index?: number) =>
    'name' in entry ? entry.name : String((index ?? items.indexOf(entry)) + 1).padStart(2, '0')
  const move = (id: string, index: number) => run({ op: 'move', id, index })
  const iconButtons = (entry: Entry, index?: number) => video ? (
    <Button variant="ghost" size="sm" onClick={() => editing({ entry })}>
      <Pencil data-icon="inline-start" />
      编辑视频
    </Button>
  ) : (
    <ItemActions
      kind={kind}
      name={label(entry, index)}
      edit={() => editing({ entry })}
      copy={() => void run({ op: 'duplicate', id: entry.id }, undefined, focusShot)}
      remove={() => remove(entry.id)}
      moveUp={index !== undefined && index > 0 ? () => move(entry.id, index - 1) : undefined}
      moveDown={index !== undefined && index < items.length - 1 ? () => move(entry.id, index + 1) : undefined}
    />
  )
  const dialogs = (
    <>
      {edit && (
        <Editor
          entry={edit.entry}
          type={type}
          category={category}
          video={video}
          focusShot={focusShot}
          close={() => editing(undefined)}
        />
      )}
      {preview && <History input={preview} close={() => open(undefined)} />}
      {batch && (
        <Generator
          batch={batch}
          close={() => generate(undefined)}
          editShot={(entry) => {
            generate(undefined)
            focusShot?.(entry.id)
            editing({ entry })
          }}
        />
      )}
      {target && (
        <DeleteDialog
          kind={kind}
          name={label(target)}
          busy={busy}
          close={() => remove(undefined)}
          confirm={async () => {
            const index = items.indexOf(target)
            const next = items[index + 1] ?? items[index - 1]
            const ok = await run({ op: 'remove', id: target.id })
            if (ok && next) focusShot?.(next.id)
            return ok
          }}
        />
      )}
    </>
  )
  return {
    dialogs, iconButtons, add: () => editing({}), toggle, selected, selectAll,
    clearSelection: () => select([]), move, open, generate,
  }
}

export function Assets({ missingIds }: { missingIds?: string[] }) {
  const { p, ep, tab, busy } = useWork()
  const linked = missingShotAssets(p.assets, ep.shots)
  const [filter, choose] = useState('全部')
  const categories = useMemo(() => ['全部', ...assetCategories(p.assets)], [p.assets])
  const category = filter !== '全部' && categories.includes(filter) ? filter : undefined
  const items = missingIds
    ? p.assets.filter((a) => missingIds.includes(a.id) && !a.image.selected)
    : category ? p.assets.filter((a) => a.kind === category) : p.assets
  const pending = pendingMediaIds(p.tasks, 'image')
  const fillIds = assetsToFill(items, pending).map((asset) => asset.id)
  const b = useBoard('asset', items, { category })
  return (
    <>
      <div className="zf-bar">
        <h1>
          资产库 <small>{missingIds ? `待补图 ${items.length}` : p.assets.length}</small>
        </h1>
        <div className="zf-row zf-page-actions">
          {missingIds ? (
            <Button variant="outline" onClick={() => tab('资产库')}>查看全部资产</Button>
          ) : (
            <Button variant="outline" onClick={b.add}>
              <Plus data-icon="inline-start" />
              新建资产
            </Button>
          )}
          {!missingIds && linked.length > 0 && (
            <Button variant="outline" onClick={() => tab('资产库', linked.map((a) => a.id))}>只看本集缺图</Button>
          )}
          {items.length > 0 && (
            <Button
              disabled={busy || !fillIds.length}
              onClick={() => b.generate({ ids: fillIds, kind: 'image', fillMissing: true })}
            >
              <ImageIcon data-icon="inline-start" />
              一键补图（{fillIds.length}）
            </Button>
          )}
        </div>
      </div>
      <div className="zf-bar">
        {missingIds ? (
          <small>只显示本次分镜缺少的资产图</small>
        ) : (
          <CategoryFilter
            options={categories}
            value={category ?? '全部'}
            onChange={(v) => {
              b.clearSelection()
              choose(v)
            }}
          />
        )}
        <div className="zf-row">
          {b.selectAll}
          <Button
            variant="outline"
            size="sm"
            disabled={!b.selected.length}
            onClick={() => b.generate({ ids: b.selected, kind: 'image' })}
          >
            批量生图
          </Button>
        </div>
      </div>
      {!items.length && missingIds && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>本次分镜的资产图已补齐</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
      {!items.length && !missingIds && (
        <Empty>
          <EmptyHeader>
            <LayoutGrid aria-hidden />
            <EmptyTitle>{category ? `暂无「${category}」类资产` : '暂无资产'}</EmptyTitle>
            <EmptyDescription>新建资产时可直接输入类别，例如产品、服装或特效。项目内所有分集都能复用。</EmptyDescription>
          </EmptyHeader>
          <Button variant="outline" onClick={b.add}>
            <Plus data-icon="inline-start" />
            新建资产
          </Button>
        </Empty>
      )}
      <div className={cardGrid}>
        {items.map((a) => (
          <article
            key={a.id}
            className={cn(panel, 'zf-card zf:flex zf:min-w-0 zf:flex-col zf:gap-2 zf:p-3 zf:hover:border-input')}
          >
            <div className="zf-between">
              <label className="zf-check">
                <Checkbox
                  aria-label={'选择' + a.name}
                  checked={b.selected.includes(a.id)}
                  onCheckedChange={() => b.toggle(a.id)}
                />
                <span className="zf:truncate" title={a.kind}>{a.kind}</span>
              </label>
              <div className="zf:flex zf:shrink-0">{b.iconButtons(a)}</div>
            </div>
            <AssetTile entry={a} open={b.open} generate={b.generate} />
          </article>
        ))}
      </div>
      {b.dialogs}
    </>
  )
}

function ShotList({ board, current, focusShot, kind }: {
  kind: Media
  board: ReturnType<typeof useBoard>
  current: Shot
  focusShot: (id: string) => void
}) {
  const { ep, p } = useWork()
  const video = kind === 'video'
  const [drag, dragging] = useState('')
  const [over, setOver] = useState('')
  const activeRow = useRef<HTMLElement>(null)
  const names = new Map(p.assets.map((a) => [a.id, a.name]))
  const caption = (s: Shot) => (video && s.motion) || s.description || s.prompt
  const index = ep.shots.indexOf(current)
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [current.id, index])
  function endDrag() {
    dragging('')
    setOver('')
  }
  return (
    <div className="zf-shot-list" role="list" aria-label={video ? "视频列表" : "分镜列表"}>
      {ep.shots.map((s, i) => (
        <article
          key={s.id}
          role="listitem"
          ref={s.id === current.id ? activeRow : undefined}
          data-current={s.id === current.id}
          className={cn(
            'zf-shot',
            drag === s.id && 'zf:opacity-50',
            drag && over === s.id && drag !== s.id && 'zf:inset-ring-1 zf:inset-ring-ring',
          )}
          onDragOver={(e) => {
            if (!drag) return
            e.preventDefault()
            if (over !== s.id) setOver(s.id)
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (drag && drag !== s.id) void board.move(drag, i)
            endDrag()
          }}
        >
          <Checkbox
            aria-label={'勾选镜头 ' + (i + 1)}
            checked={board.selected.includes(s.id)}
            onCheckedChange={() => board.toggle(s.id)}
          />
          <Button
            variant="ghost"
            size="auto"
            className="zf-shot-pick"
            aria-current={s.id === current.id}
            onClick={() => focusShot(s.id)}
          >
            <strong
              className={cn('zf-seq zf:py-1.5 zf:tabular-nums', !video && 'zf:cursor-grab zf:active:cursor-grabbing')}
              title={video ? undefined : '拖动调整镜头顺序'}
              draggable={!video}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', s.id)
                dragging(s.id)
              }}
              onDragEnd={endDrag}
            >
              {String(i + 1).padStart(2, '0')}
            </strong>
            <span className="zf:flex zf:min-w-0 zf:flex-col zf:gap-2">
              <strong className="zf-name" title={caption(s)}>
                {caption(s) || '镜头 ' + (i + 1)}
              </strong>
              {s.dialogue && <span className="zf:line-clamp-2 zf:font-normal" title={s.dialogue}>「{s.dialogue}」</span>}
              {!video && s.assets.length > 0 && (
                <span className="zf-chips">
                  {s.assets.map((id) => (
                    <small className="zf:max-w-full zf:truncate" key={id} title={names.get(id)}>{names.get(id)}</small>
                  ))}
                </span>
              )}
            </span>
            <span className="zf:flex zf:flex-col zf:items-end zf:gap-1.5">
              <small className="zf:whitespace-nowrap">{s.seconds} 秒</small>
              {video
                ? s.video.selected && <Video aria-label="已有视频" />
                : s.image.selected && <ImageIcon aria-label="已有分镜图" />}
            </span>
          </Button>
        </article>
      ))}
    </div>
  )
}

export function Shots({ kind }: { kind: Media }) {
  const { ep, p, busy } = useWork()
  const [currentId, focusShot] = useState<string | undefined>(ep.shots[0]?.id)
  const video = kind === 'video'
  const title = video ? '视频' : '分镜图'
  const Icon = video ? Video : ImageIcon
  const b = useBoard('shot', ep.shots, { focusShot, video })
  const count = ep.shots.length
  const hasSelection = b.selected.length > 0
  const pending = pendingMediaIds(p.tasks, kind)
  const videoTasks = video ? pending : pendingMediaIds(p.tasks, 'video')
  // 快捷补图跳过已导入视频的镜头，手动选择仍可重新生成。
  const missing = ep.shots
    .filter((s) => !pending.has(s.id) && !s.video.selected && (video || (!s.image.selected && !videoTasks.has(s.id))))
    .map((s) => s.id)
  function generateShots() {
    const scope = hasSelection ? b.selected : ep.shots.map((shot) => shot.id)
    const ids = scope.filter((id) => !pending.has(id))
    b.generate(ids.length ? { kind, ids, skipped: scope.length - ids.length } : { kind, ids: scope })
  }
  const total = ep.shots.reduce((sum, s) => sum + s.seconds, 0)
  const index = Math.max(0, ep.shots.findIndex((s) => s.id === currentId))
  const current = ep.shots[index]
  useEffect(() => {
    if (currentId !== current?.id) focusShot(current?.id)
  }, [currentId, current?.id])
  const add = (
    <Button variant={count ? 'outline' : 'default'} onClick={b.add}>
      <Plus data-icon="inline-start" />
      添加镜头
    </Button>
  )
  return (
    <div className="zf-board">
      <div className="zf-bar">
        <h1>
          {title}
          {count > 0 && <small>{count} 个镜头 · 预计 {total} 秒</small>}
        </h1>
        {current && (
          <div className="zf-row zf-page-actions">
            {b.selectAll}
            {!video && add}
            {hasSelection && <Button variant="ghost" onClick={b.clearSelection}>取消选择</Button>}
            {(hasSelection || missing.length !== count) && (
              <Button
                variant={hasSelection || !missing.length ? 'default' : 'outline'}
                disabled={busy}
                onClick={generateShots}
              >
                <Icon data-icon="inline-start" />
                {hasSelection ? '生成所选' : '生成全部'}{title}
              </Button>
            )}
            {!hasSelection && missing.length > 0 && (
              <Button
                disabled={busy}
                onClick={() => b.generate({ kind, ids: missing, fillMissing: true })}
              >
                <Icon data-icon="inline-start" />
                {missing.length === count ? '生成全部' : '补齐'}{title}（{missing.length}）
              </Button>
            )}
          </div>
        )}
      </div>
      {!current ? (
        <Empty className={panel}>
          <EmptyHeader>
            <Icon aria-hidden />
            <EmptyTitle>{video ? '本集暂无镜头' : '从第一个镜头开始'}</EmptyTitle>
            <EmptyDescription>
              {video ? '在「分镜图」添加镜头后，即可在这里导入或生成视频。' : '添加镜头后，可以导入图片或生成分镜图。'}
            </EmptyDescription>
          </EmptyHeader>
          {!video && add}
        </Empty>
      ) : (
        <div className="zf-shot-layout">
          <ShotList board={b} current={current} focusShot={focusShot} kind={kind} />
          <ShotPanel
            index={index}
            kind={kind}
            focusShot={focusShot}
            actions={b.iconButtons(current, index)}
            open={b.open}
            generate={b.generate}
          />
        </div>
      )}
      {b.dialogs}
    </div>
  )
}
