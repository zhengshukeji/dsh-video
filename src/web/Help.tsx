/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react'
import { Modal } from '@/components/common/modal'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { exampleScene } from './script-example.ts'

const guides = {
  项目首页: [
    ['新建项目', '点击「新建项目」，填写项目名称并选择画幅。横屏视频选 16:9，手机竖屏视频选 9:16，方形视频选 1:1。'],
    ['统一画面风格', '在「剧本 → AI 创作」或项目设置里选择画面风格。展开「高级配置」可编辑风格提示词，重新点选预设可恢复原始提示词。所有分集共用，已有图片和视频不会改变。'],
    ['从剧本或镜头开始', '有故事就先写剧本。手上已有图片或视频，可以直接进入「分镜」添加镜头，导入素材。'],
    ['制作多集视频', '点击项目名旁的集名，可以添加、切换或重命名分集。每集有自己的剧本和分镜，共用项目资产库。'],
  ],
  剧本: [
    ['写下第一场戏', '直接输入或粘贴正文，也可以导入 TXT 或 Markdown 文件。正文会自动保存到当前分集。空白剧本可以点击「使用示例」试写。'],
    ['场景、动作和对白', '换场时另起一段，先写地点和时间，再写动作和对白。同一角色尽量用同一个名字。把情绪写成镜头能拍到的动作，比如把“她很紧张”改成“她反复拧着衣角”。', exampleScene],
    ['让 AI 帮你写', '点击「生成剧本」，或在主会话里说说你的想法。写之前，主会话会问你这集怎么做。默认选中「一步一步来」，写完先弹出预览，采用后才会改动正文。也可以选「保留草稿」稍后再看。'],
    ['一条龙做到成片', '选「一条龙做到成片」后，AI 会直接采用新剧本、追加分镜并继续制作。已有剧本时，也可以在主会话里说「这集一条龙制作」。授权仅限本轮、本集，生成图片和视频仍会逐批确认费用。'],
    ['续写和润色', '先写入或导入正文，再按需填写补充要求。续写会接着原文往下写，润色会调整整篇表达。上方的类型和时长只用于生成剧本。'],
    ['把剧本拆成镜头', '点击「提取资产与分镜」，核对角色和镜头顺序后再确认。同名资产会复用，分镜会追加到当前分集末尾。'],
    ['找回之前的内容', '在「版本历史」中切换剧本版本和 AI 草稿。5 分钟内的连续手动编辑合并为一个版本。恢复时会先保留当前正文，不改动资产和分镜。'],
  ],
  资产库: [
    ['哪些内容值得存', '把反复出镜的人物、场景和物品建成资产。比如同一位主角的发型、外套和随身相机，可以写进角色描述。'],
    ['整理参考图', '点击「新建资产」，选择或输入类别。保存后可以导入图片，也可以填写提示词生成图片。点击图片能查看或切换版本。'],
    ['在镜头中复用', '到「分镜」添加或编辑镜头，在「关联资产」中选取需要的角色、场景和道具。项目内各集都能使用这些资产。'],
  ],
  分镜: [
    ['安排镜头', '点击「添加镜头」，写下画面、对白和时长，按需关联资产。拖动序号调整顺序，也可以在「更多操作」里上移或下移镜头。'],
    ['预览和生成', '点击一行镜头，在预览区切换「分镜图」和「视频」，导入或生成素材。用左右箭头切换镜头，点击「历史版本」查看和采用其他版本。'],
    ['批量生成', '直接点击「生成全部分镜图」或「生成全部视频」处理本集。只想生成部分镜头时，先勾选它们。已有同类任务未完成的镜头会跳过。进度可在右上角「任务」里查看。'],
    ['导出素材', '导出本集全部镜头、剧本和项目资产。导出完成后点击「打开文件夹」，也可以在「任务 → 已完成」里找到结果。'],
    ['一键成片', '点击「一键成片」可选中还缺视频的镜头。视频齐全后，调整原声和背景音乐，按镜头顺序导出 MP4。'],
  ],
}

type Topic = keyof typeof guides

export function Help({ close }: { close: () => void }) {
  const [topic, setTopic] = useState<Topic>('项目首页')
  return (
    <Modal title="使用指南" style="zf-form zf-guide" close={close}>
      <ToggleGroup
        type="single"
        aria-label="指南分类"
        className="zf:w-full"
        value={topic}
        onValueChange={(value) => {
          if (value) setTopic(value as Topic)
        }}
      >
        {Object.keys(guides).map((name) => (
          <ToggleGroupItem key={name} value={name}>{name}</ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div key={topic} className="zf-modal-list" role="region" aria-label={topic + '指南'} tabIndex={0}>
        {guides[topic].map(([title, text, example]) => (
          <section key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
            {example && <div className="zf-wrap zf:rounded-md zf:bg-muted zf:p-3 zf:leading-relaxed">{example}</div>}
          </section>
        ))}
      </div>
    </Modal>
  )
}
