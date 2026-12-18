export const description = '读取演示件的单向静态尺寸链，计算最小间隙。'
export function read() {
  const slotMin_mm = 12.1, partMax_mm = 11.8
  return { slotMin_mm, partMax_mm, minGap_mm: +(slotMin_mm - partMax_mm).toFixed(3),
    pending: '热变形后的间隙需要位移场和装配基准。' }
}
