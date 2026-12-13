/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ChatAgent, DraftRequests } from './text.ts'
import type { Studio } from '../core/studio.ts'
import { check, lookup } from '../core/store.ts'
import { checkOrigin, safeError } from '../models/gateway.ts'
import type { Command, Draft, Generate, Location, Mutation, Publish, Snapshot, TextMode } from '../shared/studio.ts'
import { assetCategories, ratios, studioModel, textModes } from '../shared/studio.ts'

type Execution = { agent: ChatAgent; signal: AbortSignal }
type Answer = { answers: { id: string; selected: string[]; custom?: string }[] }
export interface ToolHost {
  tools: {
    register(tool: {
      name: string
      description: string
      parameters: object
      output: { schema: object; render: (args: unknown, value: string) => { type: 'text'; text: string }[] }
      execute(args: Record<string, unknown>, exec: Execution): Promise<string>
    }): unknown
  }
  userQuestions: { ask(input: Execution & { questions: object[] }): Promise<Answer> }
}
const text = { type: 'string' }
const list = { type: 'array', items: text }
const number = { type: 'integer' }
const choices = (...values: string[]) => ({ type: 'string', enum: values })
const object = (properties: object) => ({ type: 'object', properties, additionalProperties: false })
const shot = { description: text, dialogue: text, prompt: text, motion: text, seconds: number, assets: list }
const asset = {
  name: text,
  kind: { type: 'string', description: '优先复用当前项目的 assetCategories，也可填写新类别，不能使用「全部」' },
  description: text,
  prompt: text,
}
const output = { schema: text, render: (_: unknown, value: string) => [{ type: 'text' as const, text: value }] }

export function registerTools(ctx: ToolHost, studio: Studio, drafts: DraftRequests) {
  type Run = (args: Record<string, unknown>, at: Location | undefined, exec: Execution, snapshot: Snapshot) => Promise<unknown>
  function tool(name: string, description: string, props: object, required: string[], run: Run) {
    ctx.tools.register({
      name: 'video-' + name,
      description,
      parameters: { ...object(props), required },
      output,
      async execute(args, exec) {
        check(exec.agent, '需要从桌面端主对话调用')
        try {
          const snapshot = studio.snapshot()
          return JSON.stringify(await run(args, snapshot.current, exec, snapshot))
        } catch (err) {
          throw new Error(safeError(err))
        }
      },
    })
  }
  async function confirm(exec: Execution, title: string, detail: string) {
    const yes = '确认执行'
    const result = await ctx.userQuestions
      .ask({
        agent: exec.agent,
        signal: exec.signal,
        questions: [
          {
            id: 'video-approval',
            question: title,
            detail,
            intent: { kind: 'approval', approve: yes, reject: '取消' },
            options: [{ label: '取消' }, { label: yes }],
          },
        ],
      })
      .catch((err) => {
        if (err.code === 'ASK_CANCELLED') return { answers: [] }
        throw err
      })
    const answer = result.answers.find((a) => a.id === 'video-approval')
    return answer?.selected.length === 1 && answer.selected[0] === yes && !answer.custom?.trim()
  }
  function paid(cmd: Command, at: Location | undefined, exec: Execution) {
    return studio.perform(cmd, at, exec.signal, {
      approve: (summary) => confirm(exec, '使用整数云模型生成并按量计费？', summary),
    })
  }
  tool(
    'context',
    '查看当前影视项目。工作台消息带创作编号时只传 request，读取提交时的资料。主聊天直接创作草稿时传 mode，获取资料和新编号。请亲自创作，再用 video-text 保存。',
    { request: text, mode: choices(...Object.keys(textModes)) },
    [],
    async ({ request, mode }, _, exec, s) => {
      if (request !== undefined || mode !== undefined) {
        check(studioModel(exec.agent.model.current()), '请在主会话选择整数云模型')
        const session = exec.agent.session.id
        if (request === undefined) {
          check(s.current && s.project, '请先选择或新建影视项目')
          const ep = lookup(s.project.episodes, s.current.episode)
          request = drafts.prepare(s.project, ep, mode as TextMode, session, s.workspace, true).request
        }
        return { request, ...drafts.get(String(request), session, s.workspace).source }
      }
      const p = s.project
      const projects = s.projects.map(({ id, name, updated, ratio, count, cover }) => ({
        id, name, updated, ratio, count, cover,
      }))
      if (!s.current || !p) return { projects, current: null }
      const e = lookup(p.episodes, s.current.episode)
      return {
        projects,
        current: s.current,
        name: p.name,
        models: { image: p.models.image, edit: p.models.edit, video: p.models.video },
        style: p.style,
        ratio: p.ratio,
        episodes: p.episodes.map(({ id, name }) => ({ id, name })),
        drafts: e.drafts.filter((draft) => !draft.applied),
        script: e.script,
        assetCategories: assetCategories(p.assets),
        assets: p.assets,
        shots: e.shots,
        music: p.music,
      }
    },
  )
  tool('models', '查询当前会话的整数云文本模型和可用的生图、改图、视频模型。', {}, [], async (_, __, exec) => {
    const model = studioModel(exec.agent.model.current())
    return {
      text: model ? [model] : [],
      ...(await studio.models(exec.signal)),
    }
  })
  tool(
    'project',
    '新建、复制或打开项目。open 可以指定 episode 切换分集，切换对所有主聊天会话生效。',
    { op: choices('new', 'open', 'copy'), name: text, ratio: choices(...ratios), project: text, episode: text },
    ['op'],
    async (args, at, exec) => {
      check(['new', 'open', 'copy'].includes(String(args.op)), '无效项目操作')
      return studio.perform(args as Command, at, exec.signal)
    },
  )
  tool(
    'edit',
    '编辑当前项目。episode 添加分集，renameEpisode 传分集 id 和新名称 name 改名，不切换分集。script 写剧本，asset/shot 传 values 新建或带 id 局部修改，shot.assets 使用资产 ID。duplicate 按 id 复制资产或分镜。move 的 index 从 0 起。version 采用历史文件，discard 删除版本。apply 用 id 应用当前分集的 video-text 草稿，先展示预览并取得用户同意。原分镜保留。',
    {
      op: choices(
        'settings',
        'episode',
        'renameEpisode',
        'script',
        'apply',
        'asset',
        'shot',
        'duplicate',
        'remove',
        'move',
        'version',
        'discard',
      ),
      id: text,
      index: number,
      name: text,
      script: text,
      kind: choices('image', 'video'),
      file: text,
      values: object({
        ...asset,
        ...shot,
        style: text,
        ratio: choices(...ratios),
        models: object({ image: text, edit: text, video: text }),
      }),
    },
    ['op'],
    async (args, at, exec, snapshot) => {
      check(
        [
          'settings',
          'episode',
          'renameEpisode',
          'script',
          'apply',
          'asset',
          'shot',
          'duplicate',
          'remove',
          'move',
          'version',
          'discard',
        ].includes(String(args.op)),
        '无效编辑操作',
      )
      if (args.op === 'apply') {
        return studio.perform({ op: 'apply', id: String(args.id) }, at, exec.signal)
      }
      if (args.op === 'discard' || args.op === 'remove') {
        const { project: p } = snapshot
        check(p && at, '请选择影视项目')
        const ep = lookup(p.episodes, at.episode)
        const target =
          p.assets.find((a) => a.id === args.id)?.name ??
          '镜头 ' + (ep.shots.findIndex((s) => s.id === args.id) + 1)
        check(
          await confirm(
            exec,
            '确认删除影视内容？',
            [p.name, ep.name, target, args.file].filter(Boolean).join(' / '),
          ),
          '已取消删除',
        )
      }
      return studio.perform(args as Mutation, at, exec.signal)
    },
  )
  tool(
    'text',
    '保存主会话自己创作的草稿，不调用模型，不修改正文。request 沿用 video-context 返回的编号。生成或润色传完整 script，续写只传新增正文。拆解传 assets 和 shots，镜头的 assets 填资产名称。保存后等待用户预览确认。',
    {
      request: text,
      script: text,
      assets: { type: 'array', items: object(asset) },
      shots: { type: 'array', items: object(shot) },
    },
    ['request'],
    async (args, _, exec, snapshot) => {
      checkOrigin()
      const model = studioModel(exec.agent.model.current())
      check(model, '请在主会话选择整数云模型')
      const result = drafts.save(String(args.request), exec.agent.session.id, snapshot.workspace, model, args as Draft)
      studio.events.notify('state')
      return result
    },
  )
  tool(
    'generate',
    '为当前资产或镜头批量生成图片，或为镜头生成视频。一次传入全部目标 ID。reference=false 仅用文字，默认用关联资产生成分镜图、用分镜图生成视频。返回任务号，未完成前不能声称生成成功。',
    {
      kind: choices('image', 'video'),
      ids: list,
      model: text,
      editModel: text,
      seconds: number,
      size: text,
      quality: text,
      reference: { type: 'boolean' },
    },
    ['kind', 'ids'],
    (args, at, exec) => paid({ op: 'generate', input: args as Generate }, at, exec),
  )
  tool(
    'tasks',
    '查询影视工作台任务进度及成品路径。可按任务 ID 筛选，stop 停止尚未提交的排队任务。',
    { task: text, stop: { type: 'boolean' } },
    [],
    async (args, at, exec, { jobs, root }) => {
      if (args.stop) {
        const task = lookup(jobs, String(args.task))
        check(task.state === 'queued', '只允许停止排队任务')
        return studio.perform({ op: 'stop', project: task.project, task: task.id }, at, exec.signal)
      }
      return { root, jobs: args.task ? [lookup(jobs, String(args.task))] : jobs.slice(0, 40) }
    },
  )
  tool(
    'publish',
    'export 按顺序导出当前分集的素材与剧本，render 合成 MP4。music 使用已导入音乐的 file，音量 0 到 100。返回任务号，通过 video-tasks 查结果。',
    { kind: choices('export', 'render'), music: text, original: number, background: number },
    ['kind'],
    (args, at, exec) => studio.perform({ op: 'publish', input: args as Publish }, at, exec.signal),
  )
}
