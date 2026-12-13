/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useId, type ComponentProps } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Field, FieldLabel, FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Modal } from './modal'

export const requiredName = z.string().trim().min(1, '请填写名称')
export const duration = z
  .number({ error: '请填写时长' })
  .int('时长必须为整数')
  .min(1, '时长最短 1 秒')
  .max(30, '时长最长 30 秒')
export const modelFields = z.object({ image: z.string(), edit: z.string(), video: z.string() })

export function TextField({
  label,
  error,
  ...props
}: ComponentProps<typeof Input> & { label: string; error?: string }) {
  const id = useId()
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input {...props} id={id} aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined} />
      {error && (
        <span role="alert" className="zf:text-sm zf:text-destructive" id={id + '-error'}>
          {error}
        </span>
      )}
    </Field>
  )
}

const nameSchema = z.object({ name: requiredName })
export function NameDialog({
  title,
  label,
  initial,
  note,
  action,
  busy,
  onSave,
  close,
}: {
  title: string
  label: string
  initial: string
  note: string
  action: string
  busy: boolean
  onSave: (name: string) => Promise<boolean>
  close: () => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(nameSchema),
    defaultValues: { name: initial },
  })
  return (
    <Modal title={title} close={close}>
      <form
        noValidate
        onSubmit={handleSubmit(async ({ name }) => {
          if (await onSave(name)) close()
        })}
      >
        <FieldGroup>
          <TextField label={label} {...register('name')} autoFocus required error={errors.name?.message} />
          <p>{note}</p>
        </FieldGroup>
        <footer>
          <Button type="submit" disabled={busy || isSubmitting}>
            {action}
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
