/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useWork } from '@/work'

const schema = z.object({ directory: z.string().min(1, '请填写文件夹的绝对路径') })

export function StorageSettings({ blocked = false }: { blocked?: boolean }) {
  const { snapshot, busy, send, pickDirectory, refresh, unsaved } = useWork()
  const [picking, setPicking] = useState(false)
  const {
    register,
    watch,
    handleSubmit,
    setValue,
    reset,
    clearErrors,
    setError,
    formState: { isDirty, isSubmitting, errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { directory: snapshot.root } })
  const locked = picking || isSubmitting || busy
  function report(error: unknown) {
    setError('directory', { message: error instanceof Error ? error.message : String(error) })
  }
  async function choose() {
    setPicking(true)
    clearErrors()
    try {
      const path = await pickDirectory()
      if (path) setValue('directory', path, { shouldDirty: true, shouldValidate: true })
    } catch (error) {
      report(error)
    } finally {
      setPicking(false)
    }
  }
  return (
    <section>
      <form
        noValidate
        onSubmit={handleSubmit(async ({ directory }) => {
          if (!isDirty || locked || blocked) return
          if (unsaved.current !== undefined) {
            report('剧本还未保存，请保存后再切换目录')
            return
          }
          try {
            await send('/storage', { action: 'change', directory })
            await refresh()
            reset()
          } catch (error) {
            report(error)
          }
        })}
      >
        <Field data-invalid={!!errors.directory}>
          <FieldLabel htmlFor="studio-directory">项目存储位置</FieldLabel>
          <div className="zf-row">
            <Input
              id="studio-directory"
              {...register('directory')}
              readOnly={locked}
              title={watch('directory')}
              placeholder="填写已有文件夹的绝对路径"
              aria-invalid={!!errors.directory}
              aria-describedby="studio-directory-help"
              autoComplete="off"
            />
            <Button variant="outline" disabled={locked} onClick={choose}>
              <FolderOpen data-icon="inline-start" />
              选择文件夹
            </Button>
          </div>
          <small id="studio-directory-help">切换后只显示新目录中的项目，原文件保留在原处。</small>
          {errors.directory && (
            <span role="alert" className="zf-fail">
              {errors.directory.message}
            </span>
          )}
        </Field>
        {isDirty && (
          <>
            <p className="zf:break-all">当前目录　{snapshot.root}</p>
            {blocked && <small>项目设置保存后才能切换目录。</small>}
            <div className="zf-row zf:justify-end">
              <Button variant="outline" disabled={locked} onClick={() => reset()}>
                取消
              </Button>
              <Button type="submit" disabled={locked || blocked}>
                切换目录
              </Button>
            </div>
          </>
        )}
      </form>
    </section>
  )
}
