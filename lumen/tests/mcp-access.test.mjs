import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readMcpServers, checkDiscovery, allowsMcpCall } from '../home/profiles/lumen/mcp-access.mjs'

const server = { serverName: 'photometry', command: process.execPath, args: [], tools: ['read_measurement'] }
async function config(t, value) {
  const folder = await mkdtemp(join(tmpdir(), 'lmc-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const path = join(folder, 'roles.json')
  await writeFile(path, JSON.stringify(value))
  return path
}

test('MCP 配置只提供指定职责的本地服务器', async t => {
  const file = await config(t, { optics: [server] })
  assert.deepEqual(await readMcpServers('electrical', file), [])
  assert.deepEqual(await readMcpServers('optics', file), [server])
  await assert.rejects(readMcpServers('optics', 'relative.json'), /绝对路径/)
  const duplicate = await config(t, { optics: [server], cae: [server] })
  await assert.rejects(readMcpServers('optics', duplicate), /独立名称/)
  const invalid = await config(t, { optics: [{ ...server, tools: ['load_tools'] }] })
  await assert.rejects(readMcpServers('optics', invalid), /白名单/)
})

test('MCP 发现目录必须完整且与授权集完全相同', () => {
  const result = { ok: true, closeConfirmed: true, truncated: false, toolNames: server.tools }
  checkDiscovery(server, result)
  for (const different of [
    { toolNames: ['forbidden_tool'] }, { toolNames: [...server.tools, 'forbidden_tool'] },
    { toolNames: [] }, { truncated: true }, { closeConfirmed: false }, { ok: false },
  ]) assert.throws(() => checkDiscovery(server, { ...result, ...different }), /拒绝接入/)
})

test('MCP 同时校验官方实例的工具身份、加载参数与执行名称', () => {
  const own = {}
  const client = { active: true, allowed: new Set(server.tools), prefix: 'mcp__photometry__',
    status: { registers: definition => definition === own } }
  const check = (name, tools, definition = own) => allowsMcpCall([client], {
    name: client.prefix + name, definition, arguments: { tools },
  })
  assert.equal(check('load_tools', ['read_measurement']), true)
  assert.equal(check('load_tools', ['forbidden_tool']), false)
  assert.equal(check('load_tools', ['read_measurement', 'forbidden_tool']), false)
  assert.equal(check('load_tools', []), false)
  assert.equal(check('read_measurement', undefined), true)
  assert.equal(check('forbidden_tool', undefined), false)
  assert.equal(check('read_measurement', undefined, {}), false)
  const taskCall = { name: client.prefix + 'read_measurement', definition: own }
  assert.equal(allowsMcpCall([client], taskCall, [taskCall.name]), true)
  assert.equal(allowsMcpCall([client], taskCall, []), false)
  assert.equal(allowsMcpCall([client], { name: client.prefix + 'load_tools', definition: own,
    arguments: { tools: ['read_measurement'] } }, []), false)
  client.active = false
  assert.equal(check('read_measurement', undefined), false)
})
