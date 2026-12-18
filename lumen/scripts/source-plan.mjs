/** Audit the corresponding checkout separately from the installed binary version. */
import { readFileSync, globSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { selectRoots, checkSelection, dependencies, release } from './policy.mjs'

const checkout = resolve(process.argv[2] || fileURLToPath(new URL('../../', import.meta.url)))
const read = file => JSON.parse(readFileSync(resolve(checkout,file),'utf8'))
const packages = new Map()
const dirs = new Map()
for (const file of globSync(['packages/*/*/package.json','apps/web/package.json'],{cwd:checkout})) {
  const pkg = read(file)
  packages.set(pkg.name,pkg)
  dirs.set(pkg.name,dirname(file).replaceAll('\\','/'))
}
const entry = selectRoots(dirs)
const paths = new Map()
const queue = entry.map(name=>[name])
for (const chain of queue) {
  const name=chain.at(-1)
  if (paths.has(name)) continue
  paths.set(name,chain)
  for (const dep of dependencies(packages.get(name))) {
    if (packages.has(dep)) queue.push([...chain,dep])
    else if (dep.startsWith('@deepseek-ai/dsh-')) throw Error('Unresolved DSH package '+dep)
  }
}
const contracts = checkSelection(paths.keys(),dirs)
const report = {
  sourceVersion:read('apps/cli/package.json').version,
  targetVersion:release.dsh,
  scope:'Production dependencies and required peers under packages/ plus apps/web. CLI is a separate trimmed carrier.',
  roots:entry,
  retained:[...paths.keys()].sort(),
  excluded:[...packages.keys()].filter(name=>!paths.has(name)).sort(),
  contracts:contracts.map(n=>paths.get(n)),
}
if (report.contracts.some(path=>path.length===1)) throw Error('Excluded feature declared as a product root')
if (process.argv[3]) writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify({version:report.sourceVersion,target:release.dsh,packages:packages.size,retained:paths.size,
  excluded:report.excluded.length,contracts:report.contracts}))
