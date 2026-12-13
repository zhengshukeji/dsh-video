/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { createContext } from 'react'

// 弹层跟随工作台实例，复用其主题，不把组件挂到桌面端的页面根节点。
export const StudioPortal = createContext<HTMLDivElement | null>(null)
