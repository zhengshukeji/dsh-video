/*
 * Copyright (c) 2026 整数科技（丽水）有限公司
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ChatAgent, DraftRequests } from './text.ts'
import type { Studio } from '../core/studio.ts'
import { readText } from '../core/scripts.ts'
import { check, lookup, string } from '../core/store.ts'
import { checkOrigin, safeError } from '../models/gateway.ts'
import type {
  Command, Draft, DraftReview, Generate, Location, Mutation, Publish, Snapshot, Target, TextMode,
} from '../shared/studio.ts'
import { assetCategories, ratios, studioModel, textModes } from '../shared/studio.ts'

type Execution = { agent: ChatAgent; signal: AbortSignal }
type Turn = {
  full?: Target & { workspace: string }
  request?: string
  stage?: 'draft' | 'storyboard' | 'done'
}
type Answer = { answers: { id: string; selected: string[]; custom?: string }[] }
export interface ToolHost {
  tools: {
    register(tool: {
      name: string
      description: string
      parameters: object
      output: {
        schema: object
        render: (args: unknown, value: string) => { type: 'text'; text: string }[]
        presentationMeta?(args: unknown, value: string): { studioDraft: DraftReview } | null
      }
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
const draftOutput = {
  ...output,
  // 仅传定位信息，工作台按最新项目版本读取拆解结果。
  presentationMeta(_: unknown, value: string) {
    const { preview, workspace, project, episode, id } = JSON.parse(value)
    return preview ? { studioDraft: { workspace, project, episode, id } } : null
  },
}

function sameTarget(target: Target & { workspace: string }, s: Snapshot) {
  return target.workspace === s.workspace && target.project === s.current?.project && target.episode === s.current.episode
}

// 同一轮可以查进度、读资料，但不能把写稿、拆解和生成串成一批工具调用。
function checkStep(turn: Turn, name: string, args: Record<string, unknown>, s: Snapshot) {
  const inspecting = name === 'context' && args.request === undefined && args.mode === undefined && args.fullWorkflow !== true
  if (inspecting || name === 'models' || name === 'tasks') return
  check(turn.stage !== 'done', '本步已结束，请告知用户结果，等用户下一条指令再继续')
  // 工作台消息自带编号，仍须先读取创作资料，不能直接交稿跳过制作方式选择。
  if (name === 'text') check(turn.stage === 'draft', '请先用 video-context 读取本次创作资料')
  if (turn.request) {
    check(
      (name === 'text' || name === 'context') && args.request === turn.request && args.fullWorkflow !== true,
      '请按创作编号用 video-text 保存本次结果，不要执行其他步骤',
    )
    return
  }
  if (turn.full) {
    const otherEpisode = args.op === 'episode' || (args.op === 'renameEpisode' && args.id !== turn.full.episode)
    check(
      sameTarget(turn.full, s) && name !== 'project' && !otherEpisode,
      '一条龙仅限确认时的项目和分集，请停止并核对目标',
    )
    check(args.request === undefined, '一条龙仅限本轮新建的创作任务，请用 mode 获取新的创作编号')
  }
  if (turn.stage === 'storyboard') {
    check(
      name === 'edit' && !['script', 'apply', 'episode'].includes(String(args.op)),
      '请先让用户核对资产和分镜，等待下一条指令再继续',
    )
  }
}

export function registerTools(ctx: ToolHost, studio: Studio, drafts: DraftRequests) {
  const turns = new Map<string, Turn>()
  type Run = (
    args: Record<string, unknown>, at: Location | undefined, exec: Execution, snapshot: Snapshot, turn: Turn,
  ) => Promise<unknown>
  function tool(name: string, description: string, props: object, required: string[], run: Run) {
    ctx.tools.register({
      name: 'video-' + name,
      description,
      parameters: { ...object(props), required },
      output: name === 'text' ? draftOutput : output,
      async execute(args, exec) {
        check(exec.agent, '需要从桌面端主对话调用')
        try {
          const session = exec.agent.session.id
          let turn = turns.get(session)
          if (!turn) {
            turn = { request: drafts.running(session) }
            turns.set(session, turn)
          }
          // 部分模型会用空字符串补齐可选编号，步骤校验和创作处理都应视为未传。
          if (name === 'context' && typeof args.request === 'string' && !args.request.trim()) {
            args = { ...args, request: undefined }
          }
          const snapshot = studio.snapshot()
          checkStep(turn, name, args, snapshot)
          return JSON.stringify(await run(args, snapshot.current, exec, snapshot, turn))
        } catch (err) {
          throw new Error(safeError(err))
        }
      },
    })
  }
  async function ask(exec: Execution, id: string, question: object) {
    const result = await ctx.userQuestions
      .ask({
        agent: exec.agent,
        signal: exec.signal,
        questions: [{ id, ...question }],
      })
      .catch((err) => {
        if (err.code === 'ASK_CANCELLED') return { answers: [] }
        throw err
      })
    const answer = result.answers.find((a) => a.id === id)
    return answer?.selected.length === 1 && !answer.custom?.trim() ? answer.selected[0] : undefined
  }
  async function confirm(exec: Execution, title: string, detail: string, yes = '确认执行') {
    const choice = await ask(exec, 'video-approval', {
      question: title,
      detail,
      intent: { kind: 'approval', approve: yes, reject: '取消' },
      options: [{ label: '取消' }, { label: yes }],
    })
    return choice === yes
  }
  async function chooseWorkflow(exec: Execution, episode: string) {
    const step = '一步一步来'
    const full = '一条龙做到成片'
    const choice = await ask(exec, 'video-workflow', {
      question: '这集怎么做？',
      detail: episode + '\n仅限本轮、本集。生成图片和视频仍会逐批确认费用。',
      options: [
        { label: step + '（推荐）', description: '写好后直接更新剧本，原文可从版本历史恢复。等你说继续再做下一步。' },
        { label: full, description: '直接更新剧本，追加分镜，继续制作到成片。' },
      ],
    })
    // 桌面端会去掉选项的推荐标记，只有明确选中一条龙才授权。
    check(choice === step || choice === step + '（推荐）' || choice === full, '未选择制作方式，已停止本次创作')
    return choice === full
  }
  tool(
    'context',
    '查看当前视频项目。工作台消息带创作编号时只传 request。主聊天创作时传 mode 获取资料和编号，再用 video-text 保存。生成剧本前工具会询问制作方式，无需另问。只有返回 fullWorkflow 为 true 才能连续制作。',
    {
      request: text,
      mode: choices(...Object.keys(textModes)),
      fullWorkflow: {
        type: 'boolean',
        description: '已有剧本且用户明确要求一条龙制作本集时传 true，主会话会请求本次授权。生成剧本时自动询问，无需传入。不可与 request 同用。',
      },
    },
    [],
    async ({ request, mode, fullWorkflow }, at, exec, s, turn) => {
      check(request === undefined || fullWorkflow !== true, '带创作编号时请只传 request')
      const session = exec.agent.session.id
      if (request !== undefined || mode !== undefined) {
        check(studioModel(exec.agent.model.current()), '请在主会话选择整数云模型')
        if (request === undefined) {
          check(s.current && s.project, '请先选择或新建视频项目')
          const ep = lookup(s.project.episodes, s.current.episode)
          request = drafts.prepare(s.project, ep, mode as TextMode, session, s.workspace, true).request
        }
      }
      const task = request === undefined ? undefined : drafts.get(String(request), session, s.workspace)
      // 只在首次读取本轮、本集的新剧本任务时询问。
      const writing = turn.stage !== 'draft' && task?.source.mode === 'write' && task.phase === 'running' && sameTarget(task, s)
      if (!turn.full && (writing || fullWorkflow === true)) {
        check(at && s.project, '请先选择或新建视频项目')
        const ep = lookup(s.project.episodes, at.episode)
        const episode = `《${s.project.name}》 / ${ep.name}`
        turn.stage = 'done'
        const full = writing
          ? await chooseWorkflow(exec, episode)
          : await confirm(
              exec,
              '允许一条龙制作本集？',
              episode + '\n本轮可直接采用新剧本、追加分镜并继续制作到成片。生成图片和视频仍会逐批确认费用。',
              '同意一条龙制作',
            )
        check(writing || full, '已取消一条龙制作，请等用户下一条指令')
        exec.signal.throwIfAborted()
        if (full) {
          const target = { workspace: s.workspace, project: at.project, episode: at.episode }
          const latest = studio.snapshot()
          check(sameTarget(target, latest) && latest.current?.revision === at.revision, '项目或分集已变化，请重新确认')
          turn.full = target
        }
        turn.stage = undefined
      }
      if (task) {
        turn.request = String(request)
        turn.stage = 'draft'
        return { request, ...task.source, fullWorkflow: !!turn.full }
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
        fullWorkflow: !!turn.full && turn.stage !== 'done' && sameTarget(turn.full, s),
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
    '编辑当前项目。episode 添加分集，renameEpisode 传分集 id 和新名称 name 改名，不切换分集。script 仅用于用户要求直接写入的现成文案，创作请用 video-text。asset/shot 传 values 新建或带 id 局部修改，shot.assets 使用资产 ID。duplicate 按 id 复制资产或分镜。move 的 index 从 0 起。version 采用历史文件，discard 删除版本。用户要求使用历史剧本或追加已有拆解结果时用 apply 传 id。script 和 apply 均需确认，原分镜保留。',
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
    async (args, at, exec, snapshot, turn) => {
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
      if (args.op === 'apply' || args.op === 'script') {
        const p = snapshot.project
        check(p && at, '请选择视频项目')
        const ep = lookup(p.episodes, at.episode)
        const cmd = args.op === 'apply'
          ? { op: 'apply' as const, id: string(args.id, true) }
          : { op: 'script' as const, script: string(args.script) }
        const draft: Draft = cmd.op === 'apply' ? readText(p, ep, cmd.id).draft : cmd
        const title = draft.script === undefined ? '采用这份拆解并追加分镜？'
          : !draft.script.trim() ? '清空本集剧本？'
          : ep.script ? '替换本集剧本？' : '采用这份剧本？'
        const preview = draft.script ?? [
          ...(draft.assets ?? []).map((a) => a.kind + ' · ' + a.name),
          ...(draft.shots ?? []).map((shot, i) => `${i + 1}. ${shot.description}（${shot.seconds} 秒）`),
        ].join('\n')
        turn.stage = 'done'
        check(await confirm(exec, title, `《${p.name}》 / ${ep.name}\n\n${preview}`), '已取消，正文和分镜未改动')
        return studio.perform(cmd, at, exec.signal, undefined, snapshot.workspace)
      }
      if (!turn.full && (args.op === 'asset' || args.op === 'shot')) turn.stage = 'storyboard'
      if (args.op === 'discard' || args.op === 'remove') {
        const { project: p } = snapshot
        check(p && at, '请选择视频项目')
        const ep = lookup(p.episodes, at.episode)
        const target =
          p.assets.find((a) => a.id === args.id)?.name ??
          '镜头 ' + (ep.shots.findIndex((s) => s.id === args.id) + 1)
        check(
          await confirm(
            exec,
            '确认删除所选内容？',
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
    '保存主会话创作结果。request 沿用 video-context 返回的编号。生成或润色传完整 script，续写只传新增正文，保存后直接更新剧本。拆解传 assets 和 shots，镜头的 assets 填资产名称。分步制作保存后停下，拆解等用户确认。一条龙按返回状态继续，不重复应用。',
    {
      request: text,
      script: text,
      assets: { type: 'array', items: object(asset) },
      shots: { type: 'array', items: object(shot) },
    },
    ['request'],
    async (args, at, exec, snapshot, turn) => {
      checkOrigin()
      const model = studioModel(exec.agent.model.current())
      check(model, '请在主会话选择整数云模型')
      const request = String(args.request)
      const session = exec.agent.session.id
      exec.signal.throwIfAborted()
      const { changed, split, ...result } = drafts.save(request, session, snapshot.workspace, model, args as Draft, at)
      studio.events.notify('state')
      turn.stage = 'done'
      if (!at || result.project !== at.project || result.episode !== at.episode) {
        const entry = split ? '拆解记录' : '版本历史'
        return { ...result, status: '已切换项目或分集，结果保存在原分集的「' + entry + '」，请停止后续操作。' }
      }
      const full = turn.full && sameTarget(turn.full, snapshot)
      if (split) {
        if (!full || changed) {
          return {
            ...result,
            preview: true,
            workspace: snapshot.workspace,
            status: (changed ? '创作期间正文已变化。' : '') + '请用户核对拆解结果，确认后再追加分镜。停止后续操作。',
          }
        }
        await studio.perform({ op: 'apply', id: result.id }, at, exec.signal, undefined, snapshot.workspace)
      } else if (!result.applied) {
        return { ...result, status: '正文或任务状态已变化，结果已存入「版本历史」，未覆盖正文。请停止后续操作。' }
      } else if (!full) {
        return { ...result, status: '已更新本集剧本，请告知用户结果，等下一条指令。' }
      }
      turn.request = undefined
      turn.stage = undefined
      return { ...result, applied: true, status: '已按本次一条龙授权采用，请核对项目后继续下一步，勿重复应用' }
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
    async (args, at, exec, _, turn) => {
      const result = await studio.perform({ op: 'generate', input: args as Generate }, at, exec.signal, {
        approve: (summary) => {
          turn.stage = 'done'
          return confirm(exec, '使用整数云模型生成并按量计费？', summary)
        },
      })
      if (turn.full) turn.stage = undefined
      return result
    },
  )
  tool(
    'tasks',
    '查询视频工作台任务进度及成品路径。可按任务 ID 筛选，stop 停止尚未提交的排队任务。',
    { task: text, stop: { type: 'boolean' } },
    [],
    async (args, at, exec, { jobs, root }, turn) => {
      if (args.stop) {
        const task = lookup(jobs, String(args.task))
        if (turn.full) {
          check(task.project === turn.full.project && task.episode === turn.full.episode, '只能操作已确认分集的任务')
        }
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
    async (args, at, exec, _, turn) => {
      const result = await studio.perform({ op: 'publish', input: args as Publish }, at, exec.signal)
      turn.stage = 'done'
      return result
    },
  )
  return (session: string) => {
    turns.delete(session)
    drafts.endTurn(session)
  }
}
