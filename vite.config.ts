/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  // 保留原生 light-dark()，让插件直接继承桌面端的 color-scheme。
  plugins: [tailwindcss({ optimize: false })],
  build: { cssTarget: 'chrome131' },
  resolve: { tsconfigPaths: true },
})
