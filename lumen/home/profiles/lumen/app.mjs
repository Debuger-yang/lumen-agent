import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { createRouter, roles } from './router.mjs'
import { handoff } from './capabilities.mjs'
import { openRole, parseResume } from './session.mjs'
import { OfflineModel } from './offline-model.mjs'
import { readModelRoute, requireProvider } from './model-routing.mjs'

export const name = 'lumen'
export const inject = ['agents', 'agentLoop', 'llm', 'skills', 'tools', 'sessionPersistence', 'sessionData', 'systemPrompt']

function send(ctx, agent, text) {
  return new Promise((resolve, reject) => {
    let failure
    const offError = ctx.on('agent/error', e => { if (e.agent === agent) failure = e.error })
    const offStatus = ctx.on('agent/status', e => {
      if (e.agent !== agent || e.status !== 'idle') return
      offError()
      offStatus()
      if (failure) reject(failure)
      else resolve()
    })
    agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  })
}

async function run(ctx, requests) {
  const modelRoute = readModelRoute()
  const resume = parseResume(process.env.LUMEN_RESUME)
  if (resume && !requests.length) throw Error('恢复会话时请提供本轮任务。')
  // Other profile plugins may register their adapters after this plugin mounts.
  await ctx.get('loader')?.await()
  requireProvider(ctx.llm, modelRoute)
  const offline = modelRoute.provider === 'offline'
  if (!offline && requests.length === 0) throw Error('使用外部适配器时请明确提供任务。')
  console.log('Lumen | ' + (offline ? '离线流程验证' : '专业助手') + ' · 固定样本 DEMO-A / R2 · 仅供演示')
  if (!offline && process.env.LUMEN_MCP_CONFIG) console.log('已配置专业 MCP。sample_ 工具仅返回演示数据。')
  console.log('模型 ' + modelRoute.provider + '/' + modelRoute.model)
  const sessions = new Map()
  const next = createRouter(resume?.role)
  try {
    const examples = ['检查近光配光', '继续对比上一版', '检查支架装配间隙', '驱动电流调整后，复核温升和配光', '帮我看看仿真结果']
    for (const request of requests.length ? requests : examples) {
      const plan = next(request)
      if (resume && !sessions.size && plan.ids.length && (plan.ids.length !== 1 || plan.ids[0] !== resume.role)) {
        throw Error('首轮任务与待恢复会话的专业不同或涉及多个专业，请先单独恢复原专业。')
      }
      console.log('\n' + request + '\n  [' + plan.mode + '] ' + plan.reason)
      const reports = {}
      for (const id of plan.ids) {
        if (plan.ids.includes('electrical') && (id === 'cae' || id === 'optics') && !reports.electrical) {
          console.log('    ' + roles[id].label + '等待电气工具提供本轮结构化数据。')
          continue
        }
        if (!offline) console.log('  ' + roles[id].label)
        const reused = sessions.has(id)
        if (!reused) sessions.set(id, await openRole(ctx, id, modelRoute, resume))
        const { handle, task, sessionId, restoring } = sessions.get(id)
        if (!reused) console.log('    会话 ID ' + sessionId)
        task.inputs = handoff(id, reports)
        task.report = undefined
        task.active = true
        try {
          const first = handle.agent.session.snapshotEvents().length
          await send(ctx, handle.agent, plan.text)
          const events = handle.agent.session.snapshotEvents().slice(first)
          const end = events.findLast(e => e.type === 'turn/end')?.data.reason
          if (end?.kind !== 'completed') throw Error('本轮未完成：' + (end?.kind ?? '缺少结束记录'))
          const messages = events.filter(e => e.type === 'assistant/message')
          const toolCount = events.filter(e => e.type === 'tool/result').length
          if (offline && (!task.report || toolCount !== 1 || messages.length !== 2)) {
            throw Error('演示未完成模型 → 工具 → 模型回路')
          }
          console.log('    ' + (reused ? '复用' : restoring ? '恢复' : '新建') + '专业会话 · ' + messages.length + ' 次模型响应 / ' + toolCount + ' 次工具结果')
          if (!offline) {
            const reply = messages.at(-1)?.data.message.content
              .filter(block => block.type === 'text').map(block => block.text).join('')
            if (reply) console.log('    ' + reply)
          }
          if (task.report) {
            reports[id] = task.report
            console.log('    ' + JSON.stringify(task.report.values))
          } else {
            console.log('    本轮没有可交接的专业工具报告。')
          }
        } finally {
          task.active = false
          task.inputs = undefined
        }
      }
    }
  } finally {
    await Promise.all([...sessions.values()].map(s => s.handle.dispose()))
  }
}

export function apply(ctx) {
  const exit = ctx.get('appExit')
  const args = ctx.get('cmdlineArgs').get()
  ctx.llm.registerAdapter(['offline'], new OfflineModel())
  void run(ctx, args).then(() => exit(0), error => {
    console.error(error)
    exit(1)
  })
}
