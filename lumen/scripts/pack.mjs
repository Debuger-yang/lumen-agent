/** Offline packager for an installed npm layout. Never mutates the input installation. */
import { existsSync, readFileSync, writeFileSync, mkdirSync, cpSync, realpathSync, readdirSync,
  lstatSync } from 'node:fs'
import { dirname, join, relative, resolve, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { selectRoots, excluded, dependencies } from './policy.mjs'

const { values } = parseArgs({options: {
  from: {type:'string'}, out: {type:'string'}, engine: {type:'boolean'}, plan: {type:'boolean'},
}})
const project = fileURLToPath(new URL('../', import.meta.url))
const input = realpathSync(values.from ?? join(dirname(process.execPath), 'node_modules/@deepseek-ai/dsh'))
const out = resolve(values.out ?? join(project, 'runtime'))
const json = file => JSON.parse(readFileSync(file,'utf8'))
const manifest = dir => json(join(dir,'package.json'))
const cli = manifest(input)
if (cli.name !== '@deepseek-ai/dsh' || cli.version !== '0.2.2-rc.5') {
  throw Error('This runtime recipe targets npm @deepseek-ai/dsh@0.2.2-rc.5. Check --from and native tool API.')
}
const at = join(input, 'node_modules/@deepseek-ai')
const packages = new Map()
for (const dir of readdirSync(at).filter(n => n.startsWith('dsh-'))) {
  const meta = manifest(join(at, dir))
  if (meta.name !== '@deepseek-ai/'+dir || meta.version !== cli.version) throw Error('Mixed DSH installation ' + dir)
  packages.set(meta.name, meta.repository?.directory ?? '')
}
const roots = new Set(selectRoots(packages, values.engine))
for (const name of Object.keys(cli.dependencies).filter(n => !n.startsWith('@deepseek-ai/dsh-'))) {
  roots.add(name)
}
for (const name of ['@deepseek-ai/dsh-atomic-write','@deepseek-ai/cordis-plugin-group']) roots.add(name)
const inside = (base, path) => {
  const rel = relative(base, path)
  return rel !== '..' && !rel.startsWith('..'+sep) && !isAbsolute(rel)
}
if (inside(input,out) || inside(out,input)) throw Error('Output must be separate from DSH')
const included = new Map()
const missing = new Set()
const direct = {}
const queue = [...roots].map(name => ({name, parent:input, chain:[], optional:false}))
// Preserve nested versions and aliases in their original relative npm locations.
for (const {name, parent, chain, optional} of queue) {
  if (!/^(@[-\w.]+\/)?[-\w.]+$/.test(name) || name === '..' || name === '.') throw Error('Bad dependency name')
  let dir
  for (let p=parent; inside(input,p); p=dirname(p)) {
    const candidate = join(p,'node_modules',name)
    if (existsSync(join(candidate,'package.json'))) {
      dir = candidate
      break
    }
    if (p === input) break
  }
  if (!dir) {
    if (optional) continue
    missing.add(name+' from '+(chain.at(-1) ?? 'CLI'))
    continue
  }
  if (realpathSync(dir) !== dir) throw Error('Expected self-contained npm installation at ' + dir)
  const meta = manifest(dir)
  if (!chain.length) direct[name] = meta.version
  if (included.has(dir)) continue
  const path = [...chain,name]
  included.set(dir, {name, version:meta.version, path})
  const required = dependencies(meta)
  const optionalNames = new Set([...Object.keys(meta.optionalDependencies ?? {}),
    ...Object.keys(meta.peerDependenciesMeta ?? {}).filter(k => meta.peerDependenciesMeta[k]?.optional)])
  for (const dep of new Set([...required,...optionalNames])) {
    queue.push({name:dep,parent:dir,chain:path,optional:optionalNames.has(dep) && !required.has(dep)})
  }
}
if (missing.size) throw Error('Incomplete npm layout: '+[...missing].join(', '))
const paths = [...included.values()].filter(({name})=>packages.has(name))
const retained = new Set(paths.map(p=>p.name))
const peers = paths.filter(p=>excluded.has(packages.get(p.name).split('/')[1]))
for (const p of peers) if (roots.has(p.name)) throw Error('Excluded feature selected: '+p.name)
const report = {
  version:cli.version, platform:process.platform, arch:process.arch,
  edition:values.engine?'engine':'standard',
  installedDSH:packages.size, retainedDSH:retained.size, totalDependencies:included.size,
  retained:[...retained].sort(),
  excluded:[...packages.keys()].filter(n=>!retained.has(n)).sort(),
  retainedForDependencies:peers.map(p=>p.path),
}
console.log(JSON.stringify({edition:report.edition, all:report.installedDSH, dsh:report.retainedDSH,
  packages:report.totalDependencies, indirect:report.retainedForDependencies}))
if (!values.plan) {
  if (existsSync(out)) throw Error('Output already exists, choose a new --out directory: '+out)
  mkdirSync(out,{recursive:true})
  // Ship licensed npm package files, omit development sources/maps only from DSH packages.
  function copyPackage(dir,target,dsh) {
    cpSync(dir,target,{recursive:true,filter:file=>{
      const rel = relative(dir,file)
      if (rel.split(sep)[0]==='node_modules') return false
      if (lstatSync(file).isSymbolicLink()) throw Error('Symlink outside the package graph: '+file)
      if (dsh && (/^(src|docs)(\/|\\)/.test(rel) || /\.(js\.map|d\.ts|d\.ts\.map)$/.test(rel))) return false
      return true
    }})
  }
  const target=join(out,'cli')
  copyPackage(input,target,true)
  const {devDependencies, scripts, ...meta} = cli
  writeFileSync(join(target,'package.json'), JSON.stringify({...meta,private:true,dependencies:direct},null,2)+'\n')
  for (const [dir,pkg] of included) {
    copyPackage(dir,join(target,relative(input,dir)),packages.has(pkg.name))
  }
  writeFileSync(join(out,'inventory.json'),JSON.stringify(report,null,2)+'\n')
  console.log('Packaged Lumen DSH in '+out)
}
