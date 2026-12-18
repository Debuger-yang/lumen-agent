// Preload only in smoke-test child processes. All provider traffic is synthetic.
const {registerHooks} = require('node:module')
const {fileURLToPath} = require('node:url')
const {resolve,sep} = require('node:path')
const {writeFileSync} = require('node:fs')
const allowed = [process.env.DSH_HOME,process.env.TEST_CLI].map(p=>resolve(p).toLowerCase()+sep)
const loaded = new Set()
registerHooks({
  load(url, context, next) {
    if (url.startsWith('file:')) {
      const file = fileURLToPath(url).toLowerCase()
      if (!allowed.some(prefix=>file.startsWith(prefix))) throw Error('External module: '+file)
      const pkg = file.match(/[\\/]@deepseek-ai[\\/](dsh-[^\\/]+)[\\/]/)?.[1]
      if (pkg) loaded.add(pkg)
    }
    return next(url,context)
  },
})
const requests=[]
const toolResults=[]
process.on('exit',()=>writeFileSync(process.env.TEST_REPORT,JSON.stringify({loaded:[...loaded],requests,toolResults})))

globalThis.fetch = async (input, options) => {
  const req = new Request(input,options)
  const url = new URL(req.url)
  if (url.origin!=='http://127.0.0.1:18737') throw Error('Unexpected endpoint '+url.origin)
  const body=await req.json()
  const model=body.model
  requests.push({model,path:url.pathname,tools:body.tools?.map(t=>t.name??t.function?.name)})
  let stream
  if (url.pathname === '/v1/messages') {
    if (requests.length === 1) {
      return new Response(JSON.stringify({error:{type:'server_error',message:'synthetic outage'}}),
        {status:503,headers:{'Content-Type':'application/json'}})
    }
    const events=[
      {type:'message_start',message:{id:'m1',role:'assistant',type:'message',model,content:[],usage:{input_tokens:7,output_tokens:0}}},
      {type:'content_block_start',index:0,content_block:{type:'text',text:''}},
      {type:'content_block_delta',index:0,delta:{type:'text_delta',text:'fixture-messages-ok'}},
      {type:'content_block_stop',index:0},
      {type:'message_delta',delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:4}},
      {type:'message_stop'},
    ]
    stream=events.map(e=>'event: '+e.type+'\ndata: '+JSON.stringify(e)+'\n\n').join('')
  } else if (url.pathname === '/v1/chat/completions') {
    // Force a real Agent Loop round trip through the OpenAI-compatible adapter.
    const mcp=!!process.env.TEST_MCP
    const calls=mcp ? [
      ['call_discover','mcp__optics_lab__load_tools',{tools:['read_measurement']}],
      ['call_measure','mcp__optics_lab__read_measurement',{}],
    ] : [['call_optics','sample_photometry',{}]]
    const call=calls[requests.length-1]
    if (requests.length>1) {
      const result=body.messages.findLast(m=>m.role==='tool')
      if (result) toolResults.push({id:result.tool_call_id, content:result.content})
    }
    const chunks=call ? [
      {delta:{role:'assistant',content:null,tool_calls:[{index:0,id:call[0],type:'function',
        function:{name:call[1],arguments:'{'}}]},finish_reason:null},
      {delta:{tool_calls:[{index:0,function:{arguments:JSON.stringify(call[2]).slice(1)}}]},finish_reason:null},
      {delta:{},finish_reason:'tool_calls'},
    ] : [
      {delta:{role:'assistant',content:'fixture-completions-ok'},finish_reason:null},
      {delta:{},finish_reason:'stop'},
    ]
    stream=chunks.map(c=>'data: '+JSON.stringify({id:'cmpl-1',created:1,object:'chat.completion.chunk',model,choices:[{index:0,...c}]})+'\n\n').join('')+'data: [DONE]\n\n'
  } else throw Error('Unexpected path '+url.pathname)
  return new Response(stream,{status:200,headers:{'Content-Type':'text/event-stream'}})
}
