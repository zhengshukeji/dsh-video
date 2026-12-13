/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { mkdirSync, watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import { configDir, idPattern, root } from './store.ts'

type Change = 'state' | 'models'

export class StudioEvents {
  private lifetime = new AbortController()
  private clients = new Set<ReadableStreamDefaultController<Uint8Array>>()
  private watchers = new Map<string, FSWatcher>()
  private pending = new Set<Change>()
  private timer?: NodeJS.Timeout

  // 同一次原子保存可能产生多条文件通知，短时间内只让页面重新读取一次。
  notify(change: Change) {
    if (!this.clients.size) return
    this.pending.add(change)
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      for (const event of this.pending) {
        const data = Buffer.from('data: ' + event + '\n\n')
        for (const client of this.clients) client.enqueue(data)
      }
      this.pending.clear()
    }, 50)
  }

  connect(request: AbortSignal) {
    const signal = AbortSignal.any([request, this.lifetime.signal])
    let client: ReadableStreamDefaultController<Uint8Array>
    const detach = () => {
      signal.removeEventListener('abort', abort)
      if (this.clients.delete(client) && !this.clients.size) this.stopWatching()
    }
    const abort = () => {
      detach()
      client.close()
    }
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        client = controller
        if (signal.aborted) return client.close()
        this.clients.add(client)
        signal.addEventListener('abort', abort, { once: true })
        client.enqueue(Buffer.from(': ready\n\n'))
      },
      cancel: detach,
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } })
  }

  // 仅监听索引所在目录，避免递归监听用户选择的整个磁盘或素材目录。
  track(projects: { id: string }[], debug: boolean) {
    if (!this.clients.size) return
    const paths = new Set([configDir, root, ...projects.map((p) => join(root, p.id))])
    for (const [path, watcher] of this.watchers) {
      if (paths.has(path)) continue
      watcher.close()
      this.watchers.delete(path)
    }
    for (const path of paths) {
      if (this.watchers.has(path)) continue
      try {
        if (path === configDir) mkdirSync(configDir, { recursive: true, mode: 0o700 })
        const watcher = watch(path, { persistent: false }, (_, file) => {
          if (path === configDir && debug && (!file || file === 'credential.json')) this.notify('models')
          if (
            !file ||
            (path === configDir && (file === 'storage.json' || file === 'concurrency.json')) ||
            (path === root && idPattern.test(file)) ||
            file === 'project.json'
          ) {
            this.notify('state')
          }
        })
        this.watchers.set(path, watcher)
        watcher.on('error', (error) => {
          watcher.close()
          this.watchers.delete(path)
          console.warn('目录监听中断，等待下次同步恢复', path, error)
        })
      } catch (error) {
        console.warn('无法监听目录，将使用定时同步', path, error)
      }
    }
  }

  private stopWatching() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.pending.clear()
    for (const watcher of this.watchers.values()) watcher.close()
    this.watchers.clear()
  }

  close() {
    this.lifetime.abort()
  }
}
