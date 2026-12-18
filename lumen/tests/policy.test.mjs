import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keepRoot, excluded, retained, dependencies, selectRoots, corePackages } from '../scripts/policy.mjs'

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
test('两个原生注册版本都保留统一 LLM 和 MCP 入口', () => {
  for (const native of ['tool-registry-native','tool-executor-native']) {
    const packages = new Map(corePackages.map(name=>[name,'packages/llm/test']))
    packages.set('@deepseek-ai/dsh-'+native,'packages/core/'+native)
    const roots=selectRoots(packages)
    for (const key of [native,'llm','llm-pi-ai','llm-deepseek-api-key','mcp-client']) {
      assert(roots.includes('@deepseek-ai/dsh-'+key))
    }
    packages.delete('@deepseek-ai/dsh-llm')
    assert.throws(()=>selectRoots(packages),/Missing retained/)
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
  assert.deepEqual(ids,['llm','llm-retry','session','session-projection','sessions','session-checkpoint-policy',
    'token-meter','compaction','system-prompt','skills','tools','native','agent','agent-loop','lumen'])
  assert.doesNotMatch(patch,/dsh-(shell|terminal|tool-bash|tool-pwsh|tool-todo|telemetry|llm-deepseek|llm-pi-ai|ptc-runtime)/)
})
