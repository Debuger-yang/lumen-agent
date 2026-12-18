export const description = '比较演示工况中同一瞄准坐标下两个版本的测点光强。'
export function read(inputs) {
  const original_cd = 1240, revised_cd = 1300
  return { point: 'H0 V0', original_cd, revised_cd, change_cd: revised_cd - original_cd,
    driverCurrent_mA: inputs.electrical?.current_mA ?? null,
    pending: '没有光通量曲线，无法推断电流调整后的新配光。' }
}
