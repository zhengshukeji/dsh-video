/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { cardGrid } from '@/components/common/layout'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Progress } from '@/components/ui/progress'
import { StudioPortal } from '@/components/ui/portal'
import { api, defaultConcurrency, maxConcurrency, mediaUrl, ratios } from '../shared/studio.ts'
import type { Catalog, Command, DraftReview, Location, Snapshot, Summary } from '../shared/studio.ts'
import { call, Context, useWork } from '@/work'
import { restoreRoute, type Navigation, type Page, type Route } from './navigation.ts'
import { Modal } from '@/components/common/modal'
import { Choice } from '@/components/common/choice'
import { DeleteDialog, ItemActions } from '@/components/common/item-actions'
import { ProjectSettings } from './ProjectSettings.tsx'
import { When } from '@/components/common/media'
import { StudioBrand } from '@/components/common/brand'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { NameDialog, TextField } from '@/components/common/form'
import {
  ArrowLeft,
  RefreshCw,
  ListChecks,
  FolderOpen,
  CircleHelp,
  Headphones,
  Settings2,
  X,
  Plus,
  Search,
  Film,
  FileText,
  LayoutGrid,
  Sun,
  Moon,
  Monitor,
  TriangleAlert,
} from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { FieldGroup, Field, FieldTitle } from '@/components/ui/field'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { Script, type ScriptDraft, type StudioChat } from './Script.tsx'
import { Help } from './Help.tsx'
import { StorageSettings } from './StorageSettings.tsx'
import { EpisodePicker } from './EpisodePicker.tsx'
import { Assets, Shots } from './Storyboard.tsx'

const tabs = { 剧本: FileText, 资产库: LayoutGrid, 分镜: Film } as const
const themeKey = 'zhengshuyun.studio.theme'
type Theme = 'auto' | 'light' | 'dark'

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(themeKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // 浏览器禁用本地存储时仍可在当前窗口切换。
  }
  return 'auto'
}

const noModels: Catalog = { image: [], edit: [], video: [] }
const pages = Object.keys(tabs) as (keyof typeof tabs)[]
export function App({
  navigation,
  chat,
  pickDirectory,
  visible = true,
}: {
  navigation: Navigation
  chat?: StudioChat
  pickDirectory?: () => Promise<string | null>
  visible?: boolean
}) {
  const workspace = useRef<string>(undefined)
  const unsaved = useRef<string>(undefined)
  const [scriptDrafts] = useState(() => new Map<string, ScriptDraft>())
  const [recovered, recover] = useState<string>()
  const [s, set] = useState<Snapshot>()
  const [theme, setTheme] = useState(readTheme)
  const [portal, setPortal] = useState<HTMLDivElement | null>(null)
  const [page, setPage] = useState<Page>('剧本')
  const [assetFilter, setAssetFilter] = useState<{ episode: string; ids: string[] }>()
  const requested = useRef<Route>(undefined)
  const navigating = useRef(false)
  const [modelError, modelFail] = useState('')
  const [models, list] = useState(noModels)
  const [modal, show] = useState<'settings' | 'jobs' | 'help' | { exportId: string }>()
  const [modalCount, setModalCount] = useState(0)
  const registerModal = useCallback(() => {
    setModalCount((n) => n + 1)
    return () => setModalCount((n) => n - 1)
  }, [])
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  const report = useCallback((e: unknown) => fail(e instanceof Error ? e.message : String(e)), [])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!scriptDrafts.size) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [scriptDrafts])
  function tab(next: Page, missingIds?: string[]) {
    if (!s?.current || requested.current) return
    navigation.select(s.current, next)
    setAssetFilter(missingIds ? { episode: s.current.episode, ids: missingIds } : undefined)
    setPage(next)
  }
  function changeTheme(next: Theme) {
    setTheme(next)
    try {
      localStorage.setItem(themeKey, next)
    } catch (err) {
      report('当前窗口已切换外观，无法保存偏好。' + String(err))
    }
  }
  const historyVersion = useRef(0)
  const reading = useRef(Promise.resolve())
  const scheduled = useRef<Promise<void> | undefined>(undefined)
  const readState = useCallback(async () => {
    const version = historyVersion.current
    let data = await call<Snapshot>('/state')
    if (version !== historyVersion.current) return
    const changed = workspace.current !== undefined && workspace.current !== data.workspace
    const route = requested.current
    let nextPage = navigation.pageFor(data.current)
    if (changed) {
      if (unsaved.current !== undefined) recover(unsaved.current)
      show(undefined)
      nextPage = '剧本'
      fail('')
    } else if (route) {
      try {
        data = await restoreRoute(data, route)
        nextPage = route.page
      } catch (err) {
        if (version === historyVersion.current) report(err)
      }
      if (version !== historyVersion.current) return
    }
    requested.current = undefined
    navigation.select(data.current, nextPage, !!route || changed || !navigating.current)
    setAssetFilter((filter) =>
      !route && !changed && nextPage === '资产库' && filter?.episode === data.current?.episode ? filter : undefined,
    )
    setPage(nextPage)
    workspace.current = data.workspace
    set(data)
  }, [navigation, report])
  // 合并相邻的命令和事件。恢复链接可能切换项目，下一次读取要等切换完成。
  const refresh = useCallback(() => {
    scheduled.current ??= new Promise<void>((resolve) => window.setTimeout(resolve, 80)).then(() => {
      scheduled.current = undefined
      reading.current = reading.current.then(readState, readState)
      return reading.current
    })
    return scheduled.current
  }, [readState])
  const modelRequest = useRef(0)
  const updateModels = useCallback(async (force = false) => {
    const next = ++modelRequest.current
    try {
      const result = await call<Catalog>(force ? '/models?refresh=1' : '/models')
      if (next !== modelRequest.current) return
      list(result)
      modelFail('')
    } catch (err) {
      if (next !== modelRequest.current) return
      list(noModels)
      modelFail(err instanceof Error ? err.message : String(err))
    }
  }, [])
  useEffect(() => {
    // DSH 会保留后台标签的草稿，只让可见的工作台订阅事件，重新显示时再取最新项目。
    if (!visible) return
    let stream: EventSource | undefined
    let timer: number | undefined
    const read = () => void refresh().catch(report)
    const models = () => void updateModels()
    requested.current = navigation.read()
    const unlisten = navigation.listen(() => {
      historyVersion.current++
      requested.current = navigation.read()
      show(undefined)
      fail('')
      read()
    })
    function stop() {
      stream?.close()
      stream = undefined
      clearInterval(timer)
      window.removeEventListener('focus', models)
    }
    function sync() {
      stop()
      if (document.hidden) return
      stream = new EventSource(api + '/events')
      // 首屏不等待事件连接。若订阅建立较晚或发生重连，补齐期间的变更。
      read()
      models()
      stream.onopen = () => {
        if (!scheduled.current) {
          read()
          models()
        }
      }
      stream.onmessage = ({ data }) => {
        if (data === 'state') read()
        if (data === 'models') {
          list(noModels)
          models()
        }
      }
      timer = window.setInterval(read, 60_000)
      window.addEventListener('focus', models)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      historyVersion.current++
      unlisten()
      stop()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [navigation, refresh, report, updateModels, visible])
  function send<T>(path: string, data?: unknown, upload?: File) {
    return call<T>(path, data, upload, s?.workspace)
  }
  const lock = useRef(false)
  async function run(cmd: Command, at?: Location, onItem?: (id: string) => void) {
    if (lock.current) {
      report('上一项操作还未完成，请稍后再试')
      return false
    }
    lock.current = true
    navigating.current = ['new', 'copy', 'home', 'open', 'episode'].includes(cmd.op)
    working(true)
    fail('')
    try {
      const result = await send<{ id?: string; tasks?: string[] }>('/command', { cmd, at: at ?? s?.current })
      await refresh()
      if (result.id) onItem?.(result.id)
      if (
        cmd.op === 'publish' && cmd.input.kind === 'export' &&
        result.tasks?.length && workspace.current === s?.workspace
      ) {
        show({ exportId: result.tasks[0] })
      }
      return true
    } catch (err) {
      report(err)
      return false
    } finally {
      navigating.current = false
      working(false)
      lock.current = false
    }
  }
  const p = s?.project
  const ep = p?.episodes.find((e) => e.id === s?.current?.episode)
  // 工作台提交回执和主会话工具结果共用一个编号，切页或重复送达都只预览一次。
  const [reviews, setReviews] = useState<DraftReview[]>([])
  const seen = useRef(new Set<string>())
  const queueReview = useCallback((review: DraftReview) => {
    if (seen.current.has(review.id)) return
    seen.current.add(review.id)
    setReviews((list) => [...list, review])
  }, [])
  useEffect(() => {
    if (!visible || !chat?.review) return
    queueReview(chat.review)
    void refresh().catch(report)
  }, [chat?.review, queueReview, refresh, report, visible])
  const reviewed = useCallback((id: string) => setReviews((list) => list.filter((r) => r.id !== id)), [])
  const ready = visible && !modalCount && !busy && p && ep
    ? reviews.find((r) =>
        r.workspace === s.workspace && r.project === p.id && r.episode === ep.id &&
        ep.drafts.some((d) => d.id === r.id && !d.applied),
      )
    : undefined
  useEffect(() => {
    if (ready && page !== '剧本') tab('剧本')
  }, [ready, page])
  const tasks = () => show('jobs')
  const running = s?.jobs.filter((t) => t.state === 'running' || t.state === 'queued').length ?? 0
  if (!s)
    return (
      <div className="z-film" data-studio-theme={theme}>
        <Empty role="status">{error || '正在读取本地项目…'}</Empty>
      </div>
    )
  return (
    <Context.Provider
      value={{
        snapshot: s,
        unsaved,
        send,
        pickDirectory: pickDirectory ?? (() => send<string | null>('/storage', { action: 'pick' })),
        p: p!,
        ep: ep!,
        at: s.current!,
        models,
        busy,
        registerModal,
        error,
        modelError,
        run,
        report,
        refresh,
        updateModels,
        tasks,
        tab,
      }}
    >
      <StudioPortal.Provider value={portal}>
        <div className="z-film zf:relative" data-studio-theme={theme} ref={setPortal}>
          <header className="zf-top">
            {p && ep ? (
              <div className="zf-row zf-title">
                <Button variant="ghost" size="icon-sm" title="返回项目首页" onClick={() => run({ op: 'home' })}>
                  <ArrowLeft />
                </Button>
                <strong title={p.name}>{p.name}</strong>
                <span aria-hidden="true" className="zf:ml-1 zf:shrink-0 zf:select-none zf:text-muted-foreground/50">
                  /
                </span>
                <EpisodePicker key={s.workspace + p.id + ep.id} />
              </div>
            ) : (
              <StudioBrand />
            )}
            {p && (
              <nav aria-label="项目页面">
                {pages.map((name) => {
                  const PageIcon = tabs[name]
                  return (
                    <Button
                      variant="ghost"
                      size="sm"
                      key={name}
                      aria-current={page === name ? 'page' : undefined}
                      onClick={() => tab(name)}
                    >
                      <PageIcon data-icon="inline-start" />
                      {name}
                    </Button>
                  )
                })}
              </nav>
            )}
            <div className="zf-row">
              <Button variant="ghost" size="sm" onClick={tasks}>
                <ListChecks data-icon="inline-start" />
                任务{running > 0 && <Badge variant="secondary">{running}</Badge>}
              </Button>
              <Button variant="ghost" size={p ? 'icon-sm' : 'sm'} title="使用指南" onClick={() => show('help')}>
                <CircleHelp data-icon="inline-start" />
                {!p && '帮助'}
              </Button>
              <Button
                variant="ghost"
                size={p ? 'icon-sm' : 'sm'}
                title="联系客服"
                onClick={() => window.open('https://zhengshuyun.com/contact', '_blank', 'noopener,noreferrer')}
              >
                <Headphones data-icon="inline-start" />
                {!p && '客服'}
              </Button>
              <Button
                variant="ghost"
                size={p ? 'icon-sm' : 'sm'}
                onClick={() => show('settings')}
                title={modelError ? '设置 · 无法读取模型' : '设置'}
              >
                {modelError ? (
                  <TriangleAlert data-icon="inline-start" className="zf-warning" />
                ) : (
                  <Settings2 data-icon="inline-start" />
                )}
                {!p && '设置'}
              </Button>
            </div>
          </header>
          {error && (
            <div role="alert" className="zf-alert">
              <span>{error}</span>
              <Button variant="ghost" size="icon-sm" aria-label="关闭错误" onClick={() => fail('')}>
                <X />
              </Button>
            </div>
          )}
          <div className="zf-main" key={s.workspace + (ep ? p!.id + ep.id : 'home')}>
            {recovered !== undefined && (
              <section className="zf:mb-5 zf:grid zf:gap-2">
                <div className="zf-between">
                  <strong>存储位置已切换，请复制原项目未保存的剧本</strong>
                  <Button variant="outline" size="sm" onClick={() => recover(undefined)}>
                    关闭
                  </Button>
                </div>
                <Textarea readOnly aria-label="原项目未保存的剧本" value={recovered} />
              </section>
            )}
            {s.warnings.map((m) => (
              <div className="zf-fail" key={m}>
                {m}
              </div>
            ))}
            {!p || !ep ? <Home /> : page === '剧本' ? (
              <Script
                drafts={scriptDrafts}
                chat={chat}
                ready={ready?.id}
                queueReview={queueReview}
                reviewed={reviewed}
              />
            ) : page === '资产库' ? (
              <Assets key={assetFilter ? 'missing' : 'all'} missingIds={assetFilter?.ids} />
            ) : <Shots />}
          </div>
          {modal === 'settings' && (
            <Settings theme={theme} changeTheme={changeTheme} key={p?.id} close={() => show(undefined)} />
          )}
          {modal === 'jobs' && <Jobs close={() => show(undefined)} />}
          {typeof modal === 'object' && <ExportStatus id={modal.exportId} close={() => show(undefined)} />}
          {modal === 'help' && <Help close={() => show(undefined)} />}
        </div>
      </StudioPortal.Provider>
    </Context.Provider>
  )
}

const formats = { '16:9': '横屏', '9:16': '竖屏', '1:1': '方形' }

const newProjectSchema = z.object({
  name: z.string().trim().max(120, '项目名称最多 120 个字'),
  ratio: z.enum(ratios),
})
function NewProject() {
  const { run, busy } = useWork()
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(newProjectSchema),
    defaultValues: { name: '', ratio: ratios[0] },
  })
  return (
    <form
      noValidate
      className="zf-create"
      onSubmit={handleSubmit(async ({ name, ratio }) => {
        await run({ op: 'new', name: name || '未命名项目', ratio })
      })}
    >
      <FieldGroup>
        <TextField
          label="项目名称"
          {...register('name')}
          placeholder="未命名项目"
          maxLength={120}
          error={errors.name?.message}
        />
        <Field>
          <FieldTitle>画幅</FieldTitle>
          <Controller
            name="ratio"
            control={control}
            render={({ field }) => (
              <ToggleGroup
                type="single"
                variant="frames"
                value={field.value}
                aria-label="画幅"
                onValueChange={(v) => {
                  if (v) field.onChange(v)
                }}
              >
                {ratios.map((r) => (
                  <ToggleGroupItem key={r} value={r}>
                    <span aria-hidden="true" className="zf-aspect" data-ratio={r} />
                    {formats[r]} <small>{r}</small>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          />
        </Field>
        <footer>
          <Button type="submit" disabled={busy || isSubmitting} size="lg" className="zf:w-full">
            创建项目
          </Button>
        </footer>
      </FieldGroup>
    </form>
  )
}

function Home() {
  const { snapshot: s, run, busy } = useWork()
  const [copy, rename] = useState<Summary>()
  const [editingId, edit] = useState<string>()
  const editing = s.projects.find((p) => p.id === editingId)
  const [deleting, remove] = useState<Summary>()
  const [creating, create] = useState(false)
  const [search, filter] = useState('')
  if (!s.projects.length)
    return (
      <div className="zf-first">
        <h1>新建项目</h1>
        <NewProject />
      </div>
    )
  const projects = s.projects.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <div className="zf-home">
      <div className="zf-bar">
        <h1>
          最近项目 <small>{s.projects.length}</small>
        </h1>
        <div className="zf-row">
          <label className="zf-search">
            <Search aria-hidden />
            <Input
              type="search"
              aria-label="搜索项目"
              placeholder="搜索项目"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
          <Button onClick={() => create(true)}>
            <Plus data-icon="inline-start" />
            新建项目
          </Button>
        </div>
      </div>
      {creating && (
        <Modal title="新建项目" close={() => create(false)}>
          <NewProject />
        </Modal>
      )}
      <div className={cardGrid}>
        {projects.map((p) => (
          <article
            key={p.id}
            className="zf-project zf:relative zf:grid zf:min-w-0 zf:grid-cols-[minmax(0,1fr)_auto] zf:items-center zf:gap-x-2 zf:gap-y-0.5"
          >
            <div className="zf-cover zf:col-span-2 zf:mb-1.5 zf:grid zf:place-items-center zf:rounded-md zf:border zf:border-solid zf:border-border">
              {p.cover ? (
                <img alt="" src={mediaUrl(s.workspace, p.id, p.cover)} loading="lazy" />
              ) : (
                <Film aria-hidden />
              )}
              <Badge variant="media">{p.ratio}</Badge>
            </div>
            <strong className="zf-name">{p.name}</strong>
            <Button
              variant="ghost"
              size="auto"
              className="zf-project-open zf:absolute zf:inset-0 zf:h-full zf:w-full"
              onClick={() => run({ op: 'open', project: p.id })}
              aria-label={'打开项目「' + p.name + '」'}
              title={p.name}
            />
            <div className="zf:relative zf:flex">
              <ItemActions
                kind="项目"
                name={p.name}
                edit={() => edit(p.id)}
                copy={() => rename(p)}
                remove={() => remove(p)}
              />
            </div>
            <small className="zf:col-span-2">
              {p.count} 个镜头　·　
              <When time={p.updated} />
            </small>
          </article>
        ))}
      </div>
      {!projects.length && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>没有找到匹配的项目</EmptyTitle>
          </EmptyHeader>
          <Button variant="outline" size="sm" onClick={() => filter('')}>
            清空搜索
          </Button>
        </Empty>
      )}
      {editing && <ProjectSettings project={editing} close={() => edit(undefined)} />}
      {deleting && (
        <DeleteDialog
          kind="项目"
          name={deleting.name}
          busy={busy}
          close={() => remove(undefined)}
          confirm={() => run({ op: 'archiveProject', project: deleting.id, revision: deleting.revision })}
        />
      )}
      {copy && (
        <NameDialog
          title="复制项目"
          label="副本名称"
          initial={copy.name + ' 副本'}
          note="复制剧本、分镜和全部素材，任务记录和导出文件仍留在原项目。"
          action={busy ? '正在复制…' : '创建副本'}
          busy={busy}
          onSave={(name) => run({ op: 'copy', project: copy.id, name })}
          close={() => rename(undefined)}
        />
      )}
    </div>
  )
}

const concurrencyLabels = { image: '图片', video: '视频', render: '一键成片' }

function ConcurrencySettings() {
  const { snapshot, busy, run } = useWork()
  return (
    <section>
      <strong>任务并发数</strong>
      <FieldGroup className="zf:grid zf:grid-cols-3 zf:gap-3 zf:@max-[420px]:grid-cols-1">
        {(['image', 'video', 'render'] as const).map((kind) => (
          <Field key={kind} data-disabled={busy}>
            <FieldTitle>{concurrencyLabels[kind]}</FieldTitle>
            <Choice
              label={concurrencyLabels[kind] + '并发数'}
              disabled={busy}
              value={String(snapshot.concurrency[kind])}
              onValueChange={(value) => void run({ op: 'concurrency', kind, value: Number(value) })}
              options={Array.from({ length: maxConcurrency[kind] }, (_, index) => ({
                value: String(index + 1),
                label: String(index + 1) + (index + 1 === defaultConcurrency[kind] ? '（默认）' : ''),
              }))}
            />
          </Field>
        ))}
      </FieldGroup>
      <small>所有项目共用。超出上限的任务会排队，调低上限不会中断进行中的任务。</small>
    </section>
  )
}

function Settings({
  close,
  theme,
  changeTheme,
}: {
  close: () => void
  theme: Theme
  changeTheme: (next: Theme) => void
}) {
  const { p, snapshot, modelError, updateModels, models } = useWork()
  const available = {
    图片: [...new Set([...models.image, ...models.edit])],
    视频: models.video,
  }
  const workspaceSettings = (
    <>
      <section>
        <Field>
          <FieldTitle>工作台外观</FieldTitle>
          <ToggleGroup
            type="single"
            aria-label="工作台外观"
            className="zf:w-full"
            value={theme}
            onValueChange={(v) => {
              if (v === 'auto' || v === 'light' || v === 'dark') changeTheme(v)
            }}
          >
            <ToggleGroupItem value="auto">
              <Monitor data-icon="inline-start" />
              {snapshot.plugin ? '跟随桌面端' : '跟随系统'}
            </ToggleGroupItem>
            <ToggleGroupItem value="light">
              <Sun data-icon="inline-start" />
              浅色
            </ToggleGroupItem>
            <ToggleGroupItem value="dark">
              <Moon data-icon="inline-start" />
              深色
            </ToggleGroupItem>
          </ToggleGroup>
        </Field>
      </section>
      <ConcurrencySettings />
      <section>
        <div className="zf-between">
          <strong>API 密钥</strong>
          <Button asChild variant="outline" size="sm" className="zf:no-underline">
            <a href="https://zhengshuyun.com/console/api-keys" target="_blank" rel="noopener noreferrer">
              获取 API 密钥
            </a>
          </Button>
        </div>
        {snapshot.plugin ? <p>使用桌面端当前选中的密钥，可在账号设置中切换。</p> : <KeyForm />}
        <div className="zf-between">
          <strong>可用模型</strong>
          <Button variant="ghost" size="icon-sm" title="刷新模型" aria-label="刷新模型" onClick={() => void updateModels(true)}>
            <RefreshCw />
          </Button>
        </div>
        {modelError ? (
          <p className="zf-fail">{modelError}</p>
        ) : (
          <dl className="zf:m-0 zf:grid zf:gap-2 zf:text-sm">
            {Object.entries(available).map(([label, names]) => (
              <div key={label} className="zf:grid zf:grid-cols-[3em_minmax(0,1fr)] zf:gap-2">
                <dt className="zf:text-muted-foreground">{label}</dt>
                <dd className="zf:m-0 zf:wrap-anywhere">{names.join('、') || '暂无'}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </>
  )
  if (p) return <ProjectSettings close={close}>{workspaceSettings}</ProjectSettings>
  return (
    <Modal title="工作台设置" close={close}>
      {workspaceSettings}
      <StorageSettings />
    </Modal>
  )
}

// 与整数云网关的 ApiKeyFormat 一致，避免把输入中的半截 Key 写入本机。
const keySchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^sk-[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15}$/, '请填写完整的 API 密钥'),
})

function KeyForm() {
  const { updateModels, report } = useWork()
  const [saved, setSaved] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(keySchema),
    defaultValues: { key: '' },
    shouldFocusError: false,
  })
  const save = handleSubmit(async ({ key }) => {
    try {
      await call('/key', { key })
      reset()
      setSaved(true)
      await updateModels()
    } catch (error) {
      report(error)
    }
  })
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (!isSubmitting) void save()
      }}
    >
      <Input
        {...register('key', {
          onChange(event) {
            setSaved(false)
            clearErrors('key')
            if (event.target.value.trim().length >= 35) void save()
          },
          onBlur(event) {
            if (!isSubmitting && event.target.value.trim()) void save()
          },
        })}
        type="password"
        placeholder="粘贴 API 密钥，自动保存在本机"
        autoComplete="off"
        readOnly={isSubmitting}
        aria-label="API 密钥"
        aria-invalid={!!errors.key}
      />
      {errors.key ? (
        <span role="alert" className="zf-fail">
          {errors.key.message}
        </span>
      ) : (
        (isSubmitting || saved) && <small role="status">{saved ? '密钥已保存在本机' : '正在保存…'}</small>
      )}
    </form>
  )
}

const states = {
  queued: '排队中',
  running: '进行中',
  paused: '已暂停',
  cancelled: '已停止',
  failed: '失败',
  done: '已完成',
  review: '待核对',
}
type Job = Snapshot['jobs'][number]

function ResultFolder({ job, close }: { job: Job; close?: () => void }) {
  const { snapshot, send } = useWork()
  const Actions = close ? 'footer' : 'div'
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const path = [snapshot.root, job.project, job.result].join('/').replaceAll('/', snapshot.root.includes('\\') ? '\\' : '/')
  async function open() {
    setOpening(true)
    setError('')
    try {
      await send('/storage', { action: 'openResult', project: job.project, task: job.id })
      close?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setOpening(false)
    }
  }
  return (
    <>
      {error && (
        <div role="alert">
          <p className="zf-fail">{error}</p>
          <small className="zf-wrap">{path}</small>
        </div>
      )}
      <Actions className="zf-row">
        {close && <Button variant="outline" onClick={close}>关闭</Button>}
        <Button
          variant={close ? 'default' : 'outline'}
          size={close ? 'default' : 'sm'}
          title={path}
          aria-label="打开文件夹"
          disabled={opening}
          onClick={open}
        >
          <FolderOpen data-icon="inline-start" />
          打开文件夹
        </Button>
      </Actions>
    </>
  )
}

function ExportStatus({ id, close }: { id: string; close: () => void }) {
  const { snapshot, tasks } = useWork()
  const job = snapshot.jobs.find((t) => t.id === id)
  const done = job?.state === 'done' && job.result
  const pending = job?.state === 'queued' || job?.state === 'running'
  return (
    <Modal title={done ? '素材导出完成' : '导出素材'} close={close}>
      {job && <p>{job.title}</p>}
      {done ? (
        <ResultFolder job={job} close={close} />
      ) : (
        <>
          <p role="status">
            {job ? job.message || states[job.state] : '找不到这条导出记录，请查看任务列表。'}
            {pending && '，关闭窗口后会继续在后台导出。'}
          </p>
          <footer>
            <Button variant="outline" onClick={close}>关闭</Button>
            <Button onClick={tasks}>查看任务</Button>
          </footer>
        </>
      )}
    </Modal>
  )
}

function Jobs({ close }: { close: () => void }) {
  const { snapshot, run, busy } = useWork()
  const [filter, choose] = useState('all')
  const list = snapshot.jobs.filter(({ state }) => {
    if (filter === 'done') return state === 'done'
    if (filter === 'live') return state === 'queued' || state === 'running'
    if (filter === 'errors') return ['failed', 'paused', 'review'].includes(state)
    return true
  })
  const action = (t: Job, op: 'stop' | 'resume') =>
    run({ op, project: t.project, task: t.id })
  return (
    <Modal title="任务记录" style="zf-form zf-jobs" close={close}>
      <ToggleGroup
        type="single"
        aria-label="任务筛选"
        value={filter}
        onValueChange={(v) => {
          if (v) choose(v)
        }}
        className="zf:w-full"
      >
        <ToggleGroupItem value="all">全部</ToggleGroupItem>
        <ToggleGroupItem value="live">处理中</ToggleGroupItem>
        <ToggleGroupItem value="done">已完成</ToggleGroupItem>
        <ToggleGroupItem value="errors">异常</ToggleGroupItem>
      </ToggleGroup>
      <div key={filter} className="zf-modal-list">
        {!list.length && <Empty className="zf:m-auto">暂无任务</Empty>}
        {list.map((t) => (
          <section key={t.id}>
            <div className="zf-between">
              <strong className="zf:truncate" title={t.label}>{t.label}</strong>
              <Badge variant="secondary" className={cn('zf-state', t.state)}>
                {states[t.state]} {t.state === 'running' && t.progress !== undefined ? t.progress + '%' : ''}
              </Badge>
            </div>
            {t.state === 'running' && t.progress !== undefined && (
              <Progress aria-label={t.label + '进度'} value={t.progress} />
            )}
            <small>
              {t.title} · <When time={t.created} />
            </small>
            {(t.model || t.remote) && <p className="zf-wrap">{t.model} {t.remote}</p>}
            {t.message && <p className="zf-fail">{t.message}</p>}
            {['paused', 'review'].includes(t.state) && (
              <small>恢复会沿用原请求或任务号。停止跟踪不会撤销已提交的生成或扣费。</small>
            )}
            {t.kind === 'render' && t.result && (
              <video preload="none" controls src={mediaUrl(snapshot.workspace, t.project, t.result)} />
            )}
            {t.state === 'done' && t.result && <ResultFolder job={t} />}
            {['queued', 'paused', 'review'].includes(t.state) && (
              <div className="zf-row">
                {t.state !== 'queued' && (
                  <Button variant="outline" disabled={busy} onClick={() => action(t, 'resume')}>
                    恢复原任务
                  </Button>
                )}
                <Button variant="outline" disabled={busy} onClick={() => action(t, 'stop')}>
                  {t.state === 'queued' ? '停止排队' : '停止本地跟踪'}
                </Button>
              </div>
            )}
          </section>
        ))}
      </div>
    </Modal>
  )
}
