/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import wordmark from '@/zhengshuyun-black.svg?inline'
import { Badge } from '@/components/ui/badge'
import { studioTag } from '../../../shared/studio.ts'

export function StudioBrand() {
  return (
    <span className="zf:inline-flex zf:h-[22.5px] zf:flex-none zf:items-center zf:gap-[6.5px] zf:text-primary">
      <span
        role="img"
        aria-label="整数云"
        className="zf:h-full zf:aspect-[653/175] zf:bg-current"
        style={{ mask: `url("${wordmark}") center / contain no-repeat` }}
      />
      <Badge
        variant="secondary"
        className="zf:h-3/4 zf:rounded-[3px] zf:border-0 zf:bg-muted zf:py-0 zf:text-[9px] zf:leading-none zf:font-semibold zf:text-muted-foreground zf:shadow-none"
      >
        {studioTag}
      </Badge>
    </span>
  )
}
