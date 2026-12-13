/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function videoSkill() {
  const name = 'video'
  const path = join(import.meta.dirname, 'skills', name, 'SKILL.md')
  const text = readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
  // DSH 的运行时注册接口分别接收元数据与正文。只读取随包维护的两行元数据。
  const match = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(text)
  if (!match || match[1] !== name) throw new Error('影视 Skill 元数据无效')
  const content = text.slice(match[0].length).trim()
  if (!content) throw new Error('影视 Skill 缺少正文')
  return { name, description: match[2], content, source: 'runtime' as const, path }
}
