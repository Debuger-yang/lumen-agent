export const offlineModels = Object.freeze(['lumen-demo', 'lumen-demo-alt'])

export function readModelRoute(env = process.env) {
  if (env.LUMEN_PROVIDER === undefined && env.LUMEN_MODEL === undefined) {
    return { provider: 'offline', model: offlineModels[0] }
  }
  const provider = env.LUMEN_PROVIDER?.trim()
  const model = env.LUMEN_MODEL?.trim()
  if (!provider || !model) throw Error('请同时设置非空的 LUMEN_PROVIDER 和 LUMEN_MODEL。')
  if (provider === 'offline' && !offlineModels.includes(model)) {
    throw Error('未知离线模型 ' + model + '，可用模型为 ' + offlineModels.join('、'))
  }
  return { provider, model }
}

export function requireProvider(llm, { provider }) {
  if (!llm.listProviders().some(route => route.id === provider)) {
    throw Error('DSH 未注册模型提供方 ' + provider + '。请在当前 profile 加载对应的适配器。')
  }
}
