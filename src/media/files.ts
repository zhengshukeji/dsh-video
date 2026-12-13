/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createReadStream,
  createWriteStream,
  openSync,
  readSync,
  closeSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { check, dir, local, uuid } from '../core/store.ts'
import { reels } from '../core/editor.ts'
import type { Project } from '../shared/studio.ts'

export type FileKind = 'image' | 'video' | 'audio'
const types: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
}
function extension(file: string, kind: FileKind) {
  const fd = openSync(file, 'r')
  const b = Buffer.alloc(16)
  try {
    check(readSync(fd, b) >= 12, '素材内容不完整')
  } finally {
    closeSync(fd)
  }
  const head = b.toString('latin1')
  if (kind === 'image') {
    if (b.readUInt16BE() === 0xffd8) return 'jpg'
    if (b.readUInt32BE() === 0x89504e47) return 'png'
    if (head.startsWith('RIFF') && head.startsWith('WEBP', 8)) return 'webp'
    throw new Error('图片仅支持 JPEG、PNG、WebP')
  }
  if (kind === 'video') {
    if (head.startsWith('ftyp', 4)) return head.startsWith('qt  ', 8) ? 'mov' : 'mp4'
    if (b.readUInt32BE() === 0x1a45dfa3) return 'webm'
    throw new Error('视频仅支持 MP4、MOV 或 WebM')
  }
  if (head.startsWith('ftyp', 4)) return 'm4a'
  if (head.startsWith('OggS')) return 'ogg'
  if (head.startsWith('RIFF') && head.startsWith('WAVE', 8)) return 'wav'
  if (head.startsWith('ID3') || (b.readUInt16BE() & 0xffe0) === 0xffe0) return 'mp3'
  throw new Error('音乐仅支持 MP3、WAV、M4A 或 Ogg')
}
export async function receive(
  project: string,
  source: Request | Response,
  kind: FileKind,
  asset: boolean,
  signal: AbortSignal,
) {
  const id = uuid()
  const tmp = join(dir(project), id + '.tmp')
  const max = (kind === 'image' ? 32 : kind === 'audio' ? 256 : 2048) * 1024 * 1024
  check(source.body, '没有收到文件')
  let bytes = 0
  try {
    const stream = source.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          bytes += chunk.length
          check(bytes <= max, '文件超过大小限制 ' + max / 1024 / 1024 + ' MB')
          controller.enqueue(chunk)
        },
      }),
    )
    await pipeline(stream.values(), createWriteStream(tmp, { flags: 'wx' }), { signal })
    const folder = asset ? 'assets' : kind === 'image' ? 'images' : kind === 'video' ? 'videos' : 'audio'
    const file = folder + '/' + id + '.' + extension(tmp, kind)
    renameSync(tmp, local(project, file))
    return file
  } finally {
    rmSync(tmp, { force: true })
  }
}

export function serve(request: Request, p: Project, file: string) {
  const allowed =
    reels(p).some((r) => r.versions.some((v) => v.file === file)) ||
    p.music.some((m) => m.file === file) ||
    p.tasks.some((t) => t.kind === 'render' && t.result === file)
  check(allowed, '文件不存在')
  const path = local(p.id, file)
  const size = statSync(path).size
  const range = request.headers.get('range')
  const match = range?.match(/^bytes=(\d+)-(\d*)$/)
  const start = Number(match?.[1] || 0)
  const end = match?.[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size } })
  const headers = {
    'content-type': types[file.split('.').at(-1)!] ?? 'application/octet-stream',
    'content-length': String(end - start + 1),
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=3600',
    'x-content-type-options': 'nosniff',
    ...(match && { 'content-range': `bytes ${start}-${end}/${size}` }),
  }
  const body =
    request.method === 'HEAD'
      ? null
      : (Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream<Uint8Array>)
  return new Response(body, { status: match ? 206 : 200, headers })
}
