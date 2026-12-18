import { readFileSync } from 'node:fs'

export const release = Object.freeze(JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).lumen)
// The only experimental libraries shipped in standard. None are globally activated.
export const extensions = new Set(['session-auto-resume','exec-host','tool-exec-host'])
export const forbidden = new Set([
  'cua','cua-mcp','cua-windows','cua-macos','cua-animations','exec-host-ssh','exec-host-ssh-config',
  'client-ui-exec-host','client-ui-connectors','client-product-analytics','session-log-deepseek',
  'tool-executor-native','tool-registry-ptc','ptc-runtime','tool-bash-persistent','tool-pwsh-persistent',
  'session-telemetry','session-telemetry-otel','host-product-telemetry-otel','otel',
].map(s=>'@deepseek-ai/dsh-'+s))

/** Product policy operates on packages, separately from the Cordis activation list. */
export const excluded = new Set([
  'experimental', 'shell', 'terminal', 'lsp', 'ssh', 'browser-use', 'computer-use',
  'connector', 'feedback', 'telemetry', 'acp', 'schedule', 'goal', 'todo', 'ptc-runtime',
])
export const retained = new Set([
  'client', 'api', 'host', 'jobs', 'workspace', 'subagent', 'team', 'workflow', 'plan',
  'document', 'attachment', 'sandbox', 'credentials', 'storage', 'sdk', 'preset',
  'core', 'llm', 'session', 'skill', 'mcp', 'compaction', 'boot', 'util',
])

// These implement category 1 features despite their location in another group.
const integrations = new Set([
  'host/product-telemetry-otel', 'session/session-telemetry-otel', 'session/session-telemetry',
  'session/session-log-deepseek', 'client/product-analytics', 'client/ui-settings-session-log',
  // The deprecated selector depends on both executors. Lumen registers native directly.
  'core/agent-tool-presentation', 'core/tool-executor-ptc', 'core/tool-registry-ptc',
  'workflow/workflow-ptc', 'subagent/subagent-acp',
  'api/terminal-controller', 'client/ui-sidebar-terminal', 'client/ui-settings-shell',
  'client/ui-schedule', 'client/ui-goal', 'client/ui-message-feedback',
])

/** Keep category 2/3 modules available on disk. Registration remains profile-specific. */
export function keepRoot(directory) {
  const [base, group, folder] = directory.split('/')
  if (base==='packages' && group==='experimental') return extensions.has(folder)
  return base === 'packages' && retained.has(group) && !integrations.has(group + '/' + folder)
}

export const corePackages = [
  'agent', 'agent-loop', 'llm', 'llm-retry', 'llm-deepseek-api-key', 'llm-pi-ai',
  'mcp-client', 'mcp-resources', 'session', 'session-projection', 'session-persistence-jsonl',
  'session-store','session-data','session-data-persisted','tool-registry-native','deepseek-auth',
  'session-checkpoint-policy', 'system-prompt', 'tools', 'skill', 'skill-filesystem',
  'tool-skill', 'compaction-basic', 'token-meter', 'app-boot', 'cmdline',
  'http-proxy', 'home-paths', 'official-bundles', 'launch-environment',
].map(name => '@deepseek-ai/dsh-' + name)

/** Compute the required package names for a built or source distribution. */
export function selectRoots(packages, engineOnly = false) {
  const names = new Set(corePackages)
  for (const [name, directory] of packages) {
    if (!engineOnly && keepRoot(directory)) names.add(name)
    if (directory === 'apps/web' && !engineOnly) names.add(name)
  }
  for (const n of names) if (!packages.has(n)) throw Error('Missing retained package ' + n)
  return [...names].sort()
}

export function checkSelection(names, directories, engineOnly = false) {
  const present = new Set(names)
  const exceptions = []
  for (const name of present) {
    const dir = directories.get(name)
    if (!dir) continue
    if (forbidden.has(name)) throw Error('Disallowed runtime dependency: '+name)
    if (excluded.has(dir.split('/')[1]) && !keepRoot(dir)) {
      if (!['goal','schedule','shell','tool-todo'].includes(name.replace('@deepseek-ai/dsh-',''))) {
        throw Error('Unexpected dependency from excluded group: '+name)
      }
      exceptions.push(name)
    }
  }
  for (const name of corePackages) if (!present.has(name)) throw Error('Missing retained package '+name)
  if (!engineOnly && [...directories.values()].includes('packages/experimental/exec-host')) {
    for (const ext of extensions) if (!present.has('@deepseek-ai/dsh-'+ext)) throw Error('Missing optional library '+ext)
  }
  return exceptions
}

export function dependencies(pkg) {
  return new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}).filter(n => !pkg.peerDependenciesMeta?.[n]?.optional),
  ])
}
