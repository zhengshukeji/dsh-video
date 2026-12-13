/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash } from 'node:crypto'
import { Studio } from '../core/studio.ts'
import { check } from '../core/store.ts'
import { checkOrigin, origin } from '../models/gateway.ts'
import { DraftRequests, type Selection } from './text.ts'
import { api, studioModel } from '../shared/studio.ts'
import { videoSkill } from './skill.ts'
import { registerTools } from './tools.ts'
import type { ToolHost } from './tools.ts'

export const name = 'zhengshuyun-video'
export const inject = ['tools', 'skills', 'agentDefaultModel', 'connection', 'credentials', 'userQuestions']
type Account = {
  status: string
  modelStatus: string
  keyOptionsStatus: string
  activeKey?: { id: number; source: string }
  keys?: { id: number; source: string; status: string }[]
}
interface Host extends ToolHost {
  on(
    event: 'agent/inbox/inserted' | 'agent/inbox/claimed' | 'agent/inbox/discarded',
    fn: (payload: { agent: { session: { id: string } }; message: { source: { kind: string; rpcId?: string } } }) => void,
  ): unknown
  on(event: 'session/event', fn: (session: { id: string }, event: { type: string }) => void): unknown
  agentDefaultModel: { currentSelection(): Selection }
  on(event: 'credentials/reference-updated' | 'credentials/record-updated', fn: (key: string) => void): unknown
  on(event: 'settings/document-updated', fn: () => void): unknown
  skills: { register(skill: ReturnType<typeof videoSkill>): () => void }
  effect(effect: () => () => unknown): unknown
  connection: {
    browserPeer: unknown
    createSharedFetchHandler(path: '/api'): { fetch(request: Request, peer: unknown): Promise<Response> }
    fetch: {
      register(route: {
        path: string
        methods: string[]
        requestBody: 'buffered' | 'streaming'
        fetch: (r: Request) => Promise<Response>
      }): () => Promise<void>
    }
  }
  credentials: { resolve(ref: string): Promise<{ value?: string } | undefined> }
}
const prefix =
  'DSH_ZHENGSHUYUN_' +
  createHash('sha256')
    .update(origin + '/v1')
    .digest('hex')
    .toUpperCase() +
  '_'
async function selectedKey(ctx: Host, signal: AbortSignal) {
  checkOrigin()
  const handler = ctx.connection.createSharedFetchHandler('/api')
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)])
  async function account(query: string) {
    const request = new Request('http://localhost/api/zhengshuyun/account?' + query, { signal: deadline })
    const response = await handler.fetch(request, ctx.connection.browserPeer)
    check(response.ok, '请使用整数云桌面端并登录账号')
    return (await response.json()) as Account
  }
  const state = await account('models')
  const id = state.activeKey?.id
  check(
    state.status === 'credential-stored' && id && state.modelStatus !== 'key',
    '请在桌面端选择有效的 API 密钥',
  )
  // 被分配的 Key 可能已撤销，沿用图片工具的授权复查流程。
  if (state.activeKey?.source === 'assigned') {
    const fresh = await account('keys')
    check(
      fresh.activeKey?.id === id &&
        fresh.activeKey.source === 'assigned' &&
        fresh.modelStatus !== 'key' &&
        fresh.keyOptionsStatus === 'ready' &&
        fresh.keys?.some((k) => k.id === id && k.source === 'assigned' && k.status === 'ready'),
      '无法确认当前分配的 API 密钥，已停止提交',
    )
  }
  const key = (await ctx.credentials.resolve(prefix + id))?.value
  check(key, '请重新选择 API 密钥')
  return key
}
export function apply(ctx: Host) {
  const drafts = new DraftRequests()
  const studio = new Studio({
    key: (signal) => selectedKey(ctx, signal),
    defaultModel: () => studioModel(ctx.agentDefaultModel.currentSelection()),
    prepareText: drafts.prepare.bind(drafts),
  })
  ctx.effect(() => () => {
    drafts.close()
    studio.close()
  })
  const phases = {
    'agent/inbox/inserted': 'queued',
    'agent/inbox/claimed': 'running',
    'agent/inbox/discarded': 'idle',
  } as const
  for (const event of Object.keys(phases) as (keyof typeof phases)[]) {
    ctx.on(event, ({ agent, message }) => {
      const { kind, rpcId } = message.source
      if (kind === 'user' && rpcId) drafts.inbox(agent.session.id, rpcId, phases[event])
    })
  }
  const endTurn = registerTools(ctx, studio, drafts)
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/end') endTurn(session.id)
  })
  ctx.on('credentials/reference-updated', (ref) => {
    if (ref.startsWith(prefix)) studio.keyChanged()
  })
  ctx.on('credentials/record-updated', (key) => {
    // 登录续期也会更新记录，重新核对当前 Key 即可。
    if (key.startsWith('zhengshuyun-brand/logto-')) studio.events.notify('models')
  })
  ctx.on('settings/document-updated', () => studio.events.notify('state'))
  for (const route of ['state', 'events', 'models', 'media', 'command', 'upload', 'storage']) {
    ctx.effect(() =>
      ctx.connection.fetch.register({
        path: api + '/' + route,
        methods:
          route === 'upload' || route === 'command' || route === 'storage'
            ? ['POST']
            : route === 'media'
              ? ['GET', 'HEAD']
              : ['GET'],
        requestBody: route === 'upload' ? 'streaming' : 'buffered',
        fetch: (r) => studio.handle(r),
      }),
    )
  }
  ctx.skills.register(videoSkill())
}
