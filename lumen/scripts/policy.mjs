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
  // The deprecated selector depends on both executors. Lumen registers native directly.
  'core/agent-tool-presentation', 'core/tool-executor-ptc', 'core/tool-registry-ptc',
  'workflow/workflow-ptc', 'subagent/subagent-acp',
  'api/terminal-controller', 'client/ui-sidebar-terminal', 'client/ui-settings-shell',
  'client/ui-schedule', 'client/ui-goal', 'client/ui-message-feedback',
])

/** Keep category 2/3 modules available on disk. Registration remains profile-specific. */
export function keepRoot(directory) {
  const [base, group, folder] = directory.split('/')
  return base === 'packages' && retained.has(group) && !integrations.has(group + '/' + folder)
}

export const corePackages = [
  'agent', 'agent-loop', 'llm', 'llm-retry', 'llm-deepseek-api-key', 'llm-pi-ai',
  'mcp-client', 'mcp-resources', 'session', 'session-projection', 'session-persistence-jsonl',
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
  for (const k of ['@deepseek-ai/dsh-tool-registry-native', '@deepseek-ai/dsh-tool-executor-native',
    '@deepseek-ai/dsh-deepseek-auth']) {
    if (packages.has(k)) names.add(k)
  }
  if (![...names].some(n => /tool-(registry|executor)-native$/.test(n))) {
    throw Error('No DSH native tool provider in source')
  }
  for (const n of names) if (!packages.has(n)) throw Error('Missing retained package ' + n)
  return [...names].sort()
}

export function dependencies(pkg) {
  return new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}).filter(n => !pkg.peerDependenciesMeta?.[n]?.optional),
  ])
}
