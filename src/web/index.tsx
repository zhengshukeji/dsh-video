/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { createNavigation } from './navigation.ts'
import './styles.ts'

createRoot(document.getElementById('root')!).render(<App navigation={createNavigation(window)} />)
