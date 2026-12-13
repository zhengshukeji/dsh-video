/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MouseEvent } from 'react'

type Click = MouseEvent<HTMLButtonElement>
type Style = Partial<CSSStyleDeclaration>
const ink = 'var(--primary)'
const paper = 'var(--on-primary)'
const center = { left: '50%', top: '50%', translate: '-50% -50%' }
const face = { inset: '0', borderRadius: 'var(--radius-control)', display: 'grid', placeItems: 'center' }
const star = 'polygon(50% 0, 62% 37%, 100% 50%, 62% 63%, 50% 100%, 38% 63%, 0 50%, 38% 37%)'

// 动效层独立于按钮文案，发送状态切换时继续播放，结束后移除。
function part(stage: HTMLElement, style: Style, frames: Keyframe[], duration: number, delay = 0) {
  const node = stage.ownerDocument.createElement('span')
  Object.assign(node.style, { position: 'absolute', opacity: '0' }, style)
  stage.append(node)
  node.animate(frames, { duration, delay }).onfinish = () => node.remove()
  return node
}

function impact(stage: HTMLElement, { currentTarget: button }: Click) {
  const w = stage.clientWidth
  // 两层错位的漫画爆炸框，先顿一下再放大。
  const points = Array.from({ length: 52 }, (_, i) => {
    const angle = i * Math.PI / 26
    const r = i % 2 ? 0.56 : 0.82 + (i % 7) * 0.03
    return `${50 + Math.cos(angle) * r * 50}% ${50 + Math.sin(angle) * r * 50}%`
  })
  for (const [i, color] of [ink, paper].entries()) {
    part(stage, {
      ...center, width: 'calc(100% + 52px)', height: '144px', background: color,
      clipPath: 'polygon(' + points.join(',') + ')',
    }, [
      { opacity: 1, transform: 'scale(.5, .14)', easing: 'ease-out' },
      { opacity: 1, transform: `scale(${1 - i * 0.08}, ${1 - i * 0.24})`, offset: 0.25 },
      { opacity: 0, transform: 'scale(1.08, 1.2)' },
    ], 340, 85 + i * 30)
  }
  for (let i = 0; i < 36; i++) {
    const a = i * Math.PI / 18
    const x = Math.cos(a) * (w / 2 + 25)
    const y = Math.sin(a) * (63 + (i % 5) * 6)
    const sparkle = i % 5 === 2
    const angle = Math.atan2(y, x)
    const fly = (t: number, scale: number) =>
      `translate(${x * t}px, ${y * t}px) rotate(${angle + (sparkle ? t : 0)}rad) scale(${scale})`
    part(stage, {
      ...center, background: ink, width: sparkle ? '18px' : 14 + (i % 4) * 6 + 'px',
      height: sparkle ? '18px' : '5px', clipPath: sparkle ? star : 'polygon(0 50%,100% 0,85% 100%)',
    }, [
      { opacity: 0, transform: fly(0.4, 0) },
      { opacity: 1, transform: fly(0.78, 1.15), offset: 0.21, easing: 'ease-out' },
      { opacity: 0.85, transform: fly(0.96, 0.65), offset: 0.65 },
      { opacity: 0, transform: fly(1, 0) },
    ], 370 + (i % 4) * 65, 80 + (i % 3) * 18)
  }
  const punch = { backgroundColor: ink, color: paper, opacity: 1 }
  return button.animate([
    { transform: 'scale(1)' },
    { ...punch, transform: 'scale(.84,.68) rotate(-2deg)', offset: 0.15 },
    { ...punch, transform: 'scale(1.09,1.29) rotate(2deg)', offset: 0.25 },
    { ...punch, transform: 'translateX(-5px) scale(1.04,1.1) rotate(-1deg)', offset: 0.31 },
    { ...punch, transform: 'translateX(4px) scale(1.04,1.1)', offset: 0.37 },
    { ...punch, transform: 'translateX(-2px) scale(.96,.91)', offset: 0.48 },
    { transform: 'scale(1.02,1.06)', offset: 0.71 },
    { transform: 'scale(1)' },
  ], 560)
}

function energy(stage: HTMLElement, { currentTarget: button }: Click) {
  const w = stage.clientWidth
  // 旋转的轨迹同时汇到中心，再反向推出两圈波纹。
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16
    const trail = (angle: number, r: number, size: number) =>
      `translate(${Math.cos(angle) * (w / 2 + 58) * r}px, ${Math.sin(angle) * 80 * r}px) rotate(${angle - 0.55}rad) scaleX(${size})`
    part(stage, {
      ...center, width: '19px', height: '3px', borderRadius: '50%',
      background: `linear-gradient(90deg, ${ink}, transparent)`,
    }, [
      { opacity: 0, transform: trail(a, 1, 0.25) },
      { opacity: 1, transform: trail(a + 0.7, 0.84, 0.6), offset: 0.45, easing: 'ease-in' },
      { opacity: 1, transform: trail(a + 1.35, 0.04, 1.55) },
    ], 350 - (i % 4) * 34, (i % 4) * 34)
  }
  for (const delay of [350, 445]) {
    part(stage, { ...center, width: '152%', height: '132px', border: '2px solid ' + ink, borderRadius: '50%' }, [
      { opacity: 1, transform: 'scale(.02)', easing: 'cubic-bezier(.12,.75,.26,1)' },
      { opacity: 0, transform: 'scale(1)' },
    ], 425, delay)
  }
  part(stage, { ...center, width: '150%', height: '4px', background: ink, borderRadius: '50%' }, [
    { opacity: 1, transform: 'scaleX(.01)' },
    { opacity: 1, transform: 'scaleX(1)', offset: 0.28 },
    { opacity: 0, transform: 'scale(1.15,.1)' },
  ], 230, 325)
  part(stage, {
    ...face, background: `linear-gradient(115deg, transparent 41%, ${paper} 48%, ${ink} 49%, transparent 55%)`,
    backgroundSize: '300% 100%',
  }, [
    { opacity: 0, backgroundPosition: '100% 0' },
    { opacity: 0.85, offset: 0.42 },
    { opacity: 0, backgroundPosition: '0% 0' },
  ], 340, 515)
  return button.animate([
    { transform: 'scale(1)', easing: 'ease-in' },
    { transform: 'scale(.77,.68)', offset: 0.29, backgroundColor: ink, color: paper },
    { transform: 'scale(.08,.11)', offset: 0.42, backgroundColor: ink, color: paper },
    { transform: 'scale(1.12,1.22)', offset: 0.56, backgroundColor: ink, color: paper },
    { transform: 'scale(.97,.91)', offset: 0.72 },
    { transform: 'scale(1)' },
  ], 820)
}

type Point = [number, number]

function glass(stage: HTMLElement, event: Click) {
  const button = event.currentTarget
  const rect = button.getBoundingClientRect()
  const clamp = (n: number) => Math.max(0.12, Math.min(n, 0.88))
  const hit: Point = event.detail
    ? [clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height)]
    : [0.5, 0.5]
  // 同一条裂缝的两侧共享顶点，每片都裁自完整按钮，连字一起碎开。
  const rim: Point[] = [
    [0, 0], [.16, 0], [.31, 0], [.53, 0], [.64, 0], [.88, 0], [1, 0], [1, .44],
    [1, 1], [.83, 1], [.7, 1], [.47, 1], [.38, 1], [.19, 1], [0, 1], [0, .62],
  ]
  const inner = rim.map(([x, y], i): Point => {
    const r = 0.32 + (i % 3) * 0.14
    return [hit[0] + (x - hit[0]) * r, hit[1] + (y - hit[1]) * r]
  })
  const font = getComputedStyle(button).font
  const pieces = rim.flatMap((p, i) => {
    const j = (i + 1) % rim.length
    return [[hit, inner[i], inner[j]], [inner[i], p, rim[j], inner[j]]]
  })
  pieces.forEach((points, i) => {
    const x = points.reduce((sum, p) => sum + p[0], 0) / points.length
    const y = points.reduce((sum, p) => sum + p[1], 0) / points.length
    const angle = Math.atan2(y - hit[1], x - hit[0])
    const dx = Math.cos(angle) * (33 + (i % 5) * 8)
    const dy = Math.sin(angle) * 72 - 54 - (i % 4) * 7
    const turn = (i % 2 ? 1 : -1) * (80 + (i % 5) * 32)
    const frames: Keyframe[] = [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 1, transform: 'scale(.94)', offset: 0.14 },
    ]
    for (let step = 1; step <= 8; step++) {
      const t = step / 8
      const fall = dy * t + 92 * t * t
      frames.push({
        offset: 0.14 + 0.86 * t,
        transform: `perspective(320px) translate(${dx * t}px, ${fall}px) rotateZ(${turn * t}deg) rotateY(${turn * 1.8 * t}deg) scale(${0.94 - 0.48 * t})`,
        opacity: Math.min(1, (1 - t) * 2.5),
      })
    }
    part(stage, {
      ...face, font, color: paper, whiteSpace: 'nowrap',
      background: `linear-gradient(${115 + i * 7}deg, ${ink} 20%, color-mix(in srgb, ${ink} 58%, ${paper}) 47%, ${ink} 51%)`,
      clipPath: 'polygon(' + points.map(([u, v]) => `${u * 100}% ${v * 100}%`).join(',') + ')',
      transformOrigin: `${x * 100}% ${y * 100}%`,
    }, frames, 620 + (i % 4) * 60).textContent = button.textContent
  })
  return button.animate([
    { opacity: 0, transform: 'scale(.95)' },
    { opacity: 0, transform: 'scale(.72)', offset: 0.34 },
    { opacity: 1, transform: 'scale(1.08)', offset: 0.7 },
    { opacity: 1, transform: 'scale(1)' },
  ], 550)
}

function clapper(stage: HTMLElement, { currentTarget: button }: Click) {
  const angle = Math.atan2(72, stage.clientWidth)
  const stripe = (deg: number) =>
    `repeating-linear-gradient(${deg}deg, ${ink} 0 15px, ${paper} 15px 29px)`
  const base = part(stage, {
    ...face, borderRadius: '0 0 var(--radius-control) var(--radius-control)', paddingTop: '9px',
    font: getComputedStyle(button).font, color: paper, whiteSpace: 'nowrap',
    background: `${stripe(-55)} top / 100% 9px no-repeat ${ink}`,
  }, [
    { opacity: 0, transform: 'scaleY(.8)' },
    { opacity: 1, transform: 'scaleY(1)', offset: 0.1 },
    { opacity: 1, transform: 'translateY(0)', offset: 0.5 },
    { opacity: 1, transform: 'translateY(4px) scaleY(.89)', offset: 0.54 },
    { opacity: 1, transform: 'translateY(0)', offset: 0.62 },
    { opacity: 1, offset: 0.81 },
    { opacity: 0, transform: 'scaleY(.95)' },
  ], 920)
  base.textContent = button.textContent
  // 板沿左侧铆钉转动，宽屏时缩小角度，让板头抬升的高度保持一致。
  part(stage, {
    bottom: '100%', left: '0', width: '100%', height: '13px', transformOrigin: '7px 100%',
    borderRadius: '4px 4px 0 0', border: '1px solid ' + ink,
    background: `radial-gradient(circle at 6px 6px, ${paper} 2px, ${ink} 2.5px 7px, transparent 7.5px), ${stripe(55)}`,
  }, [
    { opacity: 0, transform: 'rotate(0)' },
    { opacity: 1, transform: 'rotate(0)', offset: 0.06, easing: 'cubic-bezier(.15,.8,.22,1)' },
    { opacity: 1, transform: `rotate(-${angle}rad)`, offset: 0.32 },
    { opacity: 1, transform: `rotate(-${angle}rad)`, offset: 0.42, easing: 'ease-in' },
    { opacity: 1, transform: 'rotate(0)', offset: 0.5 },
    { opacity: 1, transform: 'translateY(6px)', offset: 0.54 },
    { opacity: 1, transform: 'rotate(-1.6deg)', offset: 0.61 },
    { opacity: 1, transform: 'rotate(0)', offset: 0.67 },
    { opacity: 1, offset: 0.81 },
    { opacity: 0, transform: 'translateY(8px)' },
  ], 920)
  for (let i = 0; i < 9; i++) {
    const a = (i - 8) * Math.PI / 8
    const ray = (r: number, size: number) => `rotate(${a}rad) translateX(${r}px) scaleX(${size})`
    part(stage, {
      ...center, top: '-6px', left: '94%', width: '19px', height: '4px', borderRadius: '50%', background: ink,
    }, [
      { opacity: 0, transform: ray(4, 0.2) },
      { opacity: 1, transform: ray(24, 1.2), offset: 0.25, easing: 'ease-out' },
      { opacity: 0, transform: ray(43 + (i % 3) * 11, 0.1) },
    ], 340, 455)
  }
  return button.animate([
    { opacity: 1 }, { opacity: 0, offset: 0.1 }, { opacity: 0, offset: 0.81 }, { opacity: 1 },
  ], 920)
}

export const motions = { impact, energy, glass, clapper }
