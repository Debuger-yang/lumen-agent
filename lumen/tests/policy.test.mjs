import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keepRoot, excluded, retained, dependencies, selectRoots, corePackages, checkSelection, extensions } from '../scripts/policy.mjs'

test('第一类目录不作为产品入口，第二、三类保留', () => {
  assert.equal(excluded.size,15)
  for (const group of excluded) assert(!keepRoot('packages/'+group+'/feature'))
  for (const group of retained) assert(keepRoot('packages/'+group+'/feature'))
  for (const dir of ['api/terminal-controller','client/ui-sidebar-terminal','workflow/workflow-ptc',
    'host/product-telemetry-otel','core/tool-executor-ptc','core/tool-registry-ptc',
    'core/agent-tool-presentation','subagent/subagent-acp']) {
    assert(!keepRoot('packages/'+dir))
  }
})
test('新版核心依赖缺失时拒绝构建，旧原生执行器不能替代注册表', () => {
  const packages = new Map(corePackages.map(name=>[name,'packages/llm/test']))
  for (const key of ['session-store','session-data','session-data-persisted','tool-registry-native',
    'llm','llm-pi-ai','llm-deepseek-api-key','mcp-client','deepseek-auth']) {
    const partial=new Map(packages)
    partial.set('@deepseek-ai/dsh-tool-executor-native','packages/core/tool-executor-native')
    partial.delete('@deepseek-ai/dsh-'+key)
    assert.throws(()=>selectRoots(partial),/Missing retained/)
  }
})
test('实验组件只允许三个指定入口，拒绝间接引入 CUA、SSH 和遥测', () => {
  for (const ext of extensions) assert(keepRoot('packages/experimental/'+ext))
  for (const [name,dir] of [['exec-host-ssh','experimental/exec-host-ssh'],['cua','computer-use/cua'],
    ['client-product-analytics','client/product-analytics'],['session-log-deepseek','session/session-log-deepseek']]) {
    assert(!keepRoot('packages/'+dir))
    const id='@deepseek-ai/dsh-'+name
    assert.throws(()=>checkSelection([id],new Map([[id,'packages/'+dir]])),/Disallowed/)
  }
})
test('明确必需的 peer 包保留，可选项和开发依赖不进入必需集合', () => {
  const deps=dependencies({dependencies:{one:'1'},peerDependencies:{two:'2',extra:'3'},
    peerDependenciesMeta:{extra:{optional:true}},devDependencies:{fixture:'1'}})
  assert.deepEqual([...deps],['one','two'])
})
test('常用插件仍生效，默认配置没有通用命令、PTC、联网模型和遥测', () => {
  const patch=readFileSync(new URL('../home/profiles/lumen/cordis.patch.yml',import.meta.url),'utf8')
  const ids=[...patch.matchAll(/^    - id: (\S+)$/gm)].map(m=>m[1])
  assert.deepEqual(ids,['llm','llm-retry','session-store','session-projection','sessions','session-data-persisted','session-checkpoint-policy',
    'token-meter','compaction','system-prompt','skills','tools','native','agent','agent-loop','lumen'])
  assert.doesNotMatch(patch,/dsh-(shell|terminal|tool-bash|tool-pwsh|tool-todo|telemetry|llm-deepseek|llm-pi-ai|ptc-runtime)/)
  assert.doesNotMatch(patch,/agents:|dsh-(cua|mcp-client|session-auto-resume|tool-exec-host|session-log-deepseek)/)
})
