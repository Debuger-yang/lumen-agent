// Local stdio fixture. The --extra variant tests rejection before mounting.
const { createInterface } = require('node:readline')
const names = ['read_measurement']
if (process.argv.includes('--extra')) names.push('forbidden_tool')

createInterface({ input: process.stdin }).on('line', line => {
  const request = JSON.parse(line)
  if (request.id === undefined) return
  let result, error
  switch (request.method) {
    case 'initialize':
      result = {
        protocolVersion: request.params.protocolVersion, capabilities: { tools: {} },
        serverInfo: { name: 'lumen-local-fixture', version: '1' },
      }
      break
    case 'tools/list':
      result = { tools: names.map(name => ({
        name, description: 'Local fixture', inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      })) }
      break
    case 'tools/call':
      if (request.params.name === 'read_measurement') {
        result = { content: [{ type: 'text', text: 'fixture measurement: 42 cd' }] }
      } else {
        error = { code: -32602, message: 'Unknown fixture tool' }
      }
      break
    case 'ping':
      result = {}
      break
    default:
      error = { code: -32601, message: 'Method not found' }
  }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, ...(error ? { error } : { result }) }) + '\n')
})
