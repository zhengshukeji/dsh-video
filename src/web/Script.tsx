/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { cn } from '@/lib/utils'
import { panel } from '@/components/common/layout'
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowRight, BookOpen, Check, FileText, Info, LoaderCircle, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldTitle } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { StudioPortal } from '@/components/ui/portal'
import { useWork } from '@/work'
import { BurstButton } from '@/components/common/burst-button'
import { Choice } from '@/components/common/choice'
import { TextField } from '@/components/common/form'
import { Modal } from '@/components/common/modal'
import { ProjectSettings } from './ProjectSettings.tsx'
import { StyleButton } from './StylePresets.tsx'
import { ScriptHistory, type ScriptPreview } from './ScriptHistory.tsx'
import { exampleScript } from './script-example.ts'
import { missingShotAssets, studioTitle, textModes as modes, type DraftReview, type Location, type TextMode } from '../shared/studio.ts'

const formats = ['自由创作', '剧情短片', '连载短剧', '产品广告', '知识科普', '生活记录'] as const
const examples: Record<typeof formats[number], string> = {
  自由创作: '海边照相馆打烊前，来了最后一位客人。',
  剧情短片: '女孩在末班车上发现，司机竟是失踪多年的父亲。',
  连载短剧: '每到午夜，旧相机会拍到明天。第一集，照片里出现了两个我。',
  产品广告: '给通勤族介绍一款能单手打开的防漏咖啡杯。',
  知识科普: '用小朋友能听懂的方式，讲讲雨后为什么会出现彩虹。',
  生活记录: '记录一家早餐铺从凌晨备料到迎来第一位客人的过程。',
}
const lengths = ['自动', '15 秒', '30 秒', '1 分钟', '3 分钟', '自定义'] as const
const creationSchema = z.object({
  format: z.enum(formats),
  length: z.enum(lengths),
  seconds: z.string(),
  instruction: z.string(),
}).refine(
  ({ length, seconds }) => length !== '自定义' || (Number.isSafeInteger(Number(seconds)) && Number(seconds) > 0),
  { path: ['seconds'], message: '请输入大于 0 的整数秒数' },
)

type SaveStatus = 'idle' | 'saving' | 'saved' | { error: string }

export type ScriptDraft = { script: string; saved: string }

export type StudioChat = {
  sessionId: string
  model?: string
  review?: DraftReview
  send(text: string, requestId: string): Promise<void>
}

export function Script({ drafts, chat, ready, queueReview, reviewed }: {
  drafts: Map<string, ScriptDraft>
  chat?: StudioChat
  ready?: string
  queueReview: (review: DraftReview) => void
  reviewed: (id: string) => void
}) {
  const { p, ep, at, send, busy, unsaved, snapshot, refresh, run, report, tab } = useWork()
  const creationId = useId()
  const scriptFile = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  // 保留手写正文和编辑前的底稿，切回原分集时仍由用户决定如何处理冲突。
  const draftKey = JSON.stringify([snapshot.root, at.project, at.episode])
  const [script, set] = useState(() => drafts.get(draftKey)?.script ?? ep.script)
  const [saved, record] = useState(() => drafts.get(draftKey)?.saved ?? ep.script)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const pending = saveStatus === 'saving'
  const saveError = typeof saveStatus === 'object' ? saveStatus.error : ''
  const model = chat?.model ?? snapshot.textModel
  const [sent, setSent] = useState<string>()
  const { control, register, handleSubmit, getValues, formState: { errors } } = useForm<z.infer<typeof creationSchema>>({
    resolver: zodResolver(creationSchema),
    defaultValues: { format: '自由创作', length: '自动', seconds: '', instruction: '' },
  })
  const [format, length] = useWatch({ control, name: ['format', 'length'] })
  const [styleOpen, setStyleOpen] = useState(false)
  const [mode, selectMode] = useState<TextMode>()
  const nextSubmit = useRef<Partial<Record<TextMode, number>>>({})
  const portal = useContext(StudioPortal)
  const [notice, setNotice] = useState<{ id: number; text: string }>()
  const [preview, show] = useState<ScriptPreview>()
  const [deleting, confirmDelete] = useState(false)
  const [issue, fail] = useState('')
  const dirty = script !== saved
  useEffect(() => {
    unsaved.current = dirty ? script : undefined
    if (dirty) drafts.set(draftKey, { script, saved })
    else drafts.delete(draftKey)
    return () => {
      unsaved.current = undefined
    }
  }, [unsaved, script, saved, dirty, drafts, draftKey])
  // 写入成功后，旧快照不能覆盖刚保存的正文或触发版本冲突。
  const savedRevision = useRef(at.revision)
  const externalChange = !pending && at.revision >= savedRevision.current && saved !== ep.script
  const conflict = dirty && externalChange && script !== ep.script
  const aiDisabled = !!mode || pending || conflict
  const state = useRef({ script, saved, at, conflict })
  state.current = { script, saved, at, conflict }
  const sending = useRef<Promise<Location> | undefined>(undefined)
  function save() {
    const data = state.current
    if (sending.current) return sending.current
    if (data.conflict) throw new Error('其他入口已修改剧本，请先核对两个版本')
    if (data.script === data.saved) return Promise.resolve(data.at)
    setSaveStatus('saving')
    sending.current = send<Location>('/command', {
      at: data.at,
      cmd: { op: 'script', script: data.script, previous: data.saved },
    })
      .then(async (next) => {
        if (drafts.get(draftKey)?.script === data.script) drafts.delete(draftKey)
        savedRevision.current = next.revision
        record(data.script)
        state.current.saved = data.script
        state.current.at = next
        await refresh().catch(report)
        setSaveStatus('saved')
        return next
      })
      .finally(() => {
        sending.current = undefined
      })
    return sending.current
  }
  async function saveEdits() {
    try {
      return await save()
    } catch (err) {
      const { script, saved } = state.current
      setSaveStatus(script === saved ? 'idle' : { error: String(err) })
    }
  }
  function editScript(value: string) {
    set(value)
    setSaveStatus((status) => status === 'saving' ? status : 'idle')
    fail('')
  }
  useEffect(() => {
    if (!conflict && externalChange) {
      set(ep.script)
      record(ep.script)
      setSaveStatus('idle')
    }
  }, [ep.script, conflict, externalChange])
  useEffect(() => {
    if (!dirty || conflict || pending || saveError) return
    const timer = setTimeout(() => void saveEdits(), 700)
    return () => clearTimeout(timer)
  }, [script, dirty, pending, conflict, saveError])
  useEffect(
    () => () => {
      const current = state.current
      if (!current.conflict && current.script !== current.saved) {
        void (sending.current ?? Promise.resolve()).then(() => save()).catch(report)
      }
    },
    [],
  )
  async function generate(op: TextMode, brief = '') {
    if (aiDisabled || performance.now() < (nextSubmit.current[op] ?? 0)) return
    if (!chat) return setNotice({ id: Date.now(), text: '请在整数云桌面端的主会话中使用「' + modes[op] + '」' })
    if (!model) return setNotice({ id: Date.now(), text: '请先在主会话选择整数云模型' })
    // 只限制实际提交，动画和调试页提示仍能独立触发。
    nextSubmit.current[op] = performance.now() + 1000
    setNotice(undefined)
    selectMode(op)
    setSent(undefined)
    fail('')
    const instruction = getValues('instruction').trim()
    try {
      const target = await saveEdits()
      if (!target) {
        delete nextSubmit.current[op]
        return
      }
      const { request, id } = await send<{ request: string; id: string }>('/command', {
        cmd: { op: 'text', mode: op, session: chat.sessionId },
        at: target,
      })
      const workflow = op === 'write'
        ? '请按创作编号读取资料，按我在主会话里选择的方式制作。'
        : op === 'split'
          ? '保存拆解结果后等我确认，不自动追加分镜。'
          : '直接更新本集剧本，完成后停下。'
      const prompt = `请用${studioTitle}为《${p.name}》的「${ep.name}」${modes[op]}。${workflow}（创作编号 ${request}）`
      await chat.send([prompt, brief, instruction && '补充要求：' + instruction].filter(Boolean).join('\n'), id)
      if (op === 'split') queueReview({ id, workspace: snapshot.workspace, project: p.id, episode: ep.id })
      setSent(id)
    } catch (e) {
      delete nextSubmit.current[op]
      fail(e instanceof Error ? e.message : String(e))
    } finally {
      selectMode(undefined)
    }
  }
  useEffect(() => {
    if (!ready || preview || styleOpen || dirty || pending || mode) return
    let active = true
    void send<ScriptPreview>('/command', { at, cmd: { op: 'draft', id: ready } })
      .then((value) => {
        if (!active) return
        reviewed(ready)
        show(value)
      })
      .catch((err) => {
        if (!active) return
        reviewed(ready)
        report(err)
      })
    return () => { active = false }
  }, [ready, preview, styleOpen, dirty, pending, mode, at.revision, reviewed])
  const [appended, setAppended] = useState<{ start: number; end: number }>()
  useLayoutEffect(() => {
    // 拆解落库后才有新资产的 ID，只检查本次追加的镜头。
    if (!appended || ep.shots.length < appended.end) return
    const missing = missingShotAssets(p.assets, ep.shots.slice(appended.start, appended.end))
    if (missing.length) tab('资产库', missing.map((asset) => asset.id))
    else tab('分镜')
  }, [appended, ep.shots, p.assets, tab])
  const version = preview?.id && ep.history?.find((v) => v.id === preview.id)
  const draft = preview?.id ? ep.drafts.find((v) => v.id === preview.id) : undefined
  const breakdown = preview?.draft.shots
  const alreadyAdded = breakdown && draft?.applied
  const historyDisabled = dirty || pending || !!mode || busy
  function previewRecord(value: ScriptPreview) {
    if (value.id) reviewed(value.id)
    show(value)
  }
  function closePreview() {
    show(undefined)
    confirmDelete(false)
  }
  async function applyPreview(value: ScriptPreview) {
    const cmd = value.id ? { op: 'apply' as const, id: value.id } : { op: 'apply' as const, draft: value.draft }
    if (!(await run(cmd, value.at))) return
    if (value.draft.script !== undefined) {
      set(value.draft.script)
      record(value.draft.script)
      setSaveStatus('saved')
      fail('')
    } else {
      const start = ep.shots.length
      setAppended({ start, end: start + (value.draft.shots?.length ?? 0) })
    }
    closePreview()
  }
  const waiting = !ep.shots.length && ep.drafts.find(
    (item) => item.mode === 'split' && !item.applied && item.created >= (ep.currentVersion?.created ?? 0),
  )
  return (
    <>
      <div className="zf-bar">
        <h1>剧本</h1>
        <div className="zf-row zf-page-actions">
          <ScriptHistory disabled={historyDisabled} preview={previewRecord} />
          <Button variant="outline" disabled={historyDisabled} onClick={() => scriptFile.current?.click()}>
            <Upload data-icon="inline-start" />
            导入剧本
          </Button>
          {waiting ? (
            <Button
              disabled={historyDisabled}
              onClick={() => send<ScriptPreview>('/command', { at, cmd: { op: 'draft', id: waiting.id } })
                .then(previewRecord).catch(report)}
            >
              查看拆解结果<ArrowRight data-icon="inline-end" />
            </Button>
          ) : script.trim() ? (
            <Button disabled={aiDisabled || busy} onClick={() => generate('split')}>
              提取资产与分镜<ArrowRight data-icon="inline-end" />
            </Button>
          ) : (
            <Button type="submit" form={creationId} disabled={aiDisabled || busy}>
              生成剧本<ArrowRight data-icon="inline-end" />
            </Button>
          )}
          <input
            ref={scriptFile}
            type="file"
            hidden
            accept=".txt,.md,.markdown"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                const content = await file.text()
                if (!content.trim()) return fail('导入的剧本不能为空')
                const imported = { at, draft: { script: content } }
                if (state.current.script) show(imported)
                else await applyPreview(imported)
              } catch (err) {
                fail(String(err))
              }
            }}
          />
        </div>
      </div>
      <div className="zf-writing zf:grid zf:grid-cols-[minmax(0,1fr)_306px] zf:items-start zf:gap-[22px]">
        <article
          className={cn(
            panel,
            'zf-paper zf:grid zf:gap-[18px] zf:px-[26px] zf:py-[22px] zf:focus-within:border-ring',
          )}
        >
          <div className="zf-between">
            <strong className="zf:truncate" title={ep.name}>{ep.name}</strong>
            <small role="status" className="zf:flex zf:shrink-0 zf:items-center zf:gap-1 zf:tabular-nums">
              {conflict ? (
                <span className="zf:text-destructive">版本冲突</span>
              ) : saveError ? (
                <>
                  <span className="zf:text-destructive">保存失败</span>
                  <Button variant="link" size="auto" className="zf:text-xs" onClick={() => void saveEdits()}>
                    重试
                  </Button>
                </>
              ) : pending || dirty ? (
                <>
                  <LoaderCircle aria-hidden="true" className="zf:motion-safe:animate-spin" />
                  保存中…
                </>
              ) : saveStatus === 'saved' ? (
                <span
                  className="zf-saved zf:flex zf:items-center zf:gap-1"
                  onAnimationEnd={() => setSaveStatus('idle')}
                >
                  <Check aria-hidden="true" />
                  已保存
                </span>
              ) : (
                <span>{script.length} 字</span>
              )}
            </small>
          </div>
          <div className="zf:grid zf:min-w-0 zf:grid-cols-1">
            <Textarea
              ref={editor}
              className="zf:col-start-1 zf:row-start-1"
              aria-label="剧本正文"
              value={script}
              onChange={(e) => editScript(e.target.value)}
              readOnly={!!mode}
            />
            {!script && (
              <Empty className="zf:pointer-events-none zf:col-start-1 zf:row-start-1 zf:px-0 zf:py-8">
                <EmptyHeader>
                  <FileText aria-hidden />
                  <EmptyTitle>在这里写剧本</EmptyTitle>
                  <EmptyDescription>写下场景、动作和对白，或直接粘贴正文。</EmptyDescription>
                </EmptyHeader>
                <div className="zf-row zf:pointer-events-auto zf:justify-center">
                  <Button
                    variant="outline"
                    disabled={!!mode || conflict}
                    onClick={() => {
                      editScript(exampleScript)
                      editor.current?.focus()
                    }}
                  >
                    <BookOpen data-icon="inline-start" />
                    使用示例
                  </Button>
                </div>
              </Empty>
            )}
          </div>
          {conflict && (
            <section className="zf-fail">
              其他入口已修改剧本，请选择保留哪个版本。切换页面会保留手稿，关闭工作台前请处理冲突。
              <details>
                <summary>查看最新剧本</summary>
                <p>{ep.script}</p>
              </details>
              <div className="zf-row">
                <Button
                  variant="outline"
                  onClick={() => {
                    record(ep.script)
                    set(ep.script)
                    setSaveStatus('idle')
                    fail('')
                  }}
                >
                  载入最新
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    record(ep.script)
                    setSaveStatus('idle')
                    fail('')
                  }}
                >
                  保留我的修改
                </Button>
              </div>
            </section>
          )}
          {saveError && !conflict && (
            <p className="zf-fail" role="alert">
              {saveError}
            </p>
          )}
          {issue && (
            <p className="zf-fail" role="alert">
              {issue}
            </p>
          )}
        </article>
        <aside className={cn(panel, 'zf:grid zf:min-w-0 zf:gap-5 zf:p-5')}>
          <form
            id={creationId}
            className="zf:grid zf:min-w-0 zf:gap-3"
            noValidate
            onSubmit={handleSubmit(({ format, length, seconds }) => {
              const duration = length === '自定义' ? Number(seconds) + ' 秒' : length
              const brief = ['创作类型：' + format]
              if (duration !== '自动') brief.push('本集目标时长：' + duration)
              return generate('write', brief.join('\n'))
            })}
          >
            <h2>AI 创作</h2>
            <small className="zf:wrap-anywhere" role="status">
              {sent ? (
                <span key={sent} className="zf-saved" onAnimationEnd={() => setSent(undefined)}>已发送到主会话</span>
              ) : model ? '主会话　' + model : '使用桌面端主会话'}
            </small>
            <FieldGroup className="zf:gap-3">
              <label>
                {script.trim() ? '补充要求' : '创作想法'}（选填）
                <Textarea
                  rows={3}
                  {...register('instruction')}
                  placeholder={script.trim() ? '例如，保留原来的结局，让对白更自然。' : '例如，' + examples[format]}
                />
              </label>
              <div className="zf:grid zf:grid-cols-2 zf:gap-2">
                <Field>
                  <FieldTitle>创作类型</FieldTitle>
                  <Controller
                    control={control}
                    name="format"
                    render={({ field }) => (
                      <Choice label="创作类型" options={formats} value={field.value} onValueChange={field.onChange} />
                    )}
                  />
                </Field>
                <Field>
                  <FieldTitle>目标时长</FieldTitle>
                  <Controller
                    control={control}
                    name="length"
                    render={({ field }) => (
                      <Choice label="目标时长" options={lengths} value={field.value} onValueChange={field.onChange} />
                    )}
                  />
                </Field>
              </div>
              {length === '自定义' && (
                <TextField
                  label="本集总时长（秒）"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="例如 45"
                  error={errors.seconds?.message}
                  {...register('seconds')}
                />
              )}
              <Field>
                <div className="zf-between">
                  <FieldTitle>画面风格</FieldTitle>
                  <small>全项目生效</small>
                </div>
                <StyleButton value={p.style} open={() => setStyleOpen(true)} />
              </Field>
            </FieldGroup>
            {script.trim() && <small>生成、续写和润色会直接更新正文，原文可在「版本历史」恢复。</small>}
            <div className="zf:grid zf:grid-cols-2 zf:gap-2">
              <BurstButton
                effect="impact"
                type="submit"
                variant="outline"
                className="zf:col-span-full"
                disabled={aiDisabled}
              >
                {mode === 'write' ? '发送中…' : modes.write}
              </BurstButton>
              {script.trim() && (['continue', 'polish'] as const).map((op) => (
                <BurstButton
                  key={op}
                  effect={op === 'continue' ? 'energy' : 'glass'}
                  variant="outline"
                  disabled={aiDisabled}
                  onClick={() => generate(op)}
                >
                  {mode === op ? '发送中…' : modes[op]}
                </BurstButton>
              ))}
            </div>
          </form>
          {(script.trim() || ep.drafts.some((item) => item.mode === 'split')) && (
            <section className="zf:grid zf:gap-3 zf:border-t zf:border-border zf:pt-5">
              <div className="zf-between">
                <h2>剧本拆解</h2>
                <ScriptHistory breakdowns disabled={historyDisabled} preview={previewRecord} />
              </div>
              <small>提取角色、场景和道具，按剧情拆成镜头。预览确认后追加到本集分镜。</small>
              <BurstButton
                effect="clapper"
                variant="outline"
                disabled={aiDisabled || !script.trim()}
                onClick={() => generate('split')}
              >
                {mode === 'split' ? '发送中…' : modes.split}
              </BurstButton>
            </section>
          )}
        </aside>
      </div>
      {portal && createPortal(
        <div role="status" className="zf:pointer-events-none zf:absolute zf:inset-x-3 zf:bottom-6 zf:flex zf:justify-center">
          {notice && (
            <div
              key={notice.id}
              className="zf-saved zf:flex zf:items-center zf:gap-2 zf:rounded-lg zf:bg-primary zf:px-4 zf:py-2.5 zf:text-sm zf:text-primary-foreground zf:shadow-md"
              onAnimationEnd={() => setNotice(undefined)}
            >
              <Info aria-hidden className="zf:size-4 zf:shrink-0" />
              {notice.text}
            </div>
          )}
        </div>,
        portal,
      )}
      {styleOpen && <ProjectSettings styleOnly close={() => setStyleOpen(false)} />}
      {preview && (
        <Modal
          title={version ? '剧本版本 V' + version.number : breakdown ? '拆解预览' : preview.id ? '剧本预览' : '导入预览'}
          close={closePreview}
          style="zf-wide"
        >
          {draft && (
            <small className="zf:wrap-anywhere">
              {p.name} / {ep.name} · {modes[draft.mode]}{preview.draft.script && ' · ' + preview.draft.script.length + ' 字'}
            </small>
          )}
          {preview.draft.script !== undefined ? (
            <>
              {version && <small>恢复前会保留当前正文，资产和分镜不受影响。</small>}
              <p className="zf-wrap" tabIndex={0}>{preview.draft.script}</p>
            </>
          ) : (
            <>
              {alreadyAdded ? (
                <p>这份拆解结果已追加到分镜。</p>
              ) : ep.shots.length > 0 && (
                <p className="zf-warning">本集已有 {ep.shots.length} 个镜头。将追加 {breakdown?.length} 个镜头，请检查是否重复。</p>
              )}
              <h3>提取资产 · {preview.draft.assets?.length}</h3>
              {preview.draft.assets?.map((a, i) => (
                <p key={i}>
                  <strong>
                    {a.kind} / {a.name}
                  </strong>
                  　{a.description}
                </p>
              ))}
              <h3>追加分镜 · {preview.draft.shots?.length}</h3>
              {preview.draft.shots?.map((s, i) => (
                <section key={i}>
                  <strong>
                    {i + 1} · {s.description} · {s.seconds} 秒
                  </strong>
                  <p>{s.dialogue}</p>
                  <p>{s.prompt}</p>
                  <p>{s.motion}</p>
                  <small>{s.assets.join(' / ')}</small>
                </section>
              ))}
            </>
          )}
          <footer>
            {!version && preview.draft.script !== undefined && ep.script.trim() && preview.draft.script !== ep.script && (
              <small className="zf:basis-full">使用后将替换当前剧本，原文可在版本历史中恢复。</small>
            )}
            {preview.id && (
              <Button
                variant={deleting ? 'destructive' : 'danger-ghost'}
                className="zf:mr-auto"
                disabled={busy}
                onClick={async () => {
                  if (!deleting) return confirmDelete(true)
                  if (await run({ op: 'discardDraft', id: preview.id! }, preview.at)) closePreview()
                }}
              >
                {deleting ? '确认删除' : breakdown ? '删除记录' : '删除版本'}
              </Button>
            )}
            <Button variant="outline" onClick={closePreview}>{breakdown ? '关闭' : '取消'}</Button>
            {!alreadyAdded && (
              <Button disabled={historyDisabled} onClick={() => applyPreview(preview)}>
                {version ? '恢复此版本' : breakdown ? '复用同名资产并追加分镜' : '使用此剧本'}
              </Button>
            )}
          </footer>
        </Modal>
      )}
    </>
  )
}
