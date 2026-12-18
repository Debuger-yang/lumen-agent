# Lumen 多专业工程助手 · 方案 B

**一套 DSH 运行环境，一个用户入口，四个按需创建的专业会话。** 用户可以说“复核驱动电流、温升和配光”，也能先锁定一个职责。专业会话各自加载技能和工具。切换不修改全局工具表，普通追问可以继续使用原专业的上下文。

## 先运行一次

在 Windows x64 上进入本目录，用 PowerShell 运行。首次构建需要 npm 和网络，下载固定版本的 DSH 0.3.0-rc.4 和项目专用 Node 24.24.0，后续可离线启动。启动脚本临时设置 `DSH_HOME`，禁用全局模块查找。离线样本不需要 API Key。

```powershell
if (-not $env:LUMEN_RUNTIME -and -not (Test-Path './runtime-0.3.0-rc.4') -and -not (Test-Path './runtime.local')) { .\build.ps1 }
.\demo.ps1
.\demo.ps1 '分析配光' '继续对比上一版' '看支架装配间隙'
.\demo.ps1 '切换到结构工程师' '检查配光基准' '/auto' '电流变化后复核温升和配光'
.\demo.ps1 '/CAE 参考电气功耗复核热源输入'
node --test tests/*.test.mjs
node scripts/verify.mjs
```

一次命令中的每个字符串是一轮输入。单独输入 `/光学`、`/电气`、`/CAE` 或 `/结构` 可以锁定后续职责。输入 `/auto` 恢复自动分配。指令后直接跟任务只对当前轮生效。只切换职责不会发起模型或工具调用。

**验证范围**　四个内置工具使用固定样本 DEMO-A / R2。样本数值不可作为真实项目结论。见[裁剪步骤与验证结果](VALIDATION.md)。

## 恢复已完成的会话

新建会话时会打印专业会话 ID。下次启动时，把需要继续的那一个 ID 传给启动脚本。

```powershell
.\demo.ps1 -ResumeSession '<上次输出的完整会话 ID>' '继续对比上一版'
```

[会话模块](home/profiles/lumen/session.mjs)复用 DSH 的 `ctx.agents.create` 和 `ctx.agents.resume`。恢复时重新注册专业 Skill 和工具。首轮只允许原专业，提供方和模型名必须与日志相同，外部模型还应自行确认服务地址和凭据仍指向原项目。若之前任务中断，先核实外部作业状态。Lumen 不会自动重发仿真作业。

## 运行包与保留策略

[裁剪规则](scripts/policy.mjs)把二、三类的核心包作为标准版入口。终端界面、PTC 调度入口、反馈和遥测等跨目录实现另行筛选。通过必需依赖或 peer 关联的兼容库保留在磁盘上，是否激活插件由 [Profile](home/profiles/lumen/cordis.patch.yml) 决定。当前是命令行助手，Web、SDK 和后台作业等组件可供后续装配。

[构建入口](build.ps1)在独立的 `.build/<版本>` 内暂存 npm 依赖，保留 Node 许可证。版本号集中在 [package.json](package.json) 的 `lumen` 字段。[裁剪脚本](scripts/pack.mjs)按实际安装路径保留嵌套依赖，检查版本并生成 `inventory.json`。输出目录已存在时拒绝覆盖。有完整暂存目录时，可用 `.\build.ps1 -Offline -Prefix '<暂存目录>' -Out '<新目录>'` 重新构建并验证。

运行包优先级依次为 `LUMEN_RUNTIME`、`runtime-0.3.0-rc.4`、`runtime.local` 所指的可信绝对路径。旧版 `runtime/` 不参与新版启动。以上本地文件及会话均不进 Git。

运行 `node scripts/source-plan.mjs <源码路径>` 核对生产依赖和必要的 peer。可再传一个未占用的文件路径来保存清单。输出中的 `version` 是被检查的源码版本，`target` 是产品锁定的版本。父仓库与独立检出的上游标签可能不同。构建只读取 npm 包，未使用父仓库的预编译模块。

## 按专业加载 MCP 工具

默认关闭。显式选择已接入的模型，在启动前将 `LUMEN_MCP_CONFIG` 指向可信的本地 JSON 文件的绝对路径。离线模型始终只使用内置样本。可按下方格式为各专业配置独立的 stdio 服务。示例路径需要替换，示例服务器来自 [测试目录](tests/mcp-server.cjs)。

```json
{
  "optics": [{
    "serverName": "optics_lab",
    "command": "E:/lumen-agent/lumen/runtime-0.3.0-rc.4/node.exe",
    "args": ["E:/lumen-agent/lumen/tests/mcp-server.cjs"],
    "tools": ["read_measurement"]
  }]
}
```

可选专业为 `optics`、`electrical`、`cae`、`mechanical`。配置文件可以启动本机程序，请只使用受信任的只读服务，并在服务端限制可访问的项目。每个服务名全局唯一，`tools` 必须与该服务启动时提供的全部原始工具名一致。服务的发现和正式挂载是两次连接。挂载时复核数量，调用时检查注册实例、专业、任务状态和允许的名称。连接状态或工具目录发生变化时撤销该实例。使用同一台机器上的不同服务时也要分别配置权限。

通过验证后，模型先看到该专业的 `load_tools` 入口，再按需选择工具。其他专业没有这个入口。MCP 结果可能发送给对应模型，示例工具的 `DEMO-A` 数值不能替代项目数据。

## 切换模型

[模型路由](home/profiles/lumen/model-routing.mjs)将 `provider` 和 `model` 传给 DSH 的 Agent 工厂，四个职责共用原生 LlmAdapter 机制。默认选择 `offline/lumen-demo`。两项环境变量要么都不设置，要么都设置。提供方未注册时会报错。下面的例子在新终端中切换到另一个离线模型。

```powershell
$env:LUMEN_PROVIDER = 'offline'
$env:LUMEN_MODEL = 'lumen-demo-alt'
.\demo.ps1 '复核电流、温升、间隙和配光'
```

真实模型需显式选择适配器和任务。使用前确认数据可发送到所选服务，并通过可信的环境设置凭据。测试用例隔离真实凭据和网络响应。

| 适配器 | LUMEN_PROVIDER | 所需设置 | 调用 |
|---|---|---|---|
| DeepSeek API Key | `deepseek-official` | `DEEPSEEK_API_KEY`、`LUMEN_MODEL` | `.\demo.ps1 '--patch' '.\adapters\deepseek.patch.yml' '分析配光'` |
| OpenAI 兼容接口 | `lumen-compatible` | `LUMEN_API_KEY`、`LUMEN_BASE_URL`、`LUMEN_MODEL`、可选 `LUMEN_CONTEXT_WINDOW` | `.\demo.ps1 '--patch' '.\adapters\compatible.patch.yml' '分析配光'` |

兼容接口的服务地址需包含提供方要求的版本路径。默认上下文窗口假定为 128000 token，建议按实际模型设置。新模型提供方可以作为单独的 Cordis 插件向 `ctx.llm.registerAdapter` 注册，无需改动专业路由。

## 为什么在模型调用前选择职责

DSH Web 的会话有内容后会锁定预设。Agent Loop 每一步也会在 `agent/pre-step` 之前捕获工具并组装请求。Lumen 在收到用户消息时先分配职责，通过 `ctx.agents.create({ setup })` 在各自作用域中装配插件，完成后才调用 `agent.followup()`。这样第一条模型请求就能看到正确的能力。同一进程中 A 对话选择光学不会修改 B 对话的路由状态。

```text
Lumen 对话
  └─ 协调层  解析本轮指定、持续锁定、任务意图、追问
       ├─ 仅切换或范围不明  →  更新选择或澄清，零工具调用
       └─ 确认职责列表  →  按需打开或复用专业会话
            ├─ 电气会话  →  电气技能 + 电气工具
            ├─ CAE 会话 →  CAE 技能 + CAE 工具
            ├─ 结构会话  →  结构技能 + 结构工具
            └─ 光学会话  →  光学技能 + 光学工具
                 ↓
           版本校验、必要字段交接、逐项列出结果和待补信息
```

每个会话复用 DSH 的流式处理、工具调度、取消机制和日志。Profile 也声明了重试、检查点和文本压缩插件。各专业会话在进程内复用，进程结束时统一释放。日志写入 `home/sessions`。下次启动默认新建对话，也可指定一个会话 ID 恢复。

## 代码阅读顺序

1. [router.mjs](home/profiles/lumen/router.mjs) 像前端路由表。输入文本，输出 `{mode, ids, text, reason}`。当前以显式选择和关键词分流。上一轮只涉及一个专业时才允许简短追问继承。多专业后的模糊追问先澄清。
2. [app.mjs](home/profiles/lumen/app.mjs) 像应用入口。每次运行保留一个 `Map<roleId, handle>`，首次需要时创建 Agent，后续复用。仅离线样例检查两次响应和一次工具结果。外部适配器支持直接回复和动态工具调用。
3. [capabilities.mjs](home/profiles/lumen/capabilities.mjs) 从受控目录读选中专业的 `SKILL.md`，按需导入同目录下的 `tool.mjs`。先把技能注册给当前 Agent，再取出正文放入系统提示。工具在相同作用域注册，执行守卫复核 Agent 身份、任务活动状态和工具名。
4. [offline-model.mjs](home/profiles/lumen/offline-model.mjs) 对应之前学过的 MockAdapter。每个模型请求都检查可见工具和技能标记，发现额外职责立即报错。第一次要求调用样本工具，第二次读取工具输出。
5. [cordis.patch.yml](home/profiles/lumen/cordis.patch.yml) 显式声明独立组合。没有默认 Web 预设、通用 Shell、文件写入工具或全局 MCP 目录。新增插件时检查它是否会给所有专业暴露能力。
6. [路由与隔离测试](tests/router.test.mjs) 覆盖自动分配、手动覆盖、多对话隔离、跨版本拒绝、撤销权限和中止信号。

## 四个职责的业务边界

| 职责 | 已实现的样本能力 | 后续可接入的能力 |
|---|---|---|
| [光学](home/profiles/lumen/skills/optics/SKILL.md) | 对比两个版本同一测点的光强 | LucidShape 作业查询、光度比较、IES 分析 |
| [电子电气](home/profiles/lumen/skills/electrical/SKILL.md) | 由串压、电流和占空比计算平均输入电功率 | 原理图、BOM、LED 数据表、驱动实测表 |
| [CAE](home/profiles/lumen/skills/cae/SKILL.md) | 复核热源输入，标出缺项 | 热、模态、强度结果解析及求解器作业接口 |
| [机械结构](home/profiles/lumen/skills/mechanical/SKILL.md) | 从单向静态尺寸链计算最小间隙 | CATIA 文档、参数、装配约束和测距查询 |

**同一工具可以被多个职责复用。** 例如结构和 CAE 都需要读 CAD 几何，光学和电气都需要查 LED 数据表。生产配置建议把工具按稳定 ID 登记，分别维护角色可用集合、技能依赖、读写性质和服务端名称。按角色注册必要子集。技能讲分析方法，授权交给执行层。

## 一次跨专业交接

用户提出“提高 LED 驱动电流，检查温升和配光”。演示使用固定顺序按职责执行。

- 电气样本为 9 V、700 mA、占空比 0.8。导通时电流恒定的假设下，平均输入电功率为 5.04 W。
- CAE 只收到 `averagePower_W` 作为参考值。实际热源功率字段 `heatLoad_W` 保持空值。缺少热损耗和边界条件时，保留待补项。
- 光学收到 `current_mA` 和 `duty`，能展示已有的两版测点差值。缺少光源特性曲线和新工况数据时，不推断电流变化后的光强。
- 本轮没有结构任务，因此不创建结构会话。若要判断热变形后的装配间隙，还需 CAE 向结构提供同版几何、坐标系、测点位移、单位和工况。

当前 `handoff()` 只实现电气到 CAE、光学两条路径，仅传本轮匹配样本与版本的指定数值。每位参与者都看到本轮用户原文。生产系统应按角色再拆分子任务文本，并将跨专业工件作为带来源的结构化记录传递。完整原始文件保留在项目存储，按权限和版本引用。

## 从原型到产品

1. **项目与身份**　按 `projectId + conversationId + roleId + revision` 维护会话映射。用户的岗位权限决定可用上限，本轮任务职责决定实际下发的子集。对话切换不会授予新的岗位权限。恢复时重新校验授权和工件版本。
2. **真实工具**　先包装 LucidShape 的 `get_job`、`list_jobs` 和 CATIA 的 `catia_get_active_document_info`、`catia_get_parameters`。读取服务实际声明的工具和参数，只注册项目允许的条目。电气和 CAE 先接一份已知格式的结果表，再连接具体的 ECAD 或求解器。缺少权限、数据或软件连接时返回待补项。
3. **技能扩展**　每个专业先注入一份短基础技能，再提供该专业的细分技能目录，按任务读正文。例如光学可以细分测点对比、法规评估、杂散光。技能匹配不能自动开启新的写权限。当前演示每专业一份基础技能，使用严格的两字段 frontmatter，未扫描用户个人技能库。
4. **意图分类**　规则不确定时，可让分类器返回枚举职责、目标、证据和依赖，校验后再调度。只接受用户入口发出的切换指令，不把工具结果和附件当作修改职责的请求。
5. **协作和取消**　有依赖的步骤等待有效交接，独立只读任务可并行。CAD 写入和仿真提交要校验具体目标与用户授权。对相同文档和求解器使用服务端锁，记录作业 ID 和去重键。停止回答时取消 Agent，已提交作业另走对应服务的取消和终态确认。
6. **前端**　一个对话框配一个“自动 / 光学 / 电子电气 / CAE / 机械结构”选择器。会话侧栏显示本轮所选职责、依据、技能、可用工具、结果来源和待补字段。协调层最后汇总，保留专业之间不一致的结论及各自证据。

### 新版装配

本次核对了 [rc.4 官方配置](https://github.com/deepseek-ai/DeepSeek-Harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/bundle/sdk-minimal/cordis.patch.yml)。`session-store` 管理会话实例，`session-data-persisted` 连接 JSONL 后端，`tool-registry-native` 注册原生工具。DeepSeek 的认证插件只由对应模型的 overlay 装配。升级到其他版本时，应一起复核这些依赖、模型请求协议与工具隔离。
