export const description = '读取演示工况的 LED 电流和占空比，计算周期平均输入电功率。'
export function read() {
  const voltage_V = 9, current_mA = 700, duty = 0.8
  return { voltage_V, current_mA, duty, averagePower_W: +(voltage_V * current_mA / 1000 * duty).toFixed(3),
    pending: '实际热源功率需核对光输出及损耗。' }
}
