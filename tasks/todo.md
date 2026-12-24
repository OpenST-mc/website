# Tasks: 稿件更改历史与历史文件下载

规格：`.docs/SPEC-archive-history.md`。详细决策：`tasks/plan.md`。
状态：已按用户澄清更正为主存档文件内容历史，并完成重新构建、回归及当前代际预算验收。未部署或推送。
依赖按下列任务编号执行，不将勾选或原则批准当作性能、部署体积验收通过。
此前 R2 任务已完整保存在 `.docs/TASKS-r2-temporary-submission-uploads-completed.md`。

每个任务实现前读取相关源码及适用技能；修改已导出符号前用 LSP 查调用方。
不更改用户 `content` 检出，不伪造生成物，不降低根配置的测试、格式或类型门。
新测试同时要求独立运行和根套件兼容。一次切片完成全部编辑后运行其最小检查，最终汇总验证调用方。

## Task 0: 锁定来源及隔离 fixture 测试

- [x] 完成 Task 0。

说明：在可能改写生成数据之前验证精确内容提交、Git 完整性及工具兼容性；提供小型真实 Git fixture。

验收：

- [x] 记录本次 `R`；缺失对象、shallow 边界或不兼容工具明确失败，不移动 HEAD 或写用户内容树。
- [x] 在隔离工作区取得并验证确切提交和所需工具；不能以当前远端 main 或另一提交替代。
- [x] history fixture 配置不执行根全量归档 setup；根配置和已有测试保持不变，临时仓库可靠清理。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-source.test.ts`。
覆盖对象缺失、shallow、工具缺失、脏工作树不纳入快照和固定 `R` 不受分支移动影响。
真实兼容性预检在隔离工作区运行；fixture 成功不能替代这项证据。
依赖：无。范围：中，四个文件。
文件：`data/archive-history-source.ts`、`test/helpers/archive-history-fixture.ts`、
`test/history.config.ts`、`test/archive/history-source.test.ts`。

## Task 1: 建立身份归属和 parent 约束

- [x] 完成 Task 1。

说明：批量读取对象，生成带来源证据的稳定 ID 归属，先解决风险最高的历史连接。

验收：

- [x] 实现计划中的显式 ID 优先级、相邻连续性、一对一无 ID 移动规则；不能以名称或 hash 代替身份。
- [x] 重名、复制、新 ID 重用路径、同 ID 删除恢复均有正确边界；重复或冲突 ID 和多候选不能合并。
- [x] 合并所有 parent 的身份约束并输出 `identityBasis`；保留 commit/path 诊断，冲突和无法解释的历史格式明确失败。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-git.test.ts test/archive/history-identity.test.ts`。
逐一覆盖合法旧 `info.id`、旧客户端 ID 与权威 ID 不同的迁移、坏 JSON、两份相同文件、移动同时修改、全锚点重写、
删除后无 ID 重建、同 ID 恢复、独立分支 ID 碰撞和无关旧目录不串入。
另测无 ID 的连续同路径修改与复制后删除仅能标为 `inferred`；测试不得声称可辨别 Git 无法观测的作者意图。
依赖：0。范围：中，五个文件。
文件：`data/archive-history-git.ts`、`data/archive-history-identity.ts`、
`src/lib/contracts/archive-history.ts`、`test/archive/history-git.test.ts`、
`test/archive/history-identity.test.ts`。

### Checkpoint A: 身份模型

- [x] 来源预检和身份 fixtures 全部通过；真实数据的歧义没有通过隐藏、截断或临时别名规避。
- [x] 审查失败诊断是否足够定位 commit、路径、ID 和竞争候选，再继续构建历史记录。

## Task 2: 构建语义投影及全 DAG 时间线

- [x] 完成 Task 2。

说明：依据已确认身份构建用户可见变化，精确执行 parent 和 merge 规则。

验收：

- [x] 仅比较主存档原始内容和有无；忽略元数据、预览、纯移动/改名及存储编码差异。
- [x] merge 等于任一 parent 时无额外行；不同于全部 parents 时只生成一条带第一 parent 基线的合并结果。
- [x] 逆拓扑且稳定排序，每稿件每 commit 至多一条；保留 revert、重新应用和分支独立修改。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-events.test.ts`。
覆盖一次提交改两篇、首次收录、主文件类型更换、元数据提交、目录移动、普通 merge、fast-forward、
组合 merge、手工冲突解决、结果等于第二 parent、octopus、时间偏移和生成物提交。
首次附加、文件删除及恢复分别记录；从未附加主文件时为空历史。
源预览字节仅用于身份连续性证据，不生成文件版本；移动同时改动原始内容必须保留。
依赖：1。范围：中，三个文件。
文件：`data/archive-history-state.ts`、`data/archive-history.ts`、`test/archive/history-events.test.ts`。

## Task 2A: 建立成本测量和预算判定

- [x] 完成 Task 2A。

说明：在接入真实构建之前，用小型真实 Git 历史验证全 DAG 的增长成本，并实现独立预算检查器。

验收：

- [x] A/B 负载及 Git/对象计数符合计划 6.2–6.3，保留所有冷/暖样本、负载和工具版本；未测不算通过。
- [x] 预算判定覆盖耗时、进程组内存、私有索引、冷查询读取及函数包；缺失或错误口径非零失败。
- [x] 阈值与计划一致；缓存命中仍受检查，报告不写入 G，不通过裁剪事件或跳过恢复改善数字。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-budgets.test.ts`；
参考环境生成命令见计划 6.4；
`node scripts/check-history-budgets.ts --metrics .cache/archive-history/micro-metrics.json --require micro`。
边界测试覆盖恰好等于/刚超过每个阈值、缺字段、单位错误、压缩值冒充原字节、
副本重复计数、无真实函数产物和只有主进程 RSS 的报告。
依赖：0、2。范围：中，五个文件。
文件：`data/archive-history-budgets.json`、`scripts/measure-history.ts`、
`scripts/check-history-budgets.ts`、`test/helpers/archive-history-fixture.ts`、
`test/archive/history-budgets.test.ts`。

## Task 2B: 固定代际 G 与缓存键边界

- [x] 完成 Task 2B。

说明：根据计划 3.4 生成逻辑清单和确定性代际，避免自引用及构建环境污染内容标识。

验收：

- [x] G 覆盖 R、仓库、语义版本、公私 payload 清单及原文件描述；序列化有固定 golden 字节。
- [x] 推定标签、历史映射或语义版本改变会改变 G；构建时间、路径、报告、压缩和无关 UI 改动不改变 G。
- [x] 同一输入可重复生成相同最终字节；缓存键另覆盖相关生成器源码和解码器，命中仍校验完整性。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-generation.test.ts`。
覆盖清单输入乱序、标签顺序、Unicode 路径、描述换行、G 自引用、
仅 R 改变、身份依据变化、私有映射变更、原文件标识变化及缓存实现版本变化。
改变“未纳入 G”的环境维度应得到相同 G 和最终 JSON，不只比较两个散列字符串。
依赖：2。范围：小，两个文件。
文件：`data/archive-history-generation.ts`、`test/archive/history-generation.test.ts`。

## Task 3: 生成完整代际并隔离失败

- [x] 完成 Task 3。

说明：将历史生成接入数据构建，只在完整代际可用后替换活动描述文件。

验收：

- [x] 在独立候选工作区准备文件；先 staging、验证不可变代际，再切描述文件，不在用户源目录执行改写。
- [x] 公私产物带同一 `R/G`，只有完整代际可激活；任一必要稿件失败都非零退出，不发布残缺历史。
- [x] 并发 writer、写入中断和重复生成不破坏已有完整历史；不引入普通文件的冗余二进制副本。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-build.test.ts`。
逐步注入对象读取、解析、恢复、写文件、rename、descriptor 切换前失败；比较前一活动代际仍解析到原内容。
覆盖一个坏稿件、两个候选、已存在一致/不一致代际、无成功标记 staging 和重复输入产物一致。
依赖：0、2、2A、2B。范围：中，五个文件。
文件：`scripts/prepare-archive-history.ts`、`scripts/prepare-archive.ts`、`data/build.ts`、
`.gitignore`、`test/archive/history-build.test.ts`。

### Checkpoint B: 历史生成

- [x] 身份、事件、G 边界及故障注入 fixtures 全部通过；没有向公开目录写私有索引。
- [x] 小型 A/B 成本预算、对象读取计数和私有索引增长检查通过，没有按提交与稿件展开笛卡尔积。
- [x] 对照计划区分单文件原子替换、历史代际激活和部署平台切换，未把三者混为一谈。

## Task 4: 校验静态发布及缓存边界

- [x] 完成 Task 4。

说明：只发布本候选完整代际，并将跨产物一致性纳入最终构建校验。

验收：

- [x] 逐稿件历史可按不可变代际 URL 读取；只复制本次引用的完整产物，不携带旧输出残留。
- [x] catalog、function index、下载 manifest 和历史描述文件版本一致；所有引用及原文件校验通过才成功。
- [x] 公有输出不含私有 lookup、Git、native tools 或 cache；开发/预览与生产使用同一代际路径契约。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-publication.test.ts test/archive/download-hosting.test.ts test/archive/static-files.test.ts`。
覆盖缺失单稿件资产、混合 `R/G`、资产复制中断、旧 dist 残留和私有文件泄漏。
用小型候选目录运行实际发布与关联检查，不以整个门户 build 代替故障测试。
此处同时检查生成索引的未压缩预算；实际函数 tracing 之后的总包预算由 Task 8 验收，不能提前宣称通过。
依赖：3。范围：中，五个文件。
文件：`scripts/build-static.ts`、`scripts/check-build.ts`、`vercel.json`、
`test/archive/history-publication.test.ts`、`test/archive/download-hosting.test.ts`。

## Task 5: 按身份和提交下载历史主文件

- [x] 完成 Task 5。

说明：扩展真实 Node 下载 API，按历史快照解析文件，不依赖历史行一定存在。

验收：

- [x] `id + rev` 支持主文件改名、扩展名替换、元数据提交、无历史行的 merge，以及历史删除后的旧文件。
- [x] litematic 只能返回恢复后的原文件；普通文件指向精确 allowlist commit/path，保留加速和原始下载选择。
- [x] 保留旧接口与计数；输入错误 400、确实不存在 404、索引/代际失败 503；历史故障不阻止最新下载。

验证：`pnpm exec vp test run --config test/history.config.ts test/archive/history-download-http.test.ts`。
本地 HTTP 跟随完整重定向并比较字节和文件名，覆盖 GET/HEAD、Unicode/空格、无主文件/删除、
非法路径、重复 query、未知提交、版本混用和恢复失败；HEAD 的成功/失败均无响应体，历史 GET 不改变原计数语义。
使用原始和存储编码各一份 litematic fixture，不能只断言 Location；普通归档用真实本地上游服务。
现有 API 调用方在最终合并验证中运行；JavaScript-only Node 启动回归必须保留。
依赖：3、4。范围：中，五个文件。
文件：`data/history-download-contract.js`、`data/history-download-contract.d.ts`、`api/download.js`、
`test/archive/history-download-http.test.ts`、`test/archive/archive-functions.test.ts`。

### Checkpoint C: 发布和下载

- [x] 小型候选发布、GET/HEAD 和原始字节验证通过，无 latest fallback 或 encoded-blob fallback。
- [x] 历史私有索引不会因顶层 import 失败而拖垮最新下载分支；损坏与不存在有不同的消费者可见结果。

## Task 6: 在实际详情弹窗接入独立历史

- [x] 完成 Task 6。

说明：复用既有详情组件，折叠区域按需加载当前稿件，不拉取整个仓库历史。

验收：

- [x] 各稿件独立显示提交时间、摘要、merge 标识、固定基线 diff 链接及对应版本下载。
- [x] 校验 envelope 的 `subId/R/G`；加载、合法空结果、失败重试不同，旧代际失效提示刷新，不混入新版数据。
- [x] 切换/关闭/重试隔离晚响应；保留最新下载、深链、焦点、Escape 和移动端滚动。

验证：`pnpm exec vp test run --config test/history.config.ts test/ui/archive-history.test.tsx`。
覆盖两稿件快速切换、关闭后返回、连续重试乱序、坏 JSON/404、合法空结果、旧代际和无主文件。
不以只测状态 hook 或模拟 DOM 文本替代真实详情组件交互。
早期推定身份的提示必须实际可见；不能将 `identityBasis` 只保留在私有诊断或测试对象中。
依赖：4、5。范围：中，五个文件。
文件：`src/features/archive/components/ArchiveHistory.tsx`、
`src/features/archive/hooks/useArchiveHistory.ts`、`src/features/archive/components/DetailModal.tsx`、
`src/lib/contracts/archive-history.ts`、`test/ui/archive-history.test.tsx`。

## Task 7: 汇总验证实际页面和受影响调用方

- [x] 完成 Task 7。

说明：在兼容精确内容提交的隔离工作区验证已集成的详情页和生产路径，不部署。

验收：

- [x] 新增全部边界 fixtures 和既有受影响调用方测试在最后代码修改后通过；根质量门未减弱。
- [x] 实际详情页桌面/移动端交互、键盘、历史失败恢复及真实文件下载通过，浏览器无新增异常。
- [x] 记录精确内容提交与代际、执行的命令和结果；未执行/失败检查如实列出，原工作区和线上保持不变。

验证命令：

```sh
pnpm exec vp test run --config test/history.config.ts
pnpm exec vp test run test/archive/archive-functions.test.ts test/archive/download-contract.test.ts test/archive/download-http.test.ts test/archive/download-hosting.test.ts test/archive/static-files.test.ts test/ui/components.test.tsx --maxWorkers=2
pnpm run check:types
pnpm run check:style
pnpm run check:emoji
pnpm exec playwright test e2e/archive-history.spec.ts e2e/archive.spec.ts e2e/downloads.spec.ts
```

按实际改动路径运行 `pnpm exec vp lint <changed-source-files> --deny-warnings`
和 `pnpm exec vp fmt --check <changed-source-files> tasks/plan.md tasks/todo.md`。
根配置已有真实 archive setup，仅在依赖就绪后合并运行上述调用方文件一次，不逐文件重复准备全量内容。
页面使用已验证的小型完整候选和真实组件；发布检查对同一候选运行，不能拿 mock manifest 冒充正式产物。
实际内容提交的工具兼容性和历史资产验证单独记录，不因页面 fixture 通过而略过。
依赖：0–6。范围：中，最多五个文件。
文件：`e2e/archive-history.spec.ts`、`e2e/archive.spec.ts`、`e2e/downloads.spec.ts`、
`tasks/plan.md`、`tasks/todo.md`。既有 E2E 只有在消费者可见契约实际改变时才更新断言。

### Checkpoint D: 功能集成

- [x] Spec 中的逐稿件历史、全部主文件类型历史下载及计划明确的边界均有运行证据。
- [x] 无未解释的身份歧义、缺失历史或失败校验；没有以缓存旧数据或关闭历史掩盖问题。

## Task 8: 验收真实构建成本与部署体积

- [x] 完成 Task 8。

说明：最后代码修改后，在参考环境及同一个验收输入 R 上运行真实冷/暖生成，
并用固定官方 builder 检查受影响 Node 函数的实际追踪产物；不部署。

验收：

- [x] 提交真实冷/暖报告和进程组内存证据，通过计划 6.2 的时间/内存预算；原文件准备另报且无新增重复解码。
- [x] 实际函数副本累计私有数据、净增量、单函数总包和冷查询读取量通过全部预算，未携带缓存或原文件资产。
- [x] 超限、缺少基准、无法观测内存或拿不到实际包均不能算完成；报告与验收版本绑定，预算未调宽。

验证：

生成命令及必需的来源、原文件和 cgroup 参数统一见计划 6.4。
报告由 `check-history-budgets.ts --require real|queries|deployment` 分别独立判定。

基准和候选的内容 R、锁文件、Node runtime、builder 版本一致，只构建发生变化的函数，不重建整个门户两遍。
记录每个包和累计的未压缩字节、私有数据副本、最大查询读取、静态资产新增量及全部 trace 来源。
这些入口均已实现并执行；验收数值来自实际报告，而非预算目标。
冷查询测量使用真实 API 和独立冷进程，覆盖计划 6.4 的查询类型，统计全部新增历史私有读取。
构建、查询及部署证据分别判定，任何一项不能替代另一项。
依赖：2A、4、5、7。范围：中，最多四个文件。
文件：`scripts/measure-history.ts`、`test/archive/history-budgets.test.ts`、`tasks/plan.md`、`tasks/todo.md`；
若发现实现问题，在对应任务所属源码修正后，重新验证受影响的功能及预算。

### Checkpoint E: 完成

- [x] 功能与调用方检查、真实成本和函数体积预算均通过，证据来自最后代码修改后的同一候选。
- [x] 完成代码审查及精确范围的静态/行为检查，报告结果，等待另行授权的发布动作。

## 文件内容范围更正验收

- 只比较主存档原始 `{sha256, size}` 及文件有无；纯移动、改名、简介、作者、标签和预览均不产生版本。
- 移动同时修改原始内容仍记录；首次附加、删除、恢复、revert 和不同于全部 parent 的 merge 均保留。
- 私有路径增量独立保留，移动或元数据提交没有公开记录，也仍可按确切提交下载。
- 从未附加主存档文件时为空历史；不将首次附加误记为恢复。
- 当前 `G = d8dfc316c0d12a58fb8aced717e19c713b618afbfba8a0c6761bcda98e34508a`；
  R 不变，merge/normalization 策略均升为 2。
- 94 个稿件共生成 96 个文件版本，逐条与全部直接 parent 的原文件标识核对通过。
  示例“无延迟强模信号传输”只保留首次文件版本，目录重排提交不再显示。
- 更正后的独立定向测试 132 项、既有调用方 23 项、实际浏览器 10 项通过。
  已验证纯移动、改名、移动并修改、元数据与预览忽略、空历史、文件生命周期、merge 及历史下载。
- 完整生产 build、类型、lint、Oxfmt、style/emoji 通过；桌面实际页面无新增脚本异常。
- 查询测量从真实源树识别元数据提交，不依赖已经移除的元数据历史行。

以下为当前 G 重新测量的结果，原预算未放宽。Linux CPU/内存配额及原文件输入口径与首轮相同；
官方 SDK 使用既有锁定依赖，落盘 handler 路径按 Build Output 契约规范化为 POSIX 分隔符。

| 指标                         | 当前实测                               | 验收                |
| ---------------------------- | -------------------------------------- | ------------------- |
| A / B 三次耗时               | 300 / 315 / 284 ms；721 / 753 / 856 ms | 通过                |
| 最大容器内存上界             | 518,459,392 B                          | ≤ 512 MiB           |
| 真实冷 / 暖生成              | 2,436 / 2,423 ms                       | ≤ 10,000 / 3,000 ms |
| 当前私有索引                 | 115,924 B                              | 通过                |
| 冷历史查询新增读取 / latest  | 116,071 / 0 B                          | ≤ 512 KiB / 0 B     |
| 实际函数包 / 对基准净增      | 1,254,411 / 123,484 B                  | 通过                |
| 当前历史静态 JSON / 最大单篇 | 59,464 / 1,527 B                       | 单独记录            |

当前实际 `.func` 的来源字节和 R/G 已核对；以禁止 TypeScript stripping 的 Node 启动，
历史 GET/HEAD 及 latest HEAD 均通过。函数包和原始 source 输入未用手写 handler 替代。
未改动用户 `content`，未部署、推送或提交代码。

报告位于 `.cache/archive-history/file-content-{micro,real,query}-metrics.json`
和 `file-content-deployment-evidence.json`；四类独立预算检查均通过。

## 首轮验收结果（更正前）

本节数值绑定下列旧 G，保留作预算基线，不冒充文件内容范围更正后的重新测量。
公开历史现以主存档原始字节及有无为准，不再包含元数据、目录或预览变更。

### 来源与边界

- `R = 320382e08ee11fdee3d88142a30bd41a3674037d`，50 个可达提交、4 个 merge、94 个当前稿件。
- `G = d34bb505e4aeb82b7bd5011ce18543b5a542a4e5dc5d78bdfbf977c66941569a`。
- 来源、原文件准备及构建均在隔离目录完成；用户 `content` HEAD 仍为
  `5319ab35c09f23a9b4cd60ad88ebf6a911a527c6`。
- `.meta.json.id` 权威、旧客户端 ID 连续性标为推定；identity 与 primary-file 策略版本均为 2。
- 不使用持久化历史应用缓存。暖样本重用相同 Git/原文件输入，仍完整解析及校验，不声称清空 OS 页缓存。
- 原文件由 archive Go 工具准备，历史生成复用已校验原文件，不再次解码。
  原始 Go prepare 在 Windows 独立准备耗时 29.57s，不冒充参考 Linux 生成耗时。

### 功能与质量

- 独立 history 配置：13 文件、127 测试通过。
- 根配置合并新增 fixtures 与受影响调用方：16 文件、145 测试通过，使用 `--maxWorkers=2`。
  Windows 默认高并发曾导致 octopus fixture 超过既有 5s 门槛；限制 worker 后全部通过，未放宽超时。
- `e2e/archive-history.spec.ts`、`e2e/archive.spec.ts`、`e2e/downloads.spec.ts`：10 项通过。
  覆盖真实历史文件 SHA-256、文件名、移动端、键盘、延迟加载及失败重试；实际桌面/移动端截图已检查。
- Linux 真实 HTTP smoke：GET/HEAD 对文件祖先及 symlink 逃逸均返回空体 404。
- 完整生产 build 通过；最终静态发布及 `check:build` 重验通过。
- `check:types`、`check:style`、`check:emoji`、改动源码 lint 与 Oxfmt 检查通过。
  未运行无关全量 suite，未修改根测试配置、阈值或断言门。
- 本地浏览器所需 headless runtime 已安装；Windows SDK symlink 权限不足的尝试不计正式验收，
  实际函数包由 Linux 官方 SDK 构建。临时 SDK 元数据已清理，未修改质量门的忽略规则。

### 构建成本

参考环境：Linux、2 CPU、4 GiB、Node 24.22.1、Git 2.39.5；宿主物理盘为 NVMe SSD。
内存使用独立容器的只读 `memory.peak` 生命周期上界，包含准备及此前样本，不是单进程 RSS。

| 指标                | 实测                            | 批准门槛                     |
| ------------------- | ------------------------------- | ---------------------------- |
| A 三次耗时          | 327 / 325 / 385 ms，中位 327 ms | ≤ 3,000 ms                   |
| B 三次耗时          | 762 / 855 / 817 ms，中位 817 ms | ≤ 6,000 ms，且 ≤ 3A + 250 ms |
| A/B Git 进程        | 各 7                            | 不随提交/稿件数线性启动      |
| A/B 最大内存上界    | 514,035,712 B（490.22 MiB）     | ≤ 512 MiB                    |
| 真实冷/暖生成       | 2,519 / 2,619 ms                | ≤ 10,000 / 3,000 ms          |
| 真实最大内存上界    | 309,579,776 B                   | ≤ 512 MiB                    |
| 生成私有索引        | 115,924 B                       | ≤ 8 MiB                      |
| 冷历史查询新增读取  | 每类 116,071 B                  | ≤ 512 KiB                    |
| latest 新增历史读取 | 0 B                             | 0 B                          |

A/B 分别为 64/128 commits、128/256 稿件、8/16 merges、256/512 state changes。
真实生成读取 826 个 tree、300 个 blob；429 个投影、296 个文件状态变化。
首次、最深祖先、merge、元数据、缺失版本及 latest 均使用真实 Node HTTP 冷进程。

报告：`.cache/archive-history/micro-metrics.json`、`real-metrics.json`、`query-metrics.json`，
三项独立预算检查均通过。

### 实际函数与静态体积

原始 trace 与判定输入另存于 `.cache/archive-history/deployment-evidence.json`
及 `deployment-baseline-evidence.json`；完整函数包保留在本机临时产物目录。

- 官方 `@vercel/node@44.0.0` / `@vercel/build-utils@15.17.0`，Linux `nodejs24.x`。
- 基准与候选使用同一 R、运行时、builder 和锁文件：
  `278a6888214dda98b8f181464fdf234eda768dac8db85cc10cb0af60f7780efc`。
- 仅构建 `api/download`。SDK Lambda 文件经官方 `download` 落盘；
  函数配置来自实际 Lambda 元数据，不用手写 handler 冒充 tracing。
- 运行时包从已安装的锁定字节复制为可移植平铺输入：`@upstash/redis@1.41.1`、
  `uncrypto@0.1.3`，不重新解析或安装应用依赖。SDK 工具仅在隔离临时环境安装。
- 完整 `.func` 及 `history-budget-evidence.json` 留在临时候选/基准目录；
  `check-history-budgets.ts --functions <candidate> --baseline <baseline> --require deployment` 通过。
  证据包括每个实际追踪文件的未压缩长度/散列及私有数据副本位置。
- 实际落盘函数以 `--no-experimental-strip-types` 启动，历史 GET/HEAD 及 latest HEAD 均通过；
  已验证包内来源字节及 R/G 与验收候选一致，历史原文件 Location 对应预期 SHA-256。

| 指标                     | 实测                        | 批准门槛                                 |
| ------------------------ | --------------------------- | ---------------------------------------- |
| 基准函数                 | 1,130,927 B                 | 同版本输入基准                           |
| 候选函数                 | 1,254,411 B                 | ≤ 200,000,000 B，且 ≤ 平台 250 MB 的 80% |
| 累计函数净增             | 123,484 B                   | ≤ 12 MiB                                 |
| 累计新增历史私有数据副本 | 116,071 B                   | ≤ 8 MiB                                  |
| 原文件静态资产           | 25,285,029 B，新增 0 B      | 单独记录，不放入函数                     |
| 新增历史静态 JSON        | 174,082 B，最大单篇 3,177 B | 单独记录，不冒充私有包压缩收益           |

未部署、推送或提交代码；上线和回滚操作仍须另行授权。
