import { randomUUID } from 'node:crypto'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import { roles } from './router.mjs'
import { offlineModels } from './model-routing.mjs'

// Exactly two requests per demo task. Fail if another role's capability leaks.
export class OfflineModel extends LlmAdapter {
  async listModels(provider) {
    return offlineModels.map(id => ({ provider, id, name: id }))
  }

  async *stream(request) {
    request.signal?.throwIfAborted()
    if (!offlineModels.includes(request.model)) throw Error('未知离线模型 ' + request.model)
    const toolNames = request.tools?.map(t => t.name) ?? []
    const id = Object.keys(roles).find(key => roles[key].tool === toolNames[0])
    const role = roles[id]
    const prompt = request.messages.filter(m => m.role === 'system')
      .flatMap(m => m.content.map(b => b.text)).join('\n')
    const skills = [...prompt.matchAll(/\[Lumen Skill (lumen-[\w-]+)\]/g)].map(m => m[1])
    if (!role || toolNames.length !== 1 || toolNames[0] !== role.tool ||
        skills.length !== 1 || skills[0] !== 'lumen-' + id) {
      throw Error('职责隔离检查未通过 ' + JSON.stringify({id, toolNames, skills}))
    }
    const last = request.messages.at(-1)
    if (last.role !== 'tool') {
      console.log('  ' + role.label + '  ' + skills[0] + ' → ' + toolNames[0])
      const call = { id: randomUUID(), name: role.tool }
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, ...call, argumentsDelta: '{}' }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', ...call, arguments: '{}' } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }
    if (last.isError) throw Error('工具执行失败 ' + JSON.stringify(last.content))
    const text = last.content[0].text
    if (JSON.parse(text).domain !== id) throw Error('结果与角色不一致')
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
