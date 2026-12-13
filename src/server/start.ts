/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createServer as createViteServer } from 'vite'
import { pickDirectory } from './pick-directory.ts'
import { Studio } from '../core/studio.ts'
import { atomic, check, configDir, json } from '../core/store.ts'
import { api, studioTitle } from '../shared/studio.ts'
import { safeError } from '../models/gateway.ts'

const config = join(configDir, 'credential.json')
const studio = new Studio({
  pickDirectory,
  async key() {
    const key = existsSync(config) ? json(config).key : process.env.ZHENGSHUYUN_API_KEY
    check(typeof key === 'string' && key, '请在设置中填写 API 密钥')
    return key
  },
  setKey(key) {
    if (!key) return rmSync(config, { force: true })
    check(!/\s/.test(key), 'API 密钥不能包含空格或换行')
    mkdirSync(configDir, { recursive: true, mode: 0o700 })
    atomic(config, { key })
  },
})
const port = Number(process.env.STUDIO_PORT || 5178)
const host = '127.0.0.1:' + port
const origin = 'http://' + host
const server = createServer(async (req, res) => {
  const abort = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) abort.abort()
  })
  try {
    const url = new URL(req.url!, origin)
    if (
      req.headers.host !== host ||
      url.origin !== origin ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      res.writeHead(403).end()
      return
    }
    if (url.pathname.startsWith(api + '/')) {
      const init: RequestInit & { duplex: 'half' } = {
        method: req.method,
        headers: req.headers as Record<string, string>,
        signal: abort.signal,
        duplex: 'half',
      }
      if (req.method === 'POST') init.body = Readable.toWeb(req) as ReadableStream<Uint8Array>
      const response = await studio.handle(new Request(url, init))
      res.writeHead(response.status, Object.fromEntries(response.headers))
      if (response.body) await pipeline(response.body.values(), res)
      else res.end()
      return
    }
    vite.middlewares(req, res)
  } catch (err) {
    if (abort.signal.aborted) return
    if (res.headersSent) res.destroy()
    else res.writeHead(500).end(safeError(err))
  }
})
const vite = await createViteServer({
  server: { middlewareMode: true, hmr: { server } },
  appType: 'spa',
})
server.listen(port, '127.0.0.1', () => console.log(studioTitle, origin))
function close() {
  studio.close()
  void vite.close()
  server.close()
  server.closeAllConnections()
}
process.once('SIGINT', close)
process.once('SIGTERM', close)
