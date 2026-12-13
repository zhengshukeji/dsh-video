/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { createRequire } from 'node:module'
import { chmodSync, existsSync } from 'node:fs'
import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { check, dir, integer, local, uuid } from '../core/store.ts'
import type { Episode, Project, Publish } from '../shared/studio.ts'

const run = promisify(execFile)
function binary(name: 'ffmpeg' | 'ffprobe') {
  const packaged = join(import.meta.dirname, 'bin', name + (process.platform === 'win32' ? '.exe' : ''))
  if (existsSync(packaged)) {
    if (process.platform !== 'win32') chmodSync(packaged, 0o755)
    return packaged
  }
  const path = createRequire(import.meta.url)('@seankit/' + name).path
  check(path, '找不到对应平台的 ' + name)
  return String(path)
}
export function outputPlan(p: Project, ep: Episode, options: Publish) {
  check(options.kind === 'export' || options.kind === 'render', '请选择导出方式')
  if (options.music)
    check(
      p.music.some((m) => m.file === options.music),
      '请选择项目内的音乐',
    )
  const clips = ep.shots.map((s, i) => ({
    no: String(i + 1).padStart(3, '0'),
    description: s.description,
    dialogue: s.dialogue,
    prompt: s.prompt,
    motion: s.motion,
    assets: s.assets.map((id) => p.assets.find((a) => a.id === id)!.name),
    image: s.image.selected,
    video: s.video.selected,
  }))
  if (options.kind === 'render') {
    check(clips.length, '请先添加分镜')
    const missing = clips.filter((c) => !c.video)
    check(!missing.length, '以下镜头缺少视频：' + missing.map((c) => c.no).join('、'))
  }
  return {
    kind: options.kind,
    ratio: p.ratio,
    title: p.name,
    episode: ep.name,
    script: ep.script,
    clips,
    assets: p.assets.map((a) => ({
      name: a.name,
      description: a.description,
      prompt: a.prompt,
      file: a.image.selected,
    })),
    music: options.music,
    original: integer(options.original ?? 100, 0, 100),
    background: integer(options.background ?? 20, 0, 100),
  }
}
type Plan = ReturnType<typeof outputPlan>
async function materials(project: string, plan: Plan, tmp: string, signal: AbortSignal) {
  const copy = async (file: string, name: string) => {
    if (!file) return ''
    signal.throwIfAborted()
    const path = name + extname(file)
    await copyFile(local(project, file), join(tmp, path))
    return path
  }
  await writeFile(join(tmp, '剧本.txt'), plan.script)
  for (const [i, a] of plan.assets.entries()) a.file = await copy(a.file, '资产-' + String(i + 1).padStart(3, '0'))
  for (const [i, clip] of plan.clips.entries()) {
    const name = String(i + 1).padStart(3, '0')
    clip.image = await copy(clip.image, name)
    clip.video = await copy(clip.video, name)
  }
  await writeFile(
    join(tmp, '分镜.json'),
    JSON.stringify({ 项目: plan.title, 分集: plan.episode, 资产: plan.assets, 分镜: plan.clips }, null, 2),
  )
  await writeFile(
    join(tmp, '提示词.txt'),
    plan.clips
      .map((s) =>
        [s.no + ' ' + s.description, '对白：' + s.dialogue, '画面：' + s.prompt, '动作：' + s.motion].join('\n'),
      )
      .join('\n\n'),
  )
}

async function compose(
  project: string,
  plan: Plan,
  tmp: string,
  signal: AbortSignal,
  report: (value: number) => Promise<void>,
) {
  const ffmpeg = binary('ffmpeg')
  const ffprobe = binary('ffprobe')
  const opts = { cwd: tmp, windowsHide: true, signal }
  const execute = (...args: string[]) =>
    run(ffmpeg, ['-nostdin', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file,pipe', ...args], opts)
  const size = { '16:9': '1920:1080', '9:16': '1080:1920', '1:1': '1080:1080' }[plan.ratio]
  const list: string[] = []
  for (const [i, c] of plan.clips.entries()) {
    signal.throwIfAborted()
    const path = local(project, c.video)
    const { stdout } = await run(
      ffprobe,
      [
        '-v',
        'error',
        '-protocol_whitelist',
        'file,pipe',
        '-show_entries',
        'stream=codec_type,duration:format=duration',
        '-of',
        'json',
        path,
      ],
      opts,
    )
    const data = JSON.parse(stdout) as {
      streams: { codec_type: string; duration?: string }[]
      format: { duration: string }
    }
    const video = data.streams.find((s) => s.codec_type === 'video')
    const seconds = Number(video?.duration || data.format.duration)
    check(video && seconds > 0 && Number.isFinite(seconds), '无法读取镜头 ' + c.no + ' 的时长')
    const audio = data.streams.some((s) => s.codec_type === 'audio')
    const name = 'part-' + i + '.mp4'
    // 逐镜规范化，避免混合横竖屏、无声片段和不同采样率时音画错位。
    await execute(
      '-i',
      path,
      ...(audio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
      '-map',
      '0:v:0',
      '-map',
      audio ? '0:a:0' : '1:a:0',
      '-t',
      String(seconds),
      '-vf',
      `scale=${size}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${size}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p`,
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-preset',
      'veryfast',
      '-af',
      'aresample=48000:async=1:first_pts=0,apad',
      '-ac',
      '2',
      '-ar',
      '48000',
      '-c:a',
      'aac',
      name,
    )
    list.push('file ' + name)
    await report(Math.round(((i + 1) * 90) / plan.clips.length))
  }
  await writeFile(join(tmp, 'files.txt'), list.join('\n') + '\n')
  const music = plan.music && plan.background > 0
  const mix =
    '[0:a]volume=' +
    plan.original / 100 +
    '[sound]' +
    (music
      ? ';[1:a]volume=' +
        plan.background / 100 +
        '[music];[sound][music]amix=inputs=2:duration=first:normalize=0[out]'
      : '')
  await execute(
    '-f',
    'concat',
    '-safe',
    '1',
    '-i',
    'files.txt',
    ...(music
      ? ['-stream_loop', '-1', '-protocol_whitelist', 'file,pipe', '-i', local(project, plan.music!)]
      : []),
    '-filter_complex',
    mix,
    '-map',
    '0:v:0',
    '-map',
    music ? '[out]' : '[sound]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    'movie.mp4',
  )
}
export async function publish(
  project: string,
  plan: Plan,
  signal: AbortSignal,
  report: (value: number) => Promise<void>,
) {
  const id = uuid()
  const temp = join(dir(project), '.render-' + id)
  const result = 'exports/' + id + (plan.kind === 'render' ? '.mp4' : '')
  await mkdir(temp)
  try {
    if (plan.kind === 'export') await materials(project, plan, temp, signal)
    else await compose(project, plan, temp, signal, report)
    signal.throwIfAborted()
    await rename(plan.kind === 'export' ? temp : join(temp, 'movie.mp4'), local(project, result))
    return result
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
