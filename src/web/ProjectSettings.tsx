/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Check, ChevronDown, LoaderCircle } from 'lucide-react'
import { ratios, type Catalog, type Settings, type Summary } from '../shared/studio.ts'
import { useWork } from '@/work'
import { Modal } from '@/components/common/modal'
import { Choice, ModelSelect } from '@/components/common/choice'
import { TextField, modelFields, requiredName } from '@/components/common/form'
import { fieldGrid } from '@/components/common/layout'
import { FieldGroup, Field, FieldTitle } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { StorageSettings } from './StorageSettings.tsx'
import { StylePresets } from './StylePresets.tsx'

const labels = { image: '生图', edit: '参考图编辑', video: '视频' }
const modelKinds = Object.keys(labels) as (keyof Catalog)[]
const settingsSchema = z.object({
  name: requiredName,
  style: z.string().trim(),
  ratio: z.enum(ratios),
  models: modelFields,
})

function same(a: Settings, b: Settings) {
  return (
    a.name === b.name && a.style === b.style && a.ratio === b.ratio &&
    modelKinds.every((k) => a.models[k] === b.models[k])
  )
}

export function ProjectSettings({ close, project, children, styleOnly = false }: {
  close: () => void
  project?: Summary
  children?: ReactNode
  styleOnly?: boolean
}) {
  const { p: current, at, models, busy, run } = useWork()
  const p = project ?? current
  const [saved, setSaved] = useState<Settings>(() => ({
    name: p.name, style: p.style, ratio: p.ratio, models: p.models,
  }))
  const {
    register,
    control,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(settingsSchema), defaultValues: saved })
  const style = useWatch({ control, name: 'style' })
  const timer = useRef<number>(undefined)
  const composing = useRef(false)
  const notice = useRef<HTMLDivElement>(null)
  const [request, setRequest] = useState<'waiting' | 'save'>()
  const [closing, setClosing] = useState(false)
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed' | 'conflict'>('idle')
  const pending = !!request || isSubmitting
  const failed = status === 'failed' || status === 'conflict'
  function saveNow() {
    window.clearTimeout(timer.current)
    setRequest('save')
  }
  function requestClose() {
    if (!pending && !failed) return close()
    setClosing(true)
    if (request === 'waiting') saveNow()
  }
  const textEvents = {
    onChange() {
      window.clearTimeout(timer.current)
      setRequest('waiting')
      if (!composing.current) timer.current = window.setTimeout(saveNow, 500)
    },
    onBlur() {
      if (request === 'waiting') saveNow()
    },
  }
  const select = (change: (value: string) => void) => (value: string) => {
    change(value)
    saveNow()
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => {
    if (pending) return
    if (failed) {
      setClosing(false)
      notice.current?.scrollIntoView({ block: 'nearest' })
    } else if (closing) close()
  }, [closing, failed, pending, close])

  // 上次写入和快照刷新结束后，再用最新的项目版本保存期间发生的修改。
  useEffect(() => {
    if (request !== 'save' || isSubmitting || busy) return
    setRequest(undefined)
    void handleSubmit(async (values) => {
      if (!same(values, saved) && !same(values, p)) {
        if (!same(p, saved)) {
          setStatus('conflict')
          return
        }
        const ok = project
          ? await run({ op: 'editProject', project: project.id, revision: project.revision, values })
          : await run({ op: 'settings', values: styleOnly ? { style: values.style } : values }, at)
        if (!ok) {
          setStatus('failed')
          return
        }
      }
      setSaved(values)
      setStatus('saved')
    }, () => setStatus('failed'))()
  }, [request, isSubmitting, busy, handleSubmit, saved, p, project, run, at, styleOnly])

  useEffect(() => {
    if (pending || failed || same(p, saved)) return
    const values = { name: p.name, style: p.style, ratio: p.ratio, models: p.models }
    setSaved(values)
    reset(values)
    setStatus('idle')
  }, [p, saved, pending, failed, reset])

  const title = (
    <span className="zf-between">
      {styleOnly ? '画面风格' : project ? '编辑项目' : '项目设置'}
      <small role="status" className="zf-row zf:font-normal">
        {pending ? (
          <>
            <LoaderCircle aria-hidden className="zf:motion-safe:animate-spin" />
            保存中…
          </>
        ) : failed ? (
          <span className="zf-fail">修改未保存</span>
        ) : status === 'saved' ? (
          <span className="zf-saved zf-row" onAnimationEnd={() => setStatus('idle')}>
            <Check aria-hidden />
            已保存
          </span>
        ) : '自动保存'}
      </small>
    </span>
  )
  return (
    <Modal title={title} close={requestClose}>
      <form
        noValidate
        onCompositionStart={() => {
          composing.current = true
          window.clearTimeout(timer.current)
        }}
        onCompositionEnd={() => {
          composing.current = false
          textEvents.onChange()
        }}
        onSubmit={(event) => {
          event.preventDefault()
          saveNow()
        }}
      >
        {failed && !pending && (
          <div className="zf-row" role="alert" ref={notice}>
            {status === 'conflict' && <small>其他入口已修改项目设置，请重新打开核对。</small>}
            {status === 'failed' && !errors.name && (
              <Button variant="link" size="auto" onClick={saveNow}>重试</Button>
            )}
            <Button variant="link" size="auto" onClick={close}>放弃未保存的修改</Button>
          </div>
        )}
        <FieldGroup className="zf:gap-4">
          {!styleOnly && (
            <div className={fieldGrid}>
              <TextField label="项目名称" {...register('name', textEvents)} required error={errors.name?.message} />
              <Field>
                <FieldTitle>画幅</FieldTitle>
                <Controller
                  control={control}
                  name="ratio"
                  render={({ field }) => (
                    <Choice
                      label="画幅"
                      value={field.value}
                      onValueChange={select(field.onChange)}
                      options={ratios}
                    />
                  )}
                />
              </Field>
            </div>
          )}
          <Field>
            <StylePresets
              label={styleOnly ? '所有分集共用' : undefined}
              value={style}
              onChange={(next) => {
                setValue('style', next)
                saveNow()
              }}
            />
            <details className="zf:group zf:rounded-md zf:bg-muted">
              <summary className="zf:flex zf:h-9 zf:cursor-pointer zf:items-center zf:justify-between zf:rounded-md zf:px-3 zf:text-[13px] zf:font-medium zf:hover:bg-accent">
                高级配置
                <ChevronDown aria-hidden className="zf:text-muted-foreground zf:motion-safe:transition-transform zf:group-open:rotate-180" />
              </summary>
              <label className="zf:px-3 zf:pt-1 zf:pb-3">
                风格提示词
                <Textarea
                  {...register('style', textEvents)}
                  rows={3}
                  placeholder="选择上方风格，或自己描述画面质感、配色和光线"
                />
              </label>
            </details>
          </Field>
          {!styleOnly && (
            <div className={fieldGrid}>
              {modelKinds.map((k) => (
                <Field key={k}>
                  <FieldTitle>默认{labels[k]}模型</FieldTitle>
                  <Controller
                    name={`models.${k}`}
                    control={control}
                    render={({ field }) => (
                      <ModelSelect
                        label={'默认' + labels[k] + '模型'}
                        value={field.value}
                        onValueChange={select(field.onChange)}
                        models={models[k]}
                        placeholder="生成时选择"
                      />
                    )}
                  />
                </Field>
              ))}
            </div>
          )}
        </FieldGroup>
      </form>
      {children}
      {!project && !styleOnly && <StorageSettings blocked={pending || failed} />}
    </Modal>
  )
}
