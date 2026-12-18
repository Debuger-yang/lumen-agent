import test from 'node:test'
import assert from 'node:assert/strict'
import { offlineModels, readModelRoute, requireProvider } from '../home/profiles/lumen/model-routing.mjs'
import { roles } from '../home/profiles/lumen/router.mjs'

test('默认使用同一个离线模型，模型名称独立于工程职责', () => {
  assert.deepEqual(readModelRoute({}), { provider: 'offline', model: 'lumen-demo' })
  for (const model of offlineModels) assert.ok(!Object.hasOwn(roles, model))
})

test('可切换到第二个离线模型，也可显式选择外部适配器和模型', () => {
  assert.deepEqual(readModelRoute({ LUMEN_PROVIDER: 'offline', LUMEN_MODEL: 'lumen-demo-alt' }),
    { provider: 'offline', model: 'lumen-demo-alt' })
  assert.deepEqual(readModelRoute({ LUMEN_PROVIDER: ' lab ', LUMEN_MODEL: ' my/model:1 ' }),
    { provider: 'lab', model: 'my/model:1' })
})

test('单独覆盖、空值及未知离线模型均被拒绝', () => {
  for (const env of [
    { LUMEN_PROVIDER: 'lab' }, { LUMEN_MODEL: 'm' },
    { LUMEN_PROVIDER: '', LUMEN_MODEL: 'm' }, { LUMEN_PROVIDER: 'lab', LUMEN_MODEL: ' ' },
  ]) assert.throws(() => readModelRoute(env), /同时设置/)
  assert.throws(() => readModelRoute({ LUMEN_PROVIDER: 'offline', LUMEN_MODEL: 'optics' }), /未知离线模型/)
})

test('模型提供方必须已注册，只检查已挂载的适配器', () => {
  const llm = { listProviders: () => [{ id: 'offline' }, { id: 'fixture' }] }
  requireProvider(llm, { provider: 'fixture' })
  assert.throws(() => requireProvider(llm, { provider: 'missing' }), /未注册模型提供方 missing/)
})
