/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useRef, useState } from 'react'
import { FolderOpen, ImageIcon, Upload as UploadIcon, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWork } from '@/work'
import { mediaUrl, type Media, type Snapshot, type Version } from '../../../shared/studio.ts'

export function Upload({
  id,
  kind,
  title,
  frame,
  done,
}: {
  id?: string
  kind: Media | 'audio'
  title: string
  frame?: boolean
  done?: (file: string) => void
}) {
  const { at, refresh, send } = useWork()
  const input = useRef<HTMLInputElement>(null)
  const [loading, set] = useState(false)
  const [error, fail] = useState('')
  const Icon = frame ? (kind === 'video' ? Video : ImageIcon) : UploadIcon
  async function upload(file: File) {
    fail('')
    set(true)
    try {
      const params = new URLSearchParams({
        kind,
        id: id ?? '',
        name: file.name,
        project: at.project,
        episode: at.episode,
        revision: String(at.revision),
      })
      const result = await send<{ file: string }>('/upload?' + params, undefined, file)
      await refresh()
      done?.(result.file)
    } catch (e) {
      fail(String(e))
    } finally {
      set(false)
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        ref={input}
        accept={
          kind === 'audio' ? '.mp3,.m4a,.wav,.ogg' : kind === 'video' ? '.mp4,.webm,.mov' : '.jpg,.jpeg,.webp,.png'
        }
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file)
        }}
      />
      <Button
        variant="outline"
        size={frame ? 'auto' : 'default'}
        className={frame ? 'zf-frame' : undefined}
        disabled={loading}
        onClick={() => input.current?.click()}
      >
        <Icon data-icon="inline-start" />
        {loading ? '导入中…' : title}
      </Button>
      {error && (
        <span role="alert" className="zf-fail">
          {error}
        </span>
      )}
    </>
  )
}
export function FileView({
  file,
  kind,
  name,
  full = false,
}: {
  file: string
  kind: Media
  name: string
  full?: boolean
}) {
  const { p, snapshot } = useWork()
  const src = mediaUrl(snapshot.workspace, p.id, file)
  return kind === 'image' ? (
    <img key={src} src={src} loading="lazy" alt={name} />
  ) : (
    <video key={src} src={src} aria-label={name} playsInline preload="metadata" controls={full} muted={!full} />
  )
}
export function When({ time }: { time: number }) {
  return (
    <time dateTime={new Date(time).toISOString()}>
      {new Date(time).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })}
    </time>
  )
}
export function VersionInfo({ value }: { value: Version }) {
  return (
    <>
      <small>
        {value.model} · <When time={value.created} />
      </small>
      <p className="zf-wrap">{value.prompt}</p>
    </>
  )
}

export function ResultFolder({ job, close }: { job: Snapshot['jobs'][number]; close?: () => void }) {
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
