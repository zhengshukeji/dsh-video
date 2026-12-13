/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { createContext, useContext } from 'react'
import { api } from '../shared/studio.ts'
import type { Page } from './navigation'
import type { Snapshot, Project, Episode, Command, Catalog, Location } from '../shared/studio.ts'

export async function call<T>(path: string, data?: unknown, upload?: File, workspace?: string): Promise<T> {
  const r = await fetch(
    api + path,
    data || upload
      ? {
          method: 'POST',
          body: upload ?? JSON.stringify(data),
          headers: {
            'x-studio': '1',
            ...(workspace && { 'x-studio-workspace': workspace }),
            'content-type': upload ? 'application/octet-stream' : 'application/json',
          },
        }
      : { cache: 'no-store' },
  )
  if (!r.ok) {
    const message = await r.text()
    let error = message
    try {
      error = JSON.parse(message).error ?? message
    } catch {
      /* 保留宿主原始错误。 */
    }
    throw new Error(error)
  }
  return r.json()
}
export type Work = {
  snapshot: Snapshot
  send: <T>(path: string, data?: unknown, upload?: File) => Promise<T>
  pickDirectory: () => Promise<string | null>
  unsaved: { current: string | undefined }
  p: Project
  ep: Episode
  at: Location
  models: Catalog
  busy: boolean
  registerModal: () => () => void
  error: string
  modelError: string
  run: (cmd: Command, at?: Location, onItem?: (id: string) => void) => Promise<boolean>
  refresh: () => Promise<void>
  updateModels: (force?: boolean) => Promise<void>
  tasks: () => void
  report: (error: unknown) => void
  tab: (page: Page, missingAssetIds?: string[]) => void
}
export const Context = createContext<Work | null>(null)
export function useWork() {
  return useContext(Context)!
}
