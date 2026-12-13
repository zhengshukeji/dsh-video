/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { lstatSync } from 'node:fs'
import { dirname } from 'node:path'
import { promisify } from 'node:util'
import { check, local, lookup, read } from './store.ts'

const run = promisify(execFile)

export async function openResult(project: string, id: string) {
  const task = lookup(read(project).tasks, id)
  check(task.state === 'done' && task.result, '任务尚无可打开的结果')
  const path = local(project, task.result)
  const directory = task.kind === 'export'
  const stat = lstatSync(path, { throwIfNoEntry: false })
  check(directory ? stat?.isDirectory() : stat?.isFile(), '找不到任务结果，文件可能已移动或删除')

  try {
    if (process.platform === 'darwin') {
      await run('/usr/bin/open', directory ? [path] : ['-R', path])
    } else if (process.platform === 'win32') {
      // 资源管理器可能复用已有窗口，只等待进程启动。
      const child = spawn('explorer.exe', directory ? [path] : ['/select,', path], { stdio: 'ignore' })
      await once(child, 'spawn')
      child.unref()
    } else {
      await run('xdg-open', [directory ? path : dirname(path)])
    }
  } catch (cause) {
    throw new Error('无法打开系统文件管理器，请复制下方路径手动打开。', { cause })
  }
}
