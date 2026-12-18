import { readFile } from 'node:fs/promises'
import { roles } from './router.mjs'
import { mountRoleMcp } from './mcp-access.mjs'

// Only these revision-matched, typed values may flow between roles in one turn.
export function handoff(id, reports) {
  const fields = { cae: ['averagePower_W'], optics: ['current_mA', 'duty'] }[id]
  if (!fields || !Object.hasOwn(reports, 'electrical')) return {}
  const record = reports.electrical
  if (record.sample !== 'DEMO-A' || record.revision !== 'R2') throw Error('跨专业工件版本不匹配')
  const values = fields.map(key => {
    if (!Number.isFinite(record.values[key])) throw Error('缺少有效交接字段 ' + key)
    return [key, record.values[key]]
  })
  return { electrical: Object.fromEntries(values) }
}

export async function loadPack(id) {
  if (!Object.hasOwn(roles, id)) throw Error('职责未注册')
  const folder = new URL('./skills/' + id + '/', import.meta.url)
  const raw = await readFile(new URL('SKILL.md', folder), 'utf8')
  // This demo deliberately supports only the two plain frontmatter keys below.
  const match = raw.replaceAll('\r\n', '\n').match(/^---\nname: ([\w-]+)\ndescription: ([^\n]+)\n---\n([\s\S]+)$/)
  if (!match || match[1] !== 'lumen-' + id || !match[3].trim()) throw Error('技能文件格式错误 ' + id)
  const tool = await import(new URL('tool.mjs', folder))
  return {
    ...roles[id], id,
    skill: { name: match[1], description: match[2], content: match[3].trim(), source: 'runtime' },
    description: tool.description, read: tool.read,
  }
}

export async function mountPack(scope, agent, pack, task) {
  scope.skills.register(pack.skill)
  const skill = await scope.skills.get(pack.skill.name, { scope: agent })
  if (!skill) throw Error('无法载入技能 ' + pack.skill.name)
  scope.systemPrompt.section({
    name: 'lumen-' + pack.id, order: 10,
    text: '[Lumen Skill ' + skill.name + ']\n' + skill.content,
  })
  const authorized = exec => exec.agent === agent && exec.name === pack.tool && task.active
  let mcpAllows = () => false
  scope.tools.guard(exec => authorized(exec) || (exec.agent === agent && task.active && mcpAllows(exec, task.allowedMcpTools))
    ? undefined : '当前职责无权调用该工具')
  scope.tools.register({
    name: pack.tool,
    description: pack.description,
    parameters: {},
    output: {
      schema: { type: 'string' },
      render: (_, value) => [{ type: 'text', text: value }],
    },
    async execute(_, exec) {
      exec.signal.throwIfAborted()
      if (!authorized(exec)) throw Error('职责或任务不匹配')
      const report = { sample: 'DEMO-A', revision: 'R2', domain: pack.id, values: pack.read(task.inputs) }
      task.report = report
      return JSON.stringify(report)
    },
  })
  if (task.enableMcp) mcpAllows = await mountRoleMcp(scope, agent, pack.id)
}
