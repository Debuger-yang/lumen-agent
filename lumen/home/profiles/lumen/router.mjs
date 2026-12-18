// Only trusted user requests reach this function. A role selects capabilities,
// never a file path or a tool name supplied by an LLM.
export const roles = Object.freeze({
  electrical: { label: '电子电气', tool: 'sample_led_power',
    match: /电子电气|电气|电路|驱动电流|电流|电压|电功率|功耗|占空比|原理图|恒流|电源|驱动板|驱动器|线束|(?:\d+\.?\d*)\s*mA\b|\b(?:pwm|pcb|bom|spice)\b/i },
  cae: { label: 'CAE', tool: 'sample_thermal_case',
    match: /cae|热仿真|热分析|热源|温升|温度场|热变形|散热|模态|应力|振动|仿真网格|有限元|流体|流场|结构仿真|结构分析|热载荷|ansys|abaqus|cfd/i },
  mechanical: { label: '机械结构', tool: 'sample_clearance',
    match: /机械|结构(?!仿真|分析|应力|模态|振动)|装配|干涉|公差|尺寸链|间隙|安装点|安装孔|卡扣|壁厚|零件图|定位基准|catia|catpart/i },
  optics: { label: '光学', tool: 'sample_photometry',
    match: /光学|光度|配光|光强|光通量|照度|光型|光形|暗区|眩光|截止线|截止明暗线|光线追迹|近光|远光|光轴|透镜|lucidshape|\bies\b|光斑/i },
})
const aliases = new Map(Object.entries(roles).flatMap(([id, role]) =>
  [[id, id], [role.label.toLowerCase(), id]]))
for (const [name, id] of Object.entries({光:'optics',电:'electrical',电气:'electrical',电子:'electrical',结构:'mechanical'})) {
  aliases.set(name, id)
}

export function route(request, previous = [], focus = null) {
  const text = request.trim()
  const clarify = reason => ({ mode: 'clarify', ids: [], reason, text })
  if (!text) return clarify('请说明要检查的对象和目标。')
  const change = text.match(/^(?:\/|切换到|切换为)(\S+?)(?:工程师|模式)?[。！!]?$/)
  if (change) {
    const key = change[1].toLowerCase()
    const selected = aliases.get(key)
    if (selected || ['auto', '自动'].includes(key)) {
      return { mode: 'select', ids: [], focus: selected ?? null, text,
        reason: selected ? '后续使用' + roles[selected].label + '，输入 /auto 恢复自动分配' : '已恢复自动分配' }
    }
    return clarify('未知职责，请选择 /光学、/电气、/CAE、/结构 或 /auto。')
  }
  if (/删除|覆盖|保存到|写入|重跑|启动仿真|提交仿真|取消仿真|修改模型/.test(text)) {
    return { mode: 'blocked', ids: [], reason: '离线演示只支持读取样本，不执行写入或作业控制。', text }
  }
  const manual = text.match(/^\/(\S+)(?:\s+([\s\S]+))?$/)
  if (manual) {
    const id = aliases.get(manual[1].toLowerCase())
    if (!id || !manual[2]) return clarify('请使用 /光学、/电气、/CAE 或 /结构，后接任务。')
    return { mode: 'manual', ids: [id], text: manual[2], reason: '本轮指定职责' }
  }
  if (focus != null) {
    if (!Object.hasOwn(roles, focus)) return clarify('无效的职责选择。')
    return {mode: 'focused', ids:[focus], text, reason:'已锁定' + roles[focus].label}
  }
  if (/不要|不用|无需|排除|别做|仅看|只看|只做|还是|或者/.test(text)) {
    return clarify('任务包含排除或选择条件，请用 /职责 指明本轮范围。')
  }
  const hits = Object.entries(roles).flatMap(([id, config]) => {
    const match = text.match(config.match)
    return match ? [{ id, term: match[0] }] : []
  })
  if (hits.length) return {
    mode: hits.length > 1 ? 'multi' : 'auto', ids: hits.map(h => h.id),
    text, reason: hits.map(h => h.term).join('、'),
  }
  if (previous.length === 1 && Object.hasOwn(roles, previous[0]) &&
      /^(继续|接着|刚才|上次|同一|再看|再查|那[么它]|这个结果|再算一次)/.test(text)) {
    return { mode:'followup', ids:[previous[0]], text, reason:'延续上次单专业任务' }
  }
  return clarify('请明确要看光学、电子电气、CAE 还是机械结构。')
}

// Use one coordinator per project conversation. Selection never calls a tool.
export function createRouter(resumedRole) {
  let previous = resumedRole ? [resumedRole] : [], focus = null
  return function next(request) {
    const plan = route(request, previous, focus)
    if (plan.mode === 'select') focus = plan.focus
    previous = plan.ids
    return plan
  }
}
