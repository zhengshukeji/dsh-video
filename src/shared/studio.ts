/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

export const studioTag = 'AI 视频'
export const studioTitle = '整数云 ' + studioTag

export const endpoints = {
  image: '/v1/images/generations',
  edit: '/v1/images/edits',
  video: '/v1/videos',
} as const

export type Models = Record<keyof typeof endpoints, string>
export type Catalog = Record<keyof Models, string[]>
export const emptyModels: Models = { image: '', edit: '', video: '' }
export const defaultCategories = ['角色', '场景', '道具'] as const
export const ratios = ['16:9', '9:16', '1:1'] as const
export type Settings = { name: string; style: string; ratio: (typeof ratios)[number]; models: Models }
export type Version = { file: string; created: number; model: string; prompt: string }
export type Reel = { selected: string; versions: Version[] }
export type AssetFields = { name: string; kind: string; description: string; prompt: string }
export type ShotFields = {
  description: string
  dialogue: string
  prompt: string
  motion: string
  seconds: number
  assets: string[]
}
export type Asset = AssetFields & { id: string; image: Reel }
export function assetCategories(assets: Asset[]) {
  return [...new Set([...defaultCategories, ...assets.map((asset) => asset.kind)])]
}
export type Shot = ShotFields & { id: string; image: Reel; video: Reel }
export function missingShotAssets(assets: Asset[], shots: Shot[]) {
  const linked = new Set(shots.flatMap((shot) => shot.assets))
  return assets.filter((asset) => linked.has(asset.id) && !asset.image.selected)
}
export type TextVersion = { id: string; mode: TextMode; model: string; created: number; applied?: boolean }
export type ScriptVersion = {
  number: number
  created: number
  source: 'original' | 'manual' | 'agent' | 'import' | 'write' | 'continue' | 'polish' | 'restore'
}
export type Episode = {
  id: string
  name: string
  script: string
  currentVersion?: ScriptVersion
  history?: (ScriptVersion & { id: string })[]
  shots: Shot[]
  drafts: TextVersion[]
}
export type Target = { project: string; episode: string }
export type DraftReview = Target & { workspace: string; id: string }
export type Location = Target & { revision: number }
export type Media = 'image' | 'video'
export const defaultConcurrency = { image: 4, video: 2, render: 1 }
export type Concurrency = typeof defaultConcurrency
export const maxConcurrency: Concurrency = { image: 16, video: 8, render: 4 }
export type Generate = {
  kind: Media
  ids: string[]
  model?: string
  editModel?: string
  size?: string
  seconds?: number
  reference?: boolean
  quality?: string
}
export const textModes = { write: '生成剧本', continue: '续写', polish: '润色', split: '提取资产与分镜' }
export type TextMode = keyof typeof textModes
export function studioModel(selection?: { provider: string; model: string }) {
  if (selection && ['zhengshuyun', 'zhengshuyun-responses', 'zhengshuyun-messages', 'zhengshuyun-gemini'].includes(selection.provider))
    return selection.model
}
export type Draft = { script?: string; assets?: AssetFields[]; shots?: ShotFields[] }
export type Publish = { kind: 'export' | 'render'; music?: string; original?: number; background?: number }
export type Task = {
  id: string
  batch: string
  kind: Media | Publish['kind']
  label: string
  episode: string
  item: string
  model: string
  created: number
  state: 'queued' | 'running' | 'done' | 'failed' | 'paused' | 'review' | 'cancelled'
  progress?: number
  message?: string
  remote?: string
  result?: string
  owner?: number
}
export type Project = Settings & {
  id: string
  revision: number
  updated: number
  assets: Asset[]
  episodes: Episode[]
  music: { name: string; file: string }[]
  tasks: Task[]
}
export type Summary = Settings & Pick<Project, 'id' | 'updated' | 'revision'> & { cover?: string; count: number }
export type Snapshot = {
  projects: Summary[]
  concurrency: Concurrency
  root: string
  workspace: string
  plugin: boolean
  textModel?: string
  current?: Location
  project?: Project
  jobs: (Task & { project: string; title: string })[]
  warnings: string[]
}
export type Mutation =
  | { op: 'settings'; values: Partial<Settings> }
  | { op: 'episode'; name: string }
  | { op: 'renameEpisode'; id: string; name: string }
  | { op: 'script'; script: string; previous?: string }
  | { op: 'discardDraft'; id: string }
  | { op: 'apply'; draft: Draft }
  | { op: 'apply'; id: string }
  | { op: 'asset'; id?: string; values: Partial<AssetFields> }
  | { op: 'shot'; id?: string; values: Partial<ShotFields> }
  | { op: 'duplicate' | 'remove'; id: string }
  | { op: 'move'; id: string; index: number }
  | { op: 'version' | 'discard'; id: string; kind: Media; file: string }
export type Command =
  | Mutation
  | { op: 'concurrency'; kind: keyof Concurrency; value: number }
  | { op: 'home' }
  | { op: 'open'; project: string; episode?: string }
  | { op: 'new'; name: string; ratio?: Settings['ratio'] }
  | { op: 'copy'; project: string; name: string }
  | { op: 'editProject'; project: string; revision: number; values: Settings }
  | { op: 'archiveProject'; project: string; revision: number }
  | { op: 'text'; mode: TextMode; session: string }
  | { op: 'draft'; id: string }
  | { op: 'generate'; input: Generate }
  | { op: 'publish'; input: Publish }
  | { op: 'stop' | 'resume'; project: string; task: string }

export const api = '/api/zhengshuyun/studio'
export const active = (job: Task) => ['queued', 'running', 'paused', 'review'].includes(job.state)
export function pendingMediaIds(tasks: Task[], kind: Media) {
  return new Set(tasks.filter((task) => task.kind === kind && active(task)).map((task) => task.item))
}
export function assetsToFill(assets: Asset[], pending: Set<string>) {
  return assets.filter((asset) => !asset.image.selected && !pending.has(asset.id))
}
export const mediaUrl = (workspace: string, project: string, file: string) =>
  api + '/media?' + new URLSearchParams({ workspace, project, file })
export function place(p: Project, episode: string): Location {
  return { project: p.id, episode, revision: p.revision }
}
