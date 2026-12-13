/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash } from 'node:crypto'
import { openAsBlob } from 'node:fs'
import { basename, extname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { endpoints } from '../shared/studio.ts'
import type { Catalog, Media } from '../shared/studio.ts'
import { check, local } from '../core/store.ts'

export const origin = 'https://zhengshuyun.com'
export function checkOrigin() {
  const override = process.env.DSH_DESKTOP_DEV_APP === '1' && process.env.ZHENGSHUYUN_API_ORIGIN
  check(!override || URL.parse(override)?.href === origin + '/', '视频工作台仅支持整数云线上服务')
}
export type Credential = (signal: AbortSignal) => Promise<string>
export const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex')
export type MediaRequest = {
  kind: Media
  model: string
  prompt: string
  references: string[]
  size?: string
  seconds?: number
  quality?: string
}
export class RequestIssue extends Error {
  state: 'failed' | 'paused' | 'review'
  constructor(state: RequestIssue['state'], message: string) {
    super(message)
    this.state = state
  }
}
export function safeError(err: unknown) {
  return (err instanceof Error ? err.message : String(err))
    .replace(/(Bearer\s+|sk-)[\w.-]+/gi, '[已隐藏]')
    .replace(/https?:\/\/[^\s"]+\?[^\s"]+/gi, '[临时链接]')
}

// 生成请求必须携带原任务 ID，恢复时由整数云识别同一次提交。
type Submission = { taskId: string; body: FormData | Record<string, string> }

async function request(
  path: string,
  key: string,
  signal: AbortSignal,
  action: 'query' | 'download' | Submission = 'query',
) {
  const submission = typeof action === 'object' ? action : undefined
  const body = submission?.body
  const download = action === 'download'
  const result = await fetch(origin + path, {
    method: submission ? 'POST' : 'GET',
    headers: {
      authorization: 'Bearer ' + key,
      ...(body && !(body instanceof FormData) && { 'content-type': 'application/json' }),
      ...(submission && { 'Idempotency-Key': submission.taskId }),
    },
    body: body instanceof FormData ? body : JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(body ? 600000 : download ? 300000 : 60000)]),
    redirect: 'manual',
  })
  if (download && [301, 302, 303, 307, 308].includes(result.status)) {
    const location = result.headers.get('location')
    check(location, '视频缺少下载地址')
    return signed(new URL(location, origin).href, signal)
  }
  if (!result.ok) {
    const text = await result.text()
    let code: string | undefined
    let message = text
    try {
      const error = JSON.parse(text)?.error
      code = error?.code
      message = error?.message ?? text
    } catch {
      /* 网关也可能直接返回纯文本错误。 */
    }
    const state =
      code === 'media_pending_review'
        ? 'review'
        : result.status >= 500 || [408, 409, 429].includes(result.status)
          ? 'paused'
          : 'failed'
    const detail = String(message).replaceAll(key, '[已隐藏]')
    throw new RequestIssue(state, `HTTP ${result.status} ${code ?? ''} ${detail}`)
  }
  return result
}

// 签名文件链接在独立请求下载，绝不把平台密钥转发给存储服务。
async function signed(url: string, signal: AbortSignal) {
  for (let i = 0; i < 5; i++) {
    check(new URL(url).protocol === 'https:', '下载地址必须使用 HTTPS')
    const r = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.any([signal, AbortSignal.timeout(300000)]),
    })
    if (r.ok) return r
    if (!r.headers.get('location') || r.status < 300 || r.status >= 400)
      throw new Error('素材下载失败 HTTP ' + r.status)
    url = new URL(r.headers.get('location')!, url).href
  }
  throw new Error('下载重定向次数过多')
}
async function catalog(key: string, signal: AbortSignal) {
  const { data } = (await (await request('/v1/models', key, signal)).json()) as {
    data: { id: string; supported_endpoints?: string[] }[]
  }
  check(Array.isArray(data), '模型目录返回格式错误')
  return Object.fromEntries(
    Object.entries(endpoints).map(([kind, endpoint]) => [
      kind,
      data.filter((row) => row.supported_endpoints?.includes(endpoint)).map((row) => row.id),
    ]),
  ) as Catalog
}

// 每个工作台只保留当前 Key 的一份目录。并发读取共享请求，单个页面断开不影响其他调用方。
export class ModelCatalog {
  private entry?: { id: string; expires?: number; result: Promise<Catalog>; controller: AbortController }

  clear() {
    this.entry?.controller.abort()
    this.entry = undefined
  }

  async read(key: string, signal: AbortSignal, refresh = false) {
    signal.throwIfAborted()
    const id = fingerprint(key)
    let entry = this.entry
    const expired = entry?.expires !== undefined && (entry.expires <= Date.now() || refresh)
    if (!entry || entry.id !== id || expired) {
      this.clear()
      const controller = new AbortController()
      entry = { id, result: catalog(key, controller.signal), controller }
      this.entry = entry
    }
    let models: Catalog
    try {
      models = await entry.result
      entry.expires ??= Date.now() + 10 * 60_000
    } catch (error) {
      if (this.entry === entry) this.clear()
      throw error
    }
    signal.throwIfAborted()
    check(this.entry === entry, '模型列表已变化，请重新读取')
    return models
  }
}

function reference(project: string, file: string) {
  const type = ({ '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' } as Record<string, string>)[
    extname(file)
  ]
  check(type, '参考图仅支持 PNG、JPEG 或 WebP')
  return openAsBlob(local(project, file), { type })
}
export async function image(project: string, id: string, spec: MediaRequest, key: string, signal: AbortSignal) {
  const { model, prompt, references, size, quality } = spec
  const params = { model, prompt, ...(size && { size }), ...(quality && { quality }) }
  let payload: Submission['body'] = params
  if (references.length) {
    const form = new FormData()
    for (const [name, value] of Object.entries(params)) form.append(name, value)
    for (const file of references)
      form.append(references.length === 1 ? 'image' : 'image[]', await reference(project, file), basename(file))
    payload = form
  }
  const path = references.length ? endpoints.edit : endpoints.image
  const res = await request(path, key, signal, { taskId: id, body: payload })
  if (res.status === 202) throw new RequestIssue('paused', '原请求仍在处理中，请稍后恢复取件')
  const output = (await res.json()) as { data?: { url?: string; b64_json?: string }[] }
  const pic = output.data?.[0]
  if (pic?.b64_json) return new Response(Buffer.from(pic.b64_json, 'base64'))
  check(pic?.url, '生图响应缺少成品')
  return signed(pic.url, signal)
}
type Video = { id: string; status: string; progress?: number; error?: { message: string } }
export async function video(
  project: string,
  id: string,
  spec: MediaRequest,
  key: string,
  signal: AbortSignal,
  remote: string | undefined,
  progress: (remote: string, percent: number) => Promise<void>,
) {
  let job: Video | undefined
  if (!remote) {
    const form = new FormData()
    form.append('model', spec.model)
    form.append('prompt', spec.prompt)
    if (spec.seconds) form.append('seconds', String(spec.seconds))
    if (spec.size) form.append('size', spec.size)
    const file = spec.references[0]
    if (file) form.append('input_reference', await reference(project, file), basename(file))
    const res = await request(endpoints.video, key, signal, { taskId: id, body: form })
    job = (await res.json()) as Video
    check(typeof job?.id === 'string' && job.id.trim(), '视频响应缺少任务号，请稍后恢复原任务')
    remote = job.id.trim()
    await progress(remote, job.progress ?? 0)
  }
  const path = endpoints.video + '/' + encodeURIComponent(remote)
  while (!signal.aborted) {
    job ??= (await (await request(path, key, signal)).json()) as Video
    if (job.status === 'completed') return request(path + '/content', key, signal, 'download')
    if (job.status === 'failed') throw new RequestIssue('failed', job.error?.message || '视频生成失败')
    check(job.status === 'queued' || job.status === 'in_progress', '未知视频状态 ' + job.status)
    await progress(remote, job.progress ?? 0)
    await delay(5000, undefined, { signal })
    job = undefined
  }
  throw signal.reason
}
