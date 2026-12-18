# Lumen 多专业工程助手 · 方案 B

**一套 DSH 运行环境，一个用户入口，四个按需创建的专业会话。** 用户可以说“复核驱动电流、温升和配光”，也能先锁定一个职责。专业会话各自加载技能和工具。切换不修改全局工具表，普通追问可以继续使用原专业的上下文。

## 先运行一次

进入本目录后，用 PowerShell 运行。首次构建使用与本机相同的 npm 版 DSH 0.2.2-rc.5。启动时直接执行裁剪包的 DSH CLI，禁用全局模块查找。默认使用离线模型和样本工具，不需要 API Key。脚本只在本次调用中设置 `DSH_HOME`。

```powershell
if (-not $env:LUMEN_RUNTIME -and -not (Test-Path './runtime') -and -not (Test-Path './runtime.local')) { node scripts/pack.mjs }
.\demo.ps1
.\demo.ps1 '分析配光' '继续对比上一版' '看支架装配间隙'
.\demo.ps1 '切换到结构工程师' '检查配光基准' '/auto' '电流变化后复核温升和配光'
.\demo.ps1 '/CAE 参考电气功耗复核热源输入'
node --test tests/*.test.mjs
node scripts/verify.mjs
```

一次命令中的每个字符串是一轮输入。单独输入 `/光学`、`/电气`、`/CAE` 或 `/结构` 可以锁定后续职责。输入 `/auto` 恢复自动分配。指令后直接跟任务只对当前轮生效。只切换职责不会发起模型或工具调用。

**验证范围**  在 Windows x64、Node 24.14.0、DSH 0.2.2-rc.5 上运行。专业工具仍使用固定样本 DEMO-A / R2。样本数值不可作为真实项目结论。见[裁剪步骤与验证结果](VALIDATION.md)。

## 运行包与保留策略

[裁剪规则](scripts/policy.mjs)把二、三类的核心包作为标准版入口。终端界面、PTC 调度入口、反馈和遥测等跨目录实现另行筛选。通过必需依赖或 peer 关联的兼容库保留在磁盘上，是否激活插件由 [Profile](home/profiles/lumen/cordis.patch.yml) 决定。当前是命令行助手，Web、SDK 和后台作业等组件可供后续装配。

[构建脚本](scripts/pack.mjs)从本机 npm 安装离线复制所选包，保留嵌套版本和许可证。可用 `--from` 指定可信的 DSH npm 包根目录。目标已存在时不会覆盖，重建可用 `--out <新目录>`，验证时将该目录传给 `node scripts/verify.mjs <目录>`。设置 `LUMEN_RUNTIME` 可让启动脚本使用指定的本地构建。标准版针对 Lumen Profile，通用 DSH Web 和插件管理命令不在本次验收范围。

多个开发目录可共用同一份运行包。在没有本地 `runtime` 目录时，启动和验证脚本会读取 `runtime.local` 中一行可信的绝对路径。显式设置的 `LUMEN_RUNTIME` 优先。该文件不进 Git。

需要复核 Fork 源码时，运行 `node scripts/source-plan.mjs <仓库路径>`，另加一个未占用的输出路径即可保存依赖清单。它跟踪生产依赖和必要的 peer，源码分析与从 npm 生成运行包分开。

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

每个会话复用 DSH 的流式处理、工具调度、取消机制和日志。Profile 也声明了重试、检查点和文本压缩插件。测试覆盖了短对话和模拟服务端错误后的重试，未覆盖长对话压缩和外部作业取消。各专业会话在进程内复用，进程结束时统一释放。日志写入 `home/sessions`，下一次启动会新建对话，尚未实现跨重启恢复专业映射。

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

### 版本迁移提醒

设计参考了本机 `E:\lumen-agent` 源码提交 `841f76d3c5`。运行采用已安装的 DSH 0.2.2-rc.5。源码 0.2.3-alpha.3 将原生工具组件更名为 `@deepseek-ai/dsh-tool-registry-native`。迁移时以目标版本的 `packages/bundle/sdk-minimal/cordis.patch.yml` 及 Agent Loop 依赖为准，重新做启动和作用域测试。不要直接带入编程用的持久终端及全访问设置。
