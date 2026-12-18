/** Exercise the packaged CLI, with a fresh DSH home and no global module lookup. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempDisposableSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { resolve, join, isAbsolute } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { corePackages } from './policy.mjs'

const project=fileURLToPath(new URL('../', import.meta.url))
const local=join(project,'runtime')
const shared=join(project,'runtime.local')
function defaultRuntime() {
  if (existsSync(local) || !existsSync(shared)) return local
  const path=readFileSync(shared,'utf8').trim()
  assert(isAbsolute(path),'runtime.local must contain an absolute path')
  return path
}
const runtime=resolve(process.argv[2] || process.env.LUMEN_RUNTIME || defaultRuntime())
const cli=join(runtime,'cli')
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const inventory=read(join(runtime,'inventory.json'))
for (const name of corePackages) assert(inventory.retained.includes(name),name)
if (inventory.edition==='standard') {
  for (const suffix of ['jobs-local','subagent','agent-team','workflow','plan-mode','session-query',
    'mcp-manager','credentials','sdk-protocol','api-session-controller','host-webserver','client-ui-chat']) {
    assert(inventory.retained.includes('@deepseek-ai/dsh-'+suffix),suffix)
  }
}
for (const suffix of ['experimental-inspector','tool-bash','tool-pwsh','api-terminal-controller',
  'client-ui-sidebar-terminal','tool-goal','tool-schedule','session-telemetry-otel','base','web-app','acp',
  'agent-tool-presentation','tool-executor-ptc','ptc-runtime','subagent-acp']) {
  assert(!existsSync(join(cli,'node_modules/@deepseek-ai/dsh-'+suffix)),suffix)
}
const task=['检查配光','继续对比上一版','复核电流、温升、间隙和配光','继续检查','/结构','参考配光基准','/auto','分析配光']
const adapters=join(project,'adapters')
function check(label,args,overrides={},failure=false) {
  const temp=mkdtempDisposableSync(join(project,'.lumen-test-'))
  try {
    const home=join(temp.path,'home')
    const report=join(temp.path,'trace.json')
    cpSync(join(project,'home/profiles/lumen'),join(home,'profiles/lumen'),{
      recursive:true,filter:f=>!f.endsWith('node_modules')&&!f.endsWith('.env')&&!f.endsWith('cordis.yml'),
    })
    const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>
      /^(SYSTEMROOT|COMSPEC|PATH|PATHEXT|TEMP|TMP|WINDIR|LANG)$/i.test(key)))
    const r=spawnSync(process.execPath,['--no-global-search-paths','--require',join(project,'tests/isolated.cjs'),
      join(cli,'lib/bin.js'),'--profile','lumen',...args],{
      cwd:temp.path,timeout:30000,encoding:'utf8',
      env:{...env,HOME:temp.path,USERPROFILE:temp.path,DSH_HOME:home,TEST_CLI:cli,TEST_REPORT:report,...overrides},
    })
    if (r.error) throw r.error
    const msg=r.stderr+'\n'+r.stdout
    assert.equal(r.status,failure?1:0,msg)
    assert.doesNotMatch(msg,/did not activate|External module:|Unexpected endpoint/)
    const trace=read(report)
    assert(trace.loaded.includes('dsh-llm') && trace.loaded.includes('dsh-agent-loop'))
    assert(!trace.loaded.some(name=>/^dsh-(experimental-|tool-bash|tool-pwsh|terminal|shell|otel|schedule|goal|tool-todo|ptc-runtime)/.test(name)))
    const logs=existsSync(join(home,'sessions'))?readdirSync(join(home,'sessions'),{recursive:true}).filter(n=>n.endsWith('.jsonl')):[]
    const sessions=logs.map(file=>readFileSync(join(home,'sessions',file),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s)))
    return {label,msg,trace,logs,sessions}
  } finally { temp.remove() }
}
const main=check('roles',task)
assert.equal(main.msg.match(/2 次模型响应 \/ 1 次工具结果/g)?.length,8,main.msg)
assert.equal(main.logs.length,4)
let turns=0
for (const events of main.sessions) {
  const calls=events.filter(e=>e.type==='tool/call')
  const results=events.filter(e=>e.type==='tool/result')
  const ends=events.filter(e=>e.type==='turn/end')
  assert(calls.length>0)
  assert.deepEqual(calls.map(e=>e.data.callId),results.map(e=>e.data.message.toolCallId))
  assert.equal(ends.length,calls.length)
  assert(ends.every(e=>e.data.reason.kind==='completed'))
  assert.equal(new Set(calls.map(e=>e.data.name)).size,1)
  turns+=ends.length
}
assert.equal(turns,8)
for (const name of ['dsh-session-checkpoint-policy','dsh-compaction-basic','dsh-token-meter','dsh-llm-retry','dsh-skill']) assert(main.trace.loaded.includes(name),name)
for (const marker of ['[followup]','[clarify]','[focused]','[multi]','referenceElectricalPower_W":5.04','offline/lumen-demo']) assert(main.msg.includes(marker),marker)
assert.equal(main.trace.requests.length,0)
console.log('PASS 4 roles, 8 tasks, 4 logs, isolation, checkpoints, retry and compaction plugins present')
const alt=check('alias',[task[2]],{LUMEN_PROVIDER:'offline',LUMEN_MODEL:'lumen-demo-alt'})
assert.match(alt.msg,/offline\/lumen-demo-alt/)
assert.equal(alt.logs.length,4)
const missing=check('unknown',['分析配光'],{LUMEN_PROVIDER:'no-such-provider',LUMEN_MODEL:'missing'},true)
assert.match(missing.msg,/未注册模型提供方/)
assert.equal(missing.logs.length,0)
console.log('PASS alternate model and unknown provider rejection')

for (const [adapter,provider,model,api,path] of [
  ['deepseek','deepseek-official','deepseek-v4-pro','messages','/v1/messages'],
  ['compatible','lumen-compatible','qa-model','completions','/v1/chat/completions'],
]) {
  const base='http://127.0.0.1:18737/v1'
  const result=check(adapter,['--patch',join(adapters,adapter+'.patch.yml'),'分析配光'],{
    LUMEN_PROVIDER:provider,LUMEN_MODEL:model,DEEPSEEK_BASE_URL:base,LUMEN_BASE_URL:base,
    LUMEN_API_KEY:'test-only-synthetic',DEEPSEEK_API_KEY:'test-only-synthetic',
  })
  assert(result.msg.includes('fixture-'+api+'-ok'),result.msg)
  const count=2
  assert.deepEqual(result.trace.requests,Array(count).fill({model,path,tools:['sample_photometry']}))
  assert.equal(result.logs.length,1)
  if (adapter==='compatible') {
    assert.equal(result.trace.toolResults.length,1)
    const [tool]=result.trace.toolResults
    assert.equal(tool.id,'call_optics')
    const payload=JSON.parse(tool.content)
    assert.equal(payload.domain,'optics')
    assert.equal(payload.values.change_cd,60)
    assert.match(result.msg,/2 次模型响应 \/ 1 次工具结果/)
  }
  console.log('PASS real adapter with synthetic SSE:',provider,model,count,'requests')
}

// Loading a package's host entry checks resolution without mounting its services.
let imported = 0
for (const name of inventory.retained) {
  const dir=join(cli,'node_modules',name)
  const meta=read(join(dir,'package.json'))
  assert.equal(meta.name,name)
  if (name==='@deepseek-ai/dsh-web-frontend') {
    assert(existsSync(join(dir,'dist/index.html')))
    continue
  }
  assert(meta.main, name)
  await import(pathToFileURL(join(dir,meta.main)))
  imported++
}
console.log('PASS host entry imports:',imported)
