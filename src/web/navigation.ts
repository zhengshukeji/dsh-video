/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Snapshot, Target } from '../shared/studio.ts'
import { call } from './work'

const episodePaths = { 剧本: 'script', 分镜: 'storyboard', 视频: 'video', 成片: 'film' } as const
export type Page = keyof typeof episodePaths | '资产库'
export type Route = { page: Page; project?: string; episode?: string }
export type Navigation = ReturnType<typeof createNavigation>
const home: Route = { page: '剧本' }

function pathOf(route: Route) {
  if (!route.project) return '/'
  const base = '/projects/' + route.project
  if (route.page === '资产库') return base + '/assets'
  return base + '/episodes/' + route.episode + '/' + episodePaths[route.page]
}

function readRoute(browser: Window): Route {
  const path = browser.location.pathname.replace(/\/$/, '')
  const assets = /^\/projects\/([^/]+)\/assets$/.exec(path)
  if (assets) {
    // 资产库由整个项目共享，分集只随当前历史记录保留。
    return { project: assets[1], page: '资产库', episode: browser.history.state?.studioEpisode }
  }
  const match = /^\/projects\/([^/]+)\/episodes\/([^/]+)\/([^/]+)$/.exec(path)
  if (!match) return home
  const page = (Object.keys(episodePaths) as (keyof typeof episodePaths)[]).find((key) => episodePaths[key] === match[3])
  return page ? { project: match[1], episode: match[2], page } : home
}

// 仅在浏览器直接打开链接或前进、后退时恢复目标。日常同步以工作台和 Agent 的当前选择为准。
export async function restoreRoute(data: Snapshot, route: Route) {
  if (route.project === data.current?.project && (!route.episode || route.episode === data.current?.episode)) {
    return data
  }
  if (route.project && !data.projects.some((p) => p.id === route.project)) {
    throw new Error('当前目录中找不到链接对应的项目')
  }
  const cmd = route.project ? { op: 'open', project: route.project, episode: route.episode } : { op: 'home' }
  await call('/command', { cmd }, undefined, data.workspace)
  return call<Snapshot>('/state')
}

export function createNavigation(browser?: Window) {
  let current = home
  return {
    read: () => browser && readRoute(browser),
    listen(onHistoryChange: () => void) {
      browser?.addEventListener('popstate', onHistoryChange)
      return () => browser?.removeEventListener('popstate', onHistoryChange)
    },
    pageFor(target?: Target) {
      return target && target.project === current.project ? current.page : '剧本'
    },
    select(target: Target | undefined, page: Page, replace = false) {
      current = target ? { page, project: target.project, episode: target.episode } : home
      if (!browser) return
      const path = pathOf(current)
      const { history, location } = browser
      const episode = current.page === '资产库' ? current.episode : undefined
      if (location.pathname === path && history.state?.studioEpisode === episode) return
      const state = { studioEpisode: episode }
      if (replace || location.pathname === path) history.replaceState(state, '', path)
      else history.pushState(state, '', path)
    },
  }
}
