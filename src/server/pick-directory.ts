/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

// 仅调用固定的系统选择器，不把工作台输入的路径拼进脚本。
export async function pickDirectory(): Promise<string | null> {
  try {
    if (process.platform === 'darwin') {
      const script = `try
        return POSIX path of (choose folder with prompt "选择项目存储位置")
      on error number -128
        return ""
      end try`
      const { stdout } = await run('/usr/bin/osascript', ['-e', script])
      return stdout.trimEnd().replace(/(?<=.)\/$/, '') || null
    }
    if (process.platform === 'win32') {
      const script = `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
        Add-Type -AssemblyName System.Windows.Forms
        $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
        if ($dialog.ShowDialog() -eq 'OK') { $dialog.SelectedPath }`
      const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-Command', script], {
        windowsHide: true,
      })
      return stdout.trimEnd() || null
    }
    const { stdout } = await run('zenity', ['--file-selection', '--directory', '--title=选择项目存储位置'])
    return stdout.trimEnd() || null
  } catch (error) {
    if (process.platform === 'linux' && (error as { code?: number }).code === 1) return null
    throw new Error('无法打开系统文件夹选择器，请手动填写绝对路径。', { cause: error })
  }
}
