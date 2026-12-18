import { randomUUID } from 'node:crypto'
import { roles } from './router.mjs'
import { loadPack, mountPack } from './capabilities.mjs'

// Session identity selects one previously used role, never a file or plugin path.
export function parseResume(value) {
  if (value === undefined) return null
  const id = /^lumen-([a-z]+)-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(value)?.[1]
  if (!id || !Object.hasOwn(roles,id)) throw Error('无效的 Lumen 专业会话 ID')
  return { role:id, sessionId:value }
}

export function checkHistory(events, route) {
  // DSH appends this boundary when SessionStore restores an event log.
  const last = events.at(-1)?.type === 'session/end-seed' ? events.at(-2) : events.at(-1)
  if (last?.type !== 'turn/end' || last.data.reason?.kind !== 'completed') {
    throw Error('该会话没有正常结束。请核对外部作业状态，已停止自动续跑。')
  }
  const request = events.findLast(e => e.type === 'request/context')?.data
  if (request?.provider !== route.provider || request.model !== route.model) {
    throw Error('恢复会话时必须使用原模型和提供方。')
  }
}

export async function openRole(ctx, id, modelRoute, resume) {
  const pack = await loadPack(id)
  const task = { active:false, enableMcp:modelRoute.provider !== 'offline' }
  const restoring = resume?.role === id
  const sessionId = restoring ? resume.sessionId : 'lumen-' + id + '-' + randomUUID()
  const options = {
    agentOptions: { ...modelRoute },
    async setup(scope, agent) {
      if (restoring) checkHistory(agent.session.snapshotEvents(), modelRoute)
      await scope.plugin({
        name: 'lumen-' + id,
        inject: ['skills', 'tools', 'systemPrompt'],
        apply: inner => mountPack(inner, agent, pack, task),
      })
    },
  }
  const handle = restoring
    ? await ctx.agents.resume({ resumeSessionId:sessionId, ...options })
    : await ctx.agents.create({ sessionId, ...options })
  return { handle, task, sessionId, restoring }
}
