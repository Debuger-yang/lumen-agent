export const description = '检查演示热分析工况中的环境温度和热源输入是否完整。'
export function read(inputs) {
  return { ambient_C: 25, source: 'LED-A', heatLoad_W: null,
    referenceElectricalPower_W: inputs.electrical?.averagePower_W ?? null,
    pending: '热源功率和接触热阻待补，无法给出温升。' }
}
