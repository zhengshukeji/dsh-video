/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { active } from '../shared/studio.ts'
import type {
  Asset,
  AssetFields,
  Draft,
  Episode,
  Media,
  Mutation,
  Project,
  Reel,
  Shot,
  ShotFields,
  Version,
} from '../shared/studio.ts'
import { check, episode, integer, lookup, settings, string, unique, uuid } from './store.ts'
import { discardText, readText, writeScript } from './scripts.ts'

function blank(): Reel {
  return { selected: '', versions: [] }
}
export function assetFields(v: Partial<AssetFields>): AssetFields {
  check(typeof v.kind === 'string' && v.kind.trim(), '请选择或输入资产类别')
  const kind = v.kind.trim()
  check(kind !== '全部', '「全部」用于筛选，请换一个类别名称')
  return {
    kind,
    name: string(v.name, true),
    description: string(v.description ?? ''),
    prompt: string(v.prompt ?? ''),
  }
}
export function shotFields(v: Partial<ShotFields>): ShotFields {
  return {
    description: string(v.description ?? ''),
    dialogue: string(v.dialogue ?? ''),
    prompt: string(v.prompt ?? ''),
    motion: string(v.motion ?? ''),
    seconds: integer(v.seconds ?? 4, 1, 30),
    assets: unique(v.assets ?? []),
  }
}
function saveAsset(p: Project, v: Partial<AssetFields>, id?: string) {
  const prev = id ? lookup(p.assets, id) : undefined
  const fields = assetFields({ ...prev, ...v })
  check(!p.assets.some((a) => a.id !== id && a.name === fields.name), '资产名称重复，请换一个名字')
  if (prev) return Object.assign(prev, fields)
  const asset = { ...fields, id: uuid(), image: blank() }
  p.assets.push(asset)
  return asset
}
function saveShot(p: Project, ep: Episode, v: Partial<ShotFields>, id?: string) {
  const prev = id ? lookup(ep.shots, id) : undefined
  const fields = shotFields({ ...prev, ...v })
  fields.assets.forEach((asset) => lookup(p.assets, asset))
  if (prev) return Object.assign(prev, fields)
  const shot = { ...fields, id: uuid(), image: blank(), video: blank() }
  ep.shots.push(shot)
  return shot
}
function applyBreakdown(p: Project, ep: Episode, draft: Draft) {
  for (const a of draft.assets ?? []) {
    if (!p.assets.some((current) => current.name === a.name)) saveAsset(p, a)
  }
  for (const shot of draft.shots ?? []) {
    const assets = unique(shot.assets).map((name) => {
      const match = p.assets.find((a) => a.name === name)
      check(match, '找不到分镜引用的资产「' + name + '」')
      return match.id
    })
    saveShot(p, ep, { ...shot, assets })
  }
}
export function item(p: Project, ep: Episode, id: string): Asset | Shot {
  return p.assets.find((a) => a.id === id) ?? lookup(ep.shots, id)
}
export function reel(target: Asset | Shot, kind: Media) {
  if (kind === 'image') return target.image
  check(kind === 'video' && 'video' in target, '只能给分镜设置视频')
  return target.video
}
export function addVersion(target: Asset | Shot, kind: Media, version: Version) {
  const r = reel(target, kind)
  if (!r.versions.some((v) => v.file === version.file)) r.versions.unshift(version)
  r.selected = version.file
}
export function reels(p: Project) {
  return [
    ...p.assets.map((a) => a.image),
    ...p.episodes.flatMap((e) => e.shots.flatMap((s) => [s.image, s.video])),
  ]
}

export function mutate(
  p: Project,
  ep: Episode,
  cmd: Mutation,
): { id?: string; episode?: string; discard?: string } {
  switch (cmd.op) {
    case 'settings':
      settings(p, cmd.values)
      break
    case 'episode': {
      const next = episode(cmd.name)
      check(!p.episodes.some((e) => e.name === next.name), '分集名称不能重复')
      p.episodes.push(next)
      return { episode: next.id }
    }
    case 'renameEpisode': {
      const target = lookup(p.episodes, cmd.id)
      const name = string(cmd.name, true)
      check(!p.episodes.some((e) => e.id !== target.id && e.name === name), '分集名称不能重复')
      target.name = name
      break
    }
    case 'script':
      writeScript(p, ep, cmd.script, 'agent')
      break
    case 'discardDraft':
      return { discard: discardText(ep, cmd.id) }
    case 'apply': {
      const { record, draft } = 'id' in cmd ? readText(p, ep, cmd.id) : { record: undefined, draft: cmd.draft }
      const generated = record && 'mode' in record ? record : undefined
      if (draft.script !== undefined) {
        check(draft.script.trim(), '剧本不能为空')
        const source = generated?.mode ?? (record ? 'restore' : 'import')
        check(source !== 'split', '拆解草稿格式错误')
        writeScript(p, ep, draft.script, source)
      } else {
        check(!generated?.applied, '这份拆解已追加到分镜，请勿重复应用')
        check(draft.shots?.length || draft.assets?.length, '草稿内容为空')
        applyBreakdown(p, ep, draft)
      }
      if (generated) generated.applied = true
      break
    }
    case 'asset':
      return { id: saveAsset(p, cmd.values, cmd.id).id }
    case 'shot':
      return { id: saveShot(p, ep, cmd.values, cmd.id).id }
    case 'duplicate': {
      const source = item(p, ep, cmd.id)
      const id = uuid()
      if ('kind' in source) {
        const base = source.name + ' 副本'
        const names = new Set(p.assets.map((a) => a.name))
        let name = base
        for (let i = 2; names.has(name); i++) name = base + ' ' + i
        p.assets.splice(p.assets.indexOf(source) + 1, 0, { ...structuredClone(source), id, name })
      } else {
        ep.shots.splice(ep.shots.indexOf(source) + 1, 0, { ...structuredClone(source), id })
      }
      return { id }
    }
    case 'move': {
      const shot = lookup(ep.shots, cmd.id)
      const i = integer(cmd.index, 0, ep.shots.length - 1)
      ep.shots.splice(ep.shots.indexOf(shot), 1)
      ep.shots.splice(i, 0, shot)
      break
    }
    case 'remove': {
      const target = item(p, ep, cmd.id)
      check(!p.tasks.some((t) => t.item === target.id && active(t)), '还有任务未完成，请先处理任务')
      if ('kind' in target) {
        const refs = p.episodes.flatMap((e) =>
          e.shots.flatMap((s, i) => (s.assets.includes(target.id) ? [e.name + '·镜头 ' + (i + 1)] : [])),
        )
        check(!refs.length, '请先解除以下分镜的引用：' + refs.join('、'))
        p.assets.splice(p.assets.indexOf(target), 1)
      } else ep.shots.splice(ep.shots.indexOf(target), 1)
      break
    }
    case 'version':
    case 'discard': {
      const r = reel(item(p, ep, cmd.id), cmd.kind)
      const i = r.versions.findIndex((v) => v.file === cmd.file)
      check(i >= 0, '找不到该版本')
      if (cmd.op === 'version') r.selected = cmd.file
      else {
        check(!p.tasks.some(active), '请先处理未完成的任务，避免删除任务需要的素材')
        r.versions.splice(i, 1)
        if (r.selected === cmd.file) r.selected = r.versions[0]?.file ?? ''
        if (!reels(p).some((m) => m.versions.some((v) => v.file === cmd.file))) return { discard: cmd.file }
      }
      break
    }
    default:
      throw new Error('未知操作')
  }
  return {}
}
