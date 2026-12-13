/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { StudioBrand } from '@/components/common/brand'
import { BrandIcon } from '@/components/common/brand-icon'
import { studioModel, studioTitle, type DraftReview } from '../shared/studio.ts'
import { App } from '../web/App.tsx'
import { createNavigation } from '../web/navigation.ts'

type Observable<T> = { getSnapshot(): T; subscribe(listener: () => void): () => void }
type SessionEvent = { type: string; data: { meta?: { studioDraft?: DraftReview } } }

type TabProps = {
  sessionId: string
  useProjection(key: 'modelSelection'): { next: { provider: string; model: string } | null } | undefined
  useAccess(action: 'session/prompt'): boolean
  useSession<T>(select: (state: { subagent: unknown; removed: boolean }) => T): T
  useTabInfo(): {
    tab: {
      visible: boolean
      navigation: { params?: DraftReview }
      actions: { openTab(kind: string, options: { replaceTab: boolean }): void; close(): void }
    }
  }
}
type Host = {
  sessions: {
    binding(id: string): {
      eventSource: Observable<{ change: { kind: string; entries: { event: SessionEvent }[] } }>
      session: {
        prompt(
          content: { type: 'text'; text: string }[],
          mode: 'queue',
          signal: undefined,
          requestId: string,
        ): Promise<{ ok: true } | { ok: false; error: { message: string } }>
      }
    } | undefined
  }
  effect(setup: () => () => void): unknown
  uiWorkspace: { pickDirectory(): Promise<string | null> }
  sidebarRight: {
    mounted: Observable<string | undefined>
    openTab(kind: string, options: { params: DraftReview }): void
  }
  sidebarRightTabs: {
    register(definition: {
      id: string
      kind: string
      title: () => string
      keepMounted: boolean
      guide: { id: string; order: number; title: () => string; icon: typeof BrandIcon }[]
    }): () => void
  }
  slots: {
    inject(slot: string, setup: () => () => void): () => void
    register(config: { name: string; key: string }, body: (props: TabProps) => React.JSX.Element): () => void
  }
}

const id = '@zhengshuyun/dsh-video'
const kind = 'zhengshuyun-video'
const title = () => studioTitle
const slot = 'sidebar.right.pane.tab'
const guideSlot = 'sidebar.right.tab.guide.entry'

// 只跟随前台会话新完成的影视创作。加载旧对话、翻历史时不再弹窗。
function watchDrafts({ sidebarRight, sessions }: Host) {
  let unsubscribe: (() => void) | undefined
  function follow() {
    unsubscribe?.()
    const session = sidebarRight.mounted.getSnapshot()
    const source = session && sessions.binding(session)?.eventSource
    if (!source) return
    unsubscribe = source.subscribe(() => {
      const { change } = source.getSnapshot()
      if (change.kind !== 'append') return
      for (const { event } of change.entries) {
        if (event.type !== 'tool/result' && event.type !== 'tool/ptc-dispatch') continue
        const review = event.data.meta?.studioDraft
        if (review) sidebarRight.openTab(kind, { params: review })
      }
    })
  }
  const stop = sidebarRight.mounted.subscribe(follow)
  follow()
  return () => {
    unsubscribe?.()
    stop()
  }
}

function StudioEntry({ useTabInfo }: TabProps) {
  const { tab } = useTabInfo()
  function open() {
    tab.actions.openTab(kind, { replaceTab: true })
    // 复用已打开的影视标签时，宿主保留「开始」页，需要主动关闭。
    tab.actions.close()
  }
  return (
    <button type="button" data-sidebar-right-guide-entry={kind} className="zf-studio-entry" onClick={open}>
      <StudioBrand />
    </button>
  )
}

export const inject = ['slots', 'uiWorkspace', 'sidebarRightTabs', 'sidebarRight', 'sessions']
export function apply(ctx: Host) {
  const desktop = (
    globalThis as typeof globalThis & {
      __DSH_DIRECTORY_PICKER__?: { pick(): Promise<string | null> }
    }
  ).__DSH_DIRECTORY_PICKER__
  const pickDirectory = desktop ? () => desktop.pick() : () => ctx.uiWorkspace.pickDirectory()
  const navigation = createNavigation()
  function StudioTab({ useTabInfo, sessionId, useProjection, useAccess, useSession }: TabProps) {
    const { tab } = useTabInfo()
    const selection = useProjection('modelSelection')?.next
    const canSend = useAccess('session/prompt')
    const main = useSession((state) => state.subagent === null && !state.removed)
    const chat = {
      sessionId,
      review: tab.navigation.params,
      model: selection ? studioModel(selection) ?? '' : undefined,
      async send(text: string, requestId: string) {
        if (!main || !canSend) throw new Error('请在可发送消息的主会话中使用 AI 创作')
        const session = ctx.sessions.binding(sessionId)?.session
        if (!session) throw new Error('主会话已关闭，请重新打开工作台')
        // 草稿和主会话共用一个请求 ID，重复送达时由宿主复用首次接收结果。
        const result = await session.prompt([{ type: 'text', text }], 'queue', undefined, requestId)
        if (!result.ok) throw new Error(result.error.message)
      },
    }
    return <App navigation={navigation} pickDirectory={pickDirectory} visible={tab.visible} chat={chat} />
  }
  ctx.effect(() =>
    ctx.sidebarRightTabs.register({
      id,
      kind,
      title,
      keepMounted: true,
      guide: [{ id: 'video', order: 35, title, icon: BrandIcon }],
    }),
  )
  ctx.effect(() => ctx.slots.inject(slot, () => ctx.slots.register({ name: slot, key: id }, StudioTab)))
  ctx.effect(() => ctx.slots.inject(guideSlot, () => ctx.slots.register({ name: guideSlot, key: id }, StudioEntry)))
  ctx.effect(() => watchDrafts(ctx))
}
