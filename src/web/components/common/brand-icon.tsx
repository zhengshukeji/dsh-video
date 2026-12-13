/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import mark from '@/icon-white.svg?inline'

export function BrandIcon({ size = 18 }: { size?: number }) {
  return (
    <span
      className="zf-sidebar-brand"
      aria-hidden="true"
      style={{
        display: 'inline-block',
        flexShrink: 0,
        width: size,
        height: size,
        mask: `url("${mark}") center / contain no-repeat`,
      }}
    />
  )
}
