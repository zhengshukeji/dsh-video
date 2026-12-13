/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useId, type ComponentProps } from 'react'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type Option = string | { value: string; label: string; disabled?: boolean }

export function Choice({
  label,
  options,
  placeholder,
  clearable,
  className,
  ...props
}: ComponentProps<typeof Select> & {
  label: string
  options: readonly Option[]
  placeholder?: string
  clearable?: boolean
  className?: string
}) {
  return (
    <Select {...props}>
      <SelectTrigger className={className} aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {clearable && <SelectItem value="">{placeholder}</SelectItem>}
          {options.map((item) => {
            const option = typeof item === 'string' ? { value: item, label: item } : item
            return (
              <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </SelectItem>
            )
          })}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

export function CategoryField({
  options,
  value,
  onChange,
  error,
  ...props
}: Pick<ComponentProps<typeof Input>, 'ref' | 'onBlur' | 'name'> & {
  options: string[]
  value: string
  onChange: (value: string) => void
  error?: string
}) {
  const id = useId()
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>类别（可自定义）</FieldLabel>
      <div className="zf:relative">
        <Input
          {...props}
          id={id}
          required
          autoComplete="off"
          placeholder="选择或输入新类别"
          className="zf:pr-10"
          aria-invalid={!!error}
          aria-describedby={error ? id + '-error' : undefined}
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => onChange(event.target.value)}
        />
        <Select
          value={options.includes(value) ? value : ''}
          onValueChange={(next) => {
            if (next) onChange(next)
          }}
        >
          <SelectTrigger
            aria-label="选择已有类别"
            className="zf:absolute zf:inset-y-0 zf:right-0 zf:w-9 zf:justify-center zf:border-0 zf:bg-transparent zf:px-0"
          />
          <SelectContent align="end" className="zf:min-w-44">
            <SelectGroup>
              {options.map((option) => (
                <SelectItem value={option} key={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      {error && (
        <span id={id + '-error'} role="alert" className="zf:text-sm zf:text-destructive">
          {error}
        </span>
      )}
    </Field>
  )
}

export function ModelSelect({
  label,
  value,
  onValueChange,
  models,
  placeholder,
}: {
  label: string
  value: string
  onValueChange: (value: string) => void
  models: string[]
  placeholder: string
}) {
  const options =
    value && !models.includes(value) ? [{ value, label: value + '（不可用）', disabled: true }, ...models] : models
  return (
    <Choice
      label={label}
      value={value}
      onValueChange={onValueChange}
      options={options}
      placeholder={placeholder}
      clearable
    />
  )
}
