import test from 'node:test'
import assert from 'node:assert/strict'
import { parseResume, checkHistory } from '../home/profiles/lumen/session.mjs'
import { createRouter } from '../home/profiles/lumen/router.mjs'

test('会话 ID 不能注入路径或未注册职责，恢复后追问仅继承对应专业', () => {
  const id='lumen-optics-9bfe6ee3-e716-49be-949a-e52da9adc55a'
  const resume=parseResume(id)
  assert.equal(parseResume(undefined),null)
  for (const invalid of ['', '../'+id, id.replace('optics','admin'), 'lumen-optics-test']) {
    assert.throws(()=>parseResume(invalid),/无效/)
  }
  assert.equal(resume.sessionId,id)
  const router=createRouter(resume.role)
  assert.deepEqual(router('继续看看').ids,['optics'])
  assert.deepEqual(router('复核装配间隙').ids,['mechanical'])
})

test('跨进程恢复要求已完成的一轮和相同的模型路由', () => {
  const route={provider:'lab',model:'v1'}
  const events=[{type:'request/context',data:route},{type:'turn/end',data:{reason:{kind:'completed'}}}]
  checkHistory(events,route)
  checkHistory([...events,{type:'session/end-seed'}],route)
  assert.throws(()=>checkHistory(events,{...route,provider:'third-party'}),/原模型/)
  assert.throws(()=>checkHistory([...events,{type:'tool/call'}],route),/没有正常结束/)
  assert.throws(()=>checkHistory([{type:'turn/end',data:{reason:{kind:'aborted'}}}],route),/没有正常结束/)
})
