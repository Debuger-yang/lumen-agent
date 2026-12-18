import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { roles } from './router.mjs'

const localName = /^[a-zA-Z0-9_-]+$/
const fields = new Set(['serverName', 'command', 'args', 'cwd', 'tools'])

// Configuration is owned by the launcher. Model input and tool results never select a process.
export async function readMcpServers(role, configPath = process.env.LUMEN_MCP_CONFIG) {
  if (configPath === undefined) return []
  if (!isAbsolute(configPath)) throw Error('LUMEN_MCP_CONFIG 必须为本地配置文件的绝对路径')
  const config = JSON.parse((await readFile(configPath, 'utf8')).replace(/^\uFEFF/, ''))
  if (!config || Array.isArray(config) || typeof config !== 'object') throw Error('无效的 MCP 职责配置')
  const names = new Set()
  for (const [id, servers] of Object.entries(config)) {
    if (!Object.hasOwn(roles, id) || !Array.isArray(servers)) throw Error('无效的 MCP 职责 ' + id)
    for (const server of servers) {
      if (!server || typeof server !== 'object' || Object.keys(server).some(k => !fields.has(k))) {
        throw Error('无效的 MCP 服务器配置')
      }
      const { serverName, command, args = [], cwd, tools } = server
      if (typeof serverName !== 'string' || !localName.test(serverName) || serverName.length > 32 ||
          names.has(serverName)) throw Error('MCP serverName 必须有效且每个职责使用独立名称')
      names.add(serverName)
      if (typeof command !== 'string' || !isAbsolute(command) ||
          (cwd !== undefined && (typeof cwd !== 'string' || !isAbsolute(cwd))) ||
          !Array.isArray(args) || args.some(arg => typeof arg !== 'string')) throw Error('无效的本地 MCP 启动参数')
      if (!Array.isArray(tools) || tools.length === 0 || new Set(tools).size !== tools.length ||
          tools.some(t => typeof t !== 'string' || !localName.test(t) || t === 'load_tools' ||
            ('mcp__' + serverName + '__' + t).length > 64)) throw Error('无效的 MCP 工具白名单')
    }
  }
  return Object.hasOwn(config, role) ? config[role] : []
}

export function checkDiscovery(server, discovery) {
  if (!discovery.ok || !discovery.closeConfirmed || discovery.cleanupError || discovery.truncated ||
      discovery.toolNames.length !== server.tools.length ||
      !server.tools.every(name => discovery.toolNames.includes(name))) {
    throw Error('MCP 职责专用服务器 ' + server.serverName + ' 的发现结果与配置不符，已拒绝接入')
  }
}

export function allowsMcpCall(clients, exec, taskTools) {
  if (!exec.definition) return false
  return clients.some(client => {
    const { status, prefix, allowed } = client
    if (!client.active || !status.registers(exec.definition) || !exec.name.startsWith(prefix)) return false
    const raw = exec.name.slice(prefix.length)
    const admitted = name => allowed.has(name) &&
      (taskTools === undefined || (Array.isArray(taskTools) && taskTools.includes(prefix + name)))
    if (raw !== 'load_tools') return admitted(raw)
    const requested = exec.arguments?.tools
    return Array.isArray(requested) && requested.length > 0 && requested.every(admitted)
  })
}

export async function mountRoleMcp(scope, agent, role) {
  const servers = await readMcpServers(role)
  if (!servers.length) return () => false
  const { McpClientHost } = await import('@deepseek-ai/dsh-mcp-client')
  const host = new McpClientHost(scope.isolate('mcpClientHost'))
  const clients = []
  for (const server of servers) {
    const { tools, ...transport } = server
    const config = host.validate({
      ...transport, transport: 'stdio', toolLoading: 'on-demand', startupTimeoutMs: 10000,
      failOnStartupError: true, reconnect: { enabled: false },
    }, ['lumen', role, server.serverName])
    checkDiscovery(server, await host.probe(config, { maxToolNames: tools.length }))
    const instance = host.mount(config)
    const status = await instance.ready
    const prefix = 'mcp__' + server.serverName + '__'
    const live = status.current()
    if (live.state !== 'connected' || live.toolCount !== tools.length) {
      await instance.dispose()
      throw Error('MCP 实际连接与已批准的工具目录不符：' + server.serverName)
    }
    const client = { status, prefix, allowed: new Set(tools), active: true }
    clients.push(client)
    // This integration admits fixed catalogs. A changed list or disconnection revokes the instance.
    const stop = status.onChange(() => {
      if (!client.active) return
      client.active = false
      return instance.dispose()
    })
    scope.effect(() => stop, 'lumen.mcp.catalog')
    // Present only configured raw names, including if a server changes between probe and mount.
    scope.systemPrompt.section({
      name: 'mcp:' + server.serverName + ':tools', order: scope.systemPrompt.getSectionOrder('MCP_SERVERS'),
      interpolate: false, text: () => client.active
        ? '使用 ' + prefix + 'load_tools 可按需加载本专业工具：' + tools.join('、') : '',
    })
  }
  return (exec, taskTools) => exec.agent === agent && allowsMcpCall(clients, exec, taskTools)
}
