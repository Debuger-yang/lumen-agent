import test from 'node:test'
import assert from 'node:assert/strict'
import { createRouter, roles, route } from '../home/profiles/lumen/router.mjs'
import { handoff, loadPack, mountPack } from '../home/profiles/lumen/capabilities.mjs'

const cases = [
  ['比较两版 IES 文件', 'auto', ['optics']],
  ['PCB 驱动电流', 'auto', ['electrical']],
  ['评估支架的模态', 'auto', ['cae']],
  ['检查 CATIA 中的装配间隙', 'auto', ['mechanical']],
  ['电流提高后，复核温升和配光', 'multi', ['electrical','cae','optics']],
  ['温升、供电电流、间隙、配光', 'multi', ['electrical','cae','mechanical','optics']],
  ['/结构 根据配光结果检查基准', 'manual', ['mechanical']],
  ['/cae 参考装配公差', 'manual', ['cae']],
  ['继续看上一版', 'followup', ['electrical'], ['electrical']],
  ['继续看上一版', 'clarify', [], ['optics','cae']],
  ['继续查模态', 'auto', ['cae'], ['electrical']],
  ['帮我分析一下仿真', 'clarify', []],
  ['不要做温升，分析电流', 'clarify', []],
  ['/光学 删除文件', 'blocked', []],
  ['/未知 评估间隙', 'clarify', []],
]
for (const [text, mode, ids, previous] of cases) {
  test(text + ' → ' + mode, () => {
    const plan = route(text, previous)
    assert.equal(plan.mode, mode)
    assert.deepEqual(plan.ids, ids)
  })
}

test('锁定只影响本对话。切换时不调用工具，单次指定不改锁定，复位恢复自动分配', () => {
  const a = createRouter(), b = createRouter()
  assert.deepEqual(a('切换到结构工程师').ids, [])
  assert.deepEqual(a('参考配光').ids, ['mechanical'])
  assert.deepEqual(b('参考配光').ids, ['optics'])
  assert.deepEqual(a('/电气 看驱动').ids, ['electrical'])
  assert.deepEqual(a('继续复查').ids, ['mechanical'])
  assert.deepEqual(a('/光学').ids, [])
  assert.deepEqual(a('复查基准').ids, ['optics'])
  assert.deepEqual(a('/auto').ids, [])
  assert.deepEqual(a('检查电流和照度').ids, ['electrical','optics'])
})
test('只给本轮指定角色注册技能、提示词和只读工具，拒绝跨会话及过期调用', async () => {
  for (const id of Object.keys(roles)) {
    const agent = {}, task = { active: true, inputs: {} }
    let skill, tool, guard, section
    const scope = {
      tools: { register(t) { tool = t }, guard(g) { guard = g } },
      skills: { register(s) { skill = s }, get: async () => skill },
      systemPrompt: { section(s) { section = s } },
    }
    await mountPack(scope, agent, await loadPack(id), task)
    assert.equal(skill.name, 'lumen-' + id)
    assert.ok(section.text.includes(skill.content))
    assert.equal(tool.name, roles[id].tool)
    const exec = { agent, name: tool.name, signal: new AbortController().signal }
    assert.equal(guard(exec), undefined)
    assert.ok(guard({ ...exec, name:'delete' }))
    assert.ok(guard({ ...exec, agent:{} }))
    await assert.rejects(tool.execute({}, { ...exec, agent:{} }))
    await assert.rejects(tool.execute({}, { ...exec, signal: AbortSignal.abort() }))
    assert.equal(JSON.parse(await tool.execute({}, exec)).domain, id)
    task.active = false
    assert.ok(guard(exec))
    await assert.rejects(tool.execute({}, exec))
  }
})
test('无法通过角色名称加载任意文件', async () => {
  await assert.rejects(loadPack('../app'))
  await assert.rejects(loadPack('__proto__'))
})
test('跨专业只传所需字段，阻止不同版本和无效数据', async () => {
  const electrical = await loadPack('electrical')
  const report = {sample:'DEMO-A', revision:'R2', values: electrical.read()}
  const results = {electrical: report}
  const inputs = handoff('cae', results)
  assert.deepEqual(inputs, {electrical: {averagePower_W:5.04}})
  assert.equal((await loadPack('cae')).read(inputs).heatLoad_W, null)
  assert.deepEqual(handoff('optics', results), {electrical:{current_mA:700, duty:0.8}})
  assert.deepEqual(handoff('mechanical', results), {})
  report.revision = 'R3'
  assert.throws(() => handoff('cae', results))
  report.revision = 'R2'
  report.values.averagePower_W = NaN
  assert.throws(() => handoff('cae', results))
})
