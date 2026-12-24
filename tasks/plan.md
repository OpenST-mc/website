# Implementation Plan: 稿件更改历史与历史文件下载

## 状态与范围

规格：`.docs/SPEC-archive-history.md`。用户已批准方案和第 6 节数值预算。
实现及功能、浏览器、构建成本和部署体积验收已完成；实测记录见 `tasks/todo.md` 的验收结果。
未部署、推送、改写历史或切换用户 `content`。
已完成的上一项工作保存在 `.docs/PLAN-r2-temporary-submission-uploads-completed.md`
和 `.docs/TASKS-r2-temporary-submission-uploads-completed.md`，不改动其任务结论。

保留最新下载及已有 `rev + path` 下载；新增逐稿件历史和 `id + rev` 下载。
历史下载覆盖各版本实际选中的主存档文件，不提供任意附件浏览或内嵌投影方块级 diff。

## 已核实的实现约束

- `content/scripts/build.js` 以 `.meta.json.id` 保存稳定身份；历史 `info.json.id` 只作为旧格式身份依据。
  当前构建脚本按 `.litematic`、`.zip`、`.rar` 优先级选择主文件，并非直接读取 `info.json.filename`。
- 目录、名称、作者、文件哈希和 release aliases 均不能单独充当稿件身份。
- `scripts/prepare-archive.ts` 当前会对工作目录执行 Go prepare；`data/build.ts` 逐文件写生成数据。
  `writeGeneratedFile` 只保证单文件替换，不提供多文件事务。
- `scripts/build-static.ts` 将产物写入 `dist/client`；不能将这些本地写操作描述为整个站点的原子发布。
- `test/setup-archive.ts` 会在所有根配置测试之前执行真实 `data/build.ts`。
  因此即使只选一个纯函数测试，也可能触发完整归档准备，必须隔离小型 fixture 验证。
- 本轮未改变已记录的内容版本不匹配。实施前重新核对精确内容提交和工具是否可用，不能假定本地已有缺失提交。

## 1. 历史身份解析

### 1.1 身份锚点和禁止推断的边界

构建捕获精确内容提交 `R`，只读取 `R` 的可达对象，不读取未提交的稿件内容或浮动远端分支。
一次构建中的所有历史、目录映射和下载数据均使用同一个 `R`。

每个提交的每个稿件目录采用以下规则：

1. 有合法 `.meta.json.id` 时，以此作为稳定 ID；它是权威锚点。
2. 按实施中用户明确批准的迁移策略，`info.json.id` 是旧客户端输入，不覆盖或否决 `.meta.json.id`。
   早于权威锚点的版本按既定连续性规则关联并标为 `inferred`，即使其客户端 ID 不同。
   完全没有 `.meta` 锚点的旧格式，才可用当前合法 `info.id` 作为该历史分支的旧格式身份。
   损坏 JSON、非法权威 `.meta.id`、不同权威 ID、重复 ID 和移动歧义仍严格失败。
3. 同一树中同一个 ID 出现在两个目录时失败，即使文件完全一样。
   显式不同 ID 是不同稿件；相同路径、名称、文件或 aliases 都不能合并这两个身份。
4. 全部来源都没有 ID 时，不生成新 ID；通过下面的相邻提交连续性规则向已锚定身份归属。
   完全无关且从未与当前稿件谱系连接的旧目录不创建新的详情页，不靠同名将它接入。

### 1.2 无 ID 历史的连续性证据

沿真实 parent 边建立约束图，以已知稳定 ID 为锚点双向传播，最终得到 `(commit, subId) -> folder | absent`。
不使用单独的 `git log --follow` 作为全局身份解析器。

- **原位置连续存在**：相邻树中稿件 `info.json` 均存在且没有身份冲突，保持目录连续性。
  遇到显式新 ID 时停止传播旧身份。目录消失后不能仅凭相同路径再次出现跨越空档。
- **跨路径移动**：优先使用相同显式 ID。
  无 ID 时，要求旧目录删除、新目录新增，存在字节完全相同的 `info.json` 移动，
  且至少一个独立源文件（主存档或原始预览）提供一致的移动证据。
  对所有候选独立核对一对一关系，不能采信 Git 在多个相同 blob 中任意挑出的配对。
- `git diff-tree --raw -z` 的 rename 信息仅提供候选；相似度、同名、单一相同存档哈希、
  生成索引和 aliases 都不能独立确认身份。复制保留原目录时不是移动。
- 移动同时重写所有身份锚点、split/join、多候选、跨 parent 推导到不同 ID，均为身份歧义。
  不挑最高相似度、不挑第一个目录、不截断成“从此处开始的完整历史”。
- 有删除间隔后恢复同一个显式 ID，保留其原时间线并记录恢复；同路径新 ID 是新稿件。
  两条分支独立创建同一 ID、却不存在共同身份祖先或上述可验证连接时，按 ID 冲突处理。

这些规则只定义可接受的推定，不构成现实稿件身份的证明。
没有 ID 时，“原地替换”与“继续修改”、以及“复制后删除旧目录”与“移动”可能产生完全相同的 Git 证据；
即使没有竞争候选，也不能从内容唯一性证明作者意图。显式 ID 也以归档遵守不复用身份的约定为前提。

内部记录及公有历史输出使用 `identityBasis: explicit | inferred` 区分身份依据。
任一祖先连接依赖推定时，其对应早期记录标为 `inferred`，界面仅显示简短“身份推定”标识，不显示额外解释段落；
不能把“推定”标签藏在私有日志中。文件字节可以精确恢复，不代表文件与现实稿件的归属已被证明。
身份依据及标签属于代际 G 的逻辑内容；不公开推定过程中其他稿件的候选目录或诊断细节。

无法满足规则的真实迁移需先修正来源，或另行审查精确到 commit/path 的身份映射及证据；
实现不得为通过构建自行生成例外表。通过规则的历史也不能声称“已证明绝不串稿”。

### 1.3 解析输出和源数据

内部保留每条归属的依据、parent 边、commit 和路径，供错误诊断与测试使用，不向浏览器发送私有索引。
历史快照从该提交的源 `info.json`、`.meta.json` 和真实文件树构造，不执行旧提交中的任意脚本。

按已支持且有 fixture 的历史格式解释主文件选择和原图规则，并核对同期 release 元数据。
同期生成索引可以滞后，不能覆盖源树或创造身份；无法解释的格式漂移作为明确构建错误处理。
`.meta.json.sha256` 可能随 CI 滞后，不能拿它替代实际原文件字节验证。

使用 NUL 分隔 Git 输出和批量对象读取；缓存相同 tree/blob 的解析，仅为受影响稿件生成状态。
不逐提交 checkout，不为普通 Git 文件复制一份网站二进制历史，不依赖本机 locale 决定主文件。

## 2. merge 与时间线语义

### 2.1 比较对象

按用户澄清，公开历史投影 `S(commit, subId)` 仅为主存档原文件的 `{sha256, size}` 或无文件状态。
仅比较原始字节及文件有无，不将路径、文件名、名称、作者、标签、描述或预览变更计作文件版本。
纯移动、改名及 ZIP/RAR 扩展名变化在原始字节不变时不产生记录；移动同时修改内容则保留。
路径及身份连续性仍供识别和下载解析使用，不能因为过滤公开记录而删除私有路径增量。
排除 Git/OSTLTM01 存储编码差异；无主文件的稿件允许空历史，首次附加文件才记录首次收录。

| 提交类型                            | 记录规则                                    | 比较基线                    |
| ----------------------------------- | ------------------------------------------- | --------------------------- |
| 根提交                              | 存在主存档文件才记录首次收录                | 无文件状态                  |
| 单 parent                           | 投影变化才生成记录，包括删除、恢复和 revert | 唯一 parent                 |
| 多 parent，结果等于任一 parent      | 不额外生成 merge 变更记录                   | 保留已展示的祖先记录        |
| 多 parent，结果与所有 parent 均不同 | 生成一条明确标为“合并结果”的记录            | 第一 parent，标明其完整提交 |

merge 相等性只比较主存档原始字节和有无；即使合并后的目录或元数据不同，只要文件等于任一 parent 就不新增记录。
“合并结果”表示文件不同于全部直接 parents，不声称发生过冲突或人工解决。
摘要是“相对第一 parent 的最终差异”，不是“只在 merge 中新写的行”。
即使结果等于某个更早祖先，只要不同于全部直接 parents，也保留该 merge 结果。
同一规则适用于 octopus merge；不重跑 merge 算法、不依赖可重现当时的工作区冲突过程。

### 2.2 不重不漏和展示顺序

- 使用整个可达 DAG，不使用 first-parent-only 历史；侧分支已合入的实际提交也可以出现。
- 每个 `(subId, commit)` 最多一条记录，merge 不复制祖先记录；不按内容哈希全局去重。
  因而 revert、重新应用和不同分支的真实独立修改仍各有提交记录。
- 一次提交改两篇稿件，两篇各有独立摘要；与稿件无关的提交不进入其时间线。
- 采用 descendant-before-ancestor 的逆拓扑展示；可并列节点按 committer 时间降序、完整提交 ID 升序打破平局。
  时间偏移不能让祖先排到后代之前。显示 committer 时间并明确这是提交时间，不是上线时间。
- 普通提交的 diff 链接指向实际 parent 与 commit 的比较；merge 记录明确链接第一 parent 与 merge 的比较。
  根提交链接自身提交页。保留 parent IDs，链接在固定 GitHub 仓库上构造。
- 该 UI 表示可达的修改历史，不是“何时合入主分支”或“何时部署”的发布审计。

### 2.3 下载与历史行解耦

所有下载都解析指定提交的最终树，而不是摘要的 parent、merge base 或 diff patch。
merge 结果等于某个 parent 时虽不重复显示历史行，合法 `id + mergeRev` 仍能下载 merge 树中的文件。
其他没有用户可见改动的可达提交同理。用 tree/snapshot 引用复用数据，避免展开完整的 ID × commit 笛卡尔积。

旧路径、旧扩展名和当时选中的主文件均由历史快照决定；删除提交或未附主文件的提交不提供下载。
已有 `rev + path` 仍按原契约解析，不扩大成任意仓库文件下载接口。

## 3. 构建失败隔离与发布

### 3.1 默认策略：候选构建严格失败，线上上一版继续服务

这不是“坏一篇就跳过一篇”的降级发布。
一个当前稿件的必要历史歧义、缺失 parent/object、损坏原文件或 manifest 不一致，阻止本次候选发布。
不能为使门户新版本上线而静默禁用历史、缓存上一版历史与本版目录混用，或将失败显示为没有历史。
若以后需要允许不完整历史上线，必须修改并重新审查规格。

| 失败阶段                                 | 处理与隔离边界                                                |
| ---------------------------------------- | ------------------------------------------------------------- |
| 内容提交、Go 工具、Git 完整性预检        | 非零退出，尚不更新历史生成文件；不切换用户 checkout           |
| 身份解析、parent 投影、原文件恢复        | 丢弃本次 staging，不切换完整代际描述文件；不发布单稿件半成品  |
| 历史资产复制、私有索引打包或最终关联校验 | 候选构建失败，不部署其目录或函数                              |
| 本地磁盘写失败、进程中断                 | 旧完整历史代际仍可识别；无成功标记的 staging 不可供预览或发布 |
| 已部署页面历史请求失败                   | 历史区域显示错误和重试；现有详情与最新下载继续可用            |
| 运行时历史索引损坏或代际不匹配           | 历史下载返回 503，不伪装成 404，也不回退到最新文件            |
| 请求确实无对应稿件、版本或文件           | 返回规格定义的 404；非法参数返回 400                          |

最新下载分支不新增对历史私有索引的顶层加载依赖，避免历史加载失败使整个下载函数初始化失败。
HEAD 的历史错误响应同样不返回响应体。浏览器中 404/损坏历史 JSON 是加载失败，不能当作合法空历史。

### 3.2 staging、代际与一致性校验

1. 为构建锁定 `R`、历史 schema 和解析策略版本；只允许一个 writer 更新工作区的活动历史描述文件。
   完整 Git parent/object 校验失败即停止，不能将 shallow 边界当成根提交。
2. 在独立构建工作区准备内容和原始 litematic 下载，再在唯一 staging 目录生成历史。
   不在用户 `content` 中执行会改写文件的 prepare，不更改其 filters 或 index。
3. 由不含 `generation` 自引用字段的规范化 payload 计算代际 `G`，再填充 envelope；
   公有历史为 `/archive/data/history/<G>/<subId>.json`，
   envelope 包含 `version`、`revision`、`generation`、`subId` 和 `entries`。
   构建同一输入应得到相同 `G`，不能将随机目录名或构建时间写入内容标识。
4. 私有下载索引只打包到 Node 函数。最小客户端描述文件只含 schema、`R`、`G`，不含所有历史和文件映射。
   路径元数据和父图仍可按需在私有侧使用。原始字节资产沿用既有按哈希复用机制。
5. 先完成并验证不可变代际目录，再在同一文件系统内 rename 完整目录；活动代际描述文件最后替换。
   同目录同代际已存在时验证内容一致，不覆盖不一致文件。失败不能留下指向未完成代际的活动描述文件。
6. 最终发布校验要求 catalog、function index、下载 manifest 和历史描述文件的 `R` 一致，
   所有当前稿件均有完整历史，公私索引的 `G` 一致，所有下载引用可解析且 litematic 原文件校验通过。
   校验 public 文件中没有私有索引、Git 数据库、native tools 或构建缓存。
7. 每次候选输出只收录本次引用的完整代际，不能从旧 `dist` 顺手复制残留 manifest。
   多个候选可独立计算；共享内容寻址对象只复用验证过的内容，不能共用可变 staging。

目录 rename 和最后切描述文件只保证历史代际的本地激活边界，不声称多个源码 JSON 或整个 `dist` 具备事务。
整个网站的线上切换依赖部署平台的完整候选发布；`pnpm run build` 单独运行可能留下失败的本地 `dist`，
它不得作为成功产物预览、打包或部署。需要保留已运行的本地预览时，在独立工作区构建候选。

### 3.3 缓存、旧页面与回滚

历史 URL 中的 `G` 是内容代际标识，完成后不可变；浏览器核对请求的 ID、`R`、`G` 后才展示数据。
关闭、切稿件和重新请求均隔离晚到响应，失败不污染成功缓存。

本计划不承诺跨部署无限保留旧代际 URL。旧打开页面遇到代际资产失效时提示刷新或重试，
不得自动将旧页面的稿件元数据与新代际历史拼接。
回滚使用上一完整部署，包括其函数、目录、历史、manifest 和原文件资产；不单独回退一个 JSON。
不删除正在服务的部署或用户已有产物。临时 fixture 工作区测试后清理；线上清理与保留期另需授权。

### 3.4 代际 G 的精确输入边界

`G` 使用 Node 标准库的 SHA-256，属于内容寻址，不自定义密码算法。
先生成不含 `generation` 及代际 URL 前缀的逻辑 payload，再生成以下根输入：

- 固定域标识 `openst/archive-history/v1`、仓库身份 `OpenST-mc/archive` 和精确内容提交 `R`。
- 历史 schema、身份解析、merge、主文件选择及规范化规则的显式语义版本。
- 全部公有历史 payload 和私有下载/可达性索引的清单：
  每项含 `kind`、逻辑相对路径、规范化未压缩字节的 SHA-256 和字节数。
  清单按 `kind`、UTF-8 路径字节序排序，不使用 locale。
- 索引引用的原文件描述必须含精确 revision/path、原文件 SHA-256 和长度。
  源预览标识、提交时间/说明、公开 contributor、身份依据与下载映射都是逻辑内容，不能从 payload 中剔除。
  大二进制通过已校验的字节标识引用，不为计算 G 再复制或重复解码。

根输入和各 payload 使用固定 schema 字段次序、固定数组顺序和 UTF-8 无 BOM 的紧凑 JSON；
无结尾换行，数字只允许安全整数。映射先转成有序条目，标签按集合语义排序。
不自动 NFC/NFD 归一化 Git 文件名，不改写描述换行。用 golden 字节 fixture 固定序列化规则。
计算 G 后才填入 envelope 的 `generation`，并将逻辑引用渲染成带 G 的 URL，避免哈希自引用。

不纳入 G：staging/工作区绝对路径、构建时间、耗时/RSS/体积报告、日志、诊断证据原文、
gzip/Brotli 压缩结果、JSON 外部打包形式、部署 ID/域名、下载统计、网络速度和无关 UI 源码。
Node/Git/Go 版本写入测量报告；若其变化改变逻辑 payload，则清单自然改变，
若改变解释契约则必须提升对应语义版本，不能仅以“工具升级”绕过缓存失效。

G 是“固定提交及解释规则的历史产物代际”，不是仅由用户可见改动决定的版本号。
因此即使某提交只改生成物，`R` 改变仍会改变 G；旧原文件和未改 payload 的解析结果仍可复用。
不要求两个不同提交拥有相同 G，也不将 Git 存储压缩形式作为额外哈希输入。

构建缓存另使用 `R`、语义版本、生成器及相关源码摘要、解码器版本和原文件 manifest 摘要作为 key；
它不能只靠 G 或 Git HEAD 命中，也不能因无关 UI 改动使全部逻辑缓存失效。
命中后仍验证必需 Git 对象、完整清单及文件校验，重跑预算检查；缓存不跳过失败策略。
相同 G 下产生不同最终 JSON 字节视为规范化或完整性错误，阻止发布。

## 4. 共享接口与依赖顺序

- 公有类型和运行时解析放在 `src/lib/contracts/archive-history.ts`，字段使用 lowerCamelCase。
- 历史记录至少包含 `revision`、`parents`、`baselineRevision`、`committedAt`、`subject`、
  `kind`、`identityBasis`、`changes` 及可空的 `download`。Git contributor 与稿件 author 分开，不公开邮箱。
- 私有历史查询输出明确区分 `found`、`absent` 和 `invalidGeneration`；
  原始 litematic 下载继续调用现有原文件解析器。Node 函数不能要求运行 TypeScript 或 Go。
- `id + rev` 使用当前稳定 ID 解析器；只允许现有唯一 alias 解析到已知 ID，不新增猜测 alias 的规则。
- 依赖：来源预检 → 身份与 parent 约束 → 投影及 merge 事件 → staging 生成 → 静态发布校验。
  生成器接入前先完成 Task 2A 的成本门和 Task 2B 的 G 边界；
  下载 API 和详情 UI 在代际契约及生成器稳定后可独立实现，最后汇合做真实页面、HTTP 和部署体积验证。
  文件所有权和接口先固定；默认按 `tasks/todo.md` 顺序推进，不为小任务创建额外并行工作区。

## 5. 验证策略与检查点

所有单元历史图由小型临时 Git 仓库真实创建，固定提交时间，不依赖现网内容或测试执行顺序。
新增 `test/history.config.ts` 仅选择隔离的 history fixtures 及任务列出的无归档准备依赖的静态契约测试，
避免根 globalSetup 的真实全量准备；不修改根测试配置、已有 setup 或既有质量门，
新测试仍须能在正常根配置下运行。
API fixture 使用真实处理器和本地 HTTP 服务，测试目录内生成经校验的私有索引；不替换工作区正式索引。

阶段检查点见 `tasks/todo.md`。最终覆盖：

- 重名目录、移动、无 ID 历史、复制、重复 ID、断续恢复、不同 ID 重用路径、歧义和损坏元数据。
- 普通 merge、快进、组合结果、冲突解决结果、结果等于非第一 parent、octopus、revert 和时间偏移。
- shallow/missing parent、解码失败、任意生成步骤失败、descriptor 切换前中断、两个候选和旧目录残留。
- HTTP 字节、历史文件名、Unicode/空格、文件类型替换、元数据提交、merge 快照、GET/HEAD 和错误体。
- 实际详情页的独立历史、late response、错误重试、键盘、移动端，以及已有 deep-link/download 回归。

纯 fixture 测试逐片以秒级运行；最后将受影响代码与调用方测试合并运行一次。
不在每次纯函数测试前全量恢复真实归档，不跑整个 suite 或无关性能基准。
实际工具兼容性及页面验证在隔离工作区、精确内容提交上完成；拿不到该提交或工具时如实记录阻塞，
不得伪造 manifest、降低验证，或把 fixture 成功写成真实归档验收通过。

## 6. 构建性能与部署体积验收

### 6.1 预算性质及测量环境

以下是首次实施的拟定硬门槛，不是现有成绩，也不是对任意无限增长仓库的恒定耗时承诺。
本轮只读观察：内容 `5319ab35c09f23a9b4cd60ad88ebf6a911a527c6` 有 38 个可达提交、
3 个 merge 和 94 个 `.meta.json` 文件；这不是工具兼容性或性能验收，也不固定将来的内容数量。

基准环境固定为 Linux、2 vCPU、4 GiB 内存、本地 SSD、一个候选构建；
报告 OS、CPU、Node/Git/Go 版本和执行命令。其他机器的结果单独标注，不能直接冒充参考环境通过。
冷缓存指清空本特性的应用缓存，不声称清空 OS page cache；暖缓存使用同一个已校验输入。
fixture 仓库预先创建，创建耗时单独报告，不计入下表的生成时间。

计时从 Git 对象完整性检查开始，包含全 DAG 读取、身份约束、投影、原文件描述关联、
序列化、G 计算、历史文件校验和历史代际激活。
clone/fetch、工具安装和已有 Go 原文件准备分别报告，不混入历史核心耗时，也不能藏掉新增重复解码。
同一原文件准备结果必须复用；新增历史逻辑不能再次解码同一个 litematic Git blob。

### 6.2 必须达到的门槛

MiB 表示 1,048,576 字节，KiB 表示 1,024 字节；函数总包 MB 使用十进制字节。
微型负载 A：64 个提交、128 篇稿件、8 个 merge、256 次稿件状态变更，元数据总量不超过 2 MiB。
负载 B 将这些维度全部翻倍，使用相同内容分布与合并形状；不能只翻倍未被访问的空提交。
两者均包含移动、无 ID 推定、删除恢复和真实主文件变更，预备原文件资产使用小型合法 fixture。

| 项目                      | 验收门槛                                            | 判定口径                                                                         |
| ------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------- |
| 负载 A 冷缓存生成         | 不超过 3 秒                                         | 3 次的中位数；任一次超过门槛两倍同样失败                                         |
| 负载 B 冷缓存生成         | 不超过 6 秒，且不超过 A 的 3 倍加 250 毫秒          | 同机器交错运行 A/B 各 3 次；保留全部样本                                         |
| 验收提交 R 的真实历史生成 | 冷缓存不超过 10 秒，暖缓存不超过 3 秒               | 最后各运行一次；明确 R 和完整负载维度                                            |
| 历史生成内存              | 进程组峰值不超过 512 MiB                            | 参考 Linux 隔离 cgroup 的 memory.peak；包含 Git 子进程，不包含已结束的原文件准备 |
| 私有历史数据总量          | 不超过 8 MiB 未压缩                                 | 包含图、查找表及分片；部署到多个函数时按各包副本累计                             |
| 单次冷历史查询读取量      | 不超过 512 KiB 未压缩                               | 汇总本次查询新读的根索引、图和分片，不只统计最终命中的分片                       |
| 特性引入的函数包净增量    | 所有受影响函数合计不超过 12 MiB 未压缩              | 同一 builder、依赖锁文件、运行时及内容 R，对比基准与候选实际追踪产物             |
| 单个受影响函数总包        | 不超过 200,000,000 字节，且不超过适用平台上限的 80% | 包含该函数全部代码、依赖、数据和适用层，取较严者                                 |

内存的进程组峰值必须来自可观察的隔离组；只有 Node 自身 RSS 或采样下界时记为未验收，
不能写“峰值通过”。测试 fixture 运行的 Vitest/浏览器进程不放进被测生成器组。

函数预算保留平台余量，不采用 Large Functions Beta 扩大限额。
当前官方 Node 函数标准上限为未压缩 250 MB，见
[Vercel Functions Limits](https://vercel.com/docs/functions/limitations#bundle-size-limits)。
最终仍读取该项目实际适用限额，不把 gzip 大小、源 JSON 大小或 `dist/client` 大小当成函数总包。
旧原文件静态资产不算私有索引，但必须另报静态资产总量及新增量，不能移动到函数包中规避分类。

### 6.3 防止全 DAG 与私有索引退化

- 图、树和变更按批处理；记录 V、E、稿件数、不同 blob/tree 数、实际变更数及实际投影数。
  核心运行的 Git 子进程启动不超过 12 次，不能按每提交或每稿件启动一个 Git。
- 同一 `(blob, schema profile)` 至多解析一次；已准备的原文件不得因遍历不同提交而重复解码。
  输出事件去重遵循原 merge 语义，不以减少事件数来获得更好指标。
- 不存储 ID × commit 的完整展开表；使用 parent 图、唯一 tree/snapshot 和变更引用。
  A/B 负载的私有索引未压缩字节数也必须满足 B 不超过 A 的 3 倍加 4 KiB。
- 根索引与小型数据优先使用单份规范化结构；只有单次读取预算确有需要时才分片。
  查询可以按稳定 ID 和提交定位，不允许为一次下载扫描或解析整个大索引。
  历史模块在最新下载分支增加的历史数据读取量为零。
- 以实际函数 trace 检查动态 import/readFile：不得把整个缓存目录、Git 历史、原文件、
  所有公有历史 JSON 或完整诊断报告意外追踪进函数。浏览器只拿最小 R/G 描述文件和打开的稿件历史。
  若 builder 内联私有 JSON，仍按每个函数实际携带的数据副本计入预算；
  找不到独立 JSON 文件不代表数据体积为零，无法从产物/trace 建立副本清单时记为未验收。

这些约束抑制重复工作，不声称任意 rename 匹配或约束传播的最坏情况都能保证线性。
对抗性多候选仍应按身份歧义失败，而非启动无界候选两两比较。

### 6.4 验收执行与超限处理

实现 `scripts/measure-history.ts` 生成带 schema 的测量报告，
`data/archive-history-budgets.json` 保存经批准的预算，`scripts/check-history-budgets.ts` 独立判定。
实现之前本节是预算依据；实现后的数值配置必须与本节一致，未经用户审查不得提高或删除门槛。
报告不纳入 G，预算配置也不改变历史内容；更严格预算必须对缓存命中重新判定。

入口已实现。以下生成命令在隔离 Linux 容器内以 Node 为 PID 1 执行；
容器固定 2 CPU、4 GiB，`/archive` 是完整的锁定来源，`/project` 是候选工作区。
`--cgroup-self true` 观测只读 cgroup v2 生命周期峰值，包含 reporter、准备和先前样本，
作为进程组内存的保守上界，不要求可写宿主 cgroup，也不以主进程 RSS 代替。

```sh
node scripts/measure-history.ts --profile micro --samples 3 \
  --output .cache/archive-history/micro-metrics.json \
  --cgroup-self true --storage local-ssd --isolated-candidate true
node scripts/measure-history.ts --profile real --samples 1 \
  --source /archive --revision 320382e08ee11fdee3d88142a30bd41a3674037d \
  --originals /archive/.cache/litematic/downloads/manifest.json \
  --output .cache/archive-history/real-metrics.json \
  --cgroup-self true --storage local-ssd --isolated-candidate true
node scripts/check-history-budgets.ts --metrics .cache/archive-history/micro-metrics.json --require micro
node scripts/check-history-budgets.ts --metrics .cache/archive-history/real-metrics.json --require real
node scripts/measure-history.ts --profile queries \
  --candidate /project --source /archive --query-driver /project/scripts/history-query-driver.ts \
  --output .cache/archive-history/query-metrics.json \
  --cgroup-self true --storage local-ssd --isolated-candidate true
node scripts/check-history-budgets.ts --metrics .cache/archive-history/query-metrics.json --require queries
node scripts/check-history-budgets.ts --functions .vercel/output/functions \
  --baseline .cache/archive-history/baseline-functions --require deployment
```

real profile 在已捕获的隔离工作区输入 R 上执行冷/暖各一次；不能默认读取或改写用户 checkout。
queries profile 使用真实 Node 处理器，记录冷请求的全部新增历史私有文件读取，
分别覆盖首次记录、最深祖先、merge、元数据提交、缺失版本及 latest 分支。
调用前重启进程并清空模块/查询缓存，不能把暖请求的少量读取声称为冷查询成本。
度量缺失、schema 不合法、负载不符和配置超限都非零退出，不允许仅打印 warning。
若参考内存观测条件不可用，记录缺项，不能以其他 profile 的成功替代全部验收。

部署体积必须在实际 Vercel Node tracing/bundling 完成后检查；
单独的 `scripts/check-build.ts` 运行早于函数打包，不能独自证明部署预算。
使用固定版本官方 builder 的本地构建输出，基准与候选只构建受影响函数，不重复构建完整门户。
无法取得实际函数产物或一致基准时记为部署体积未验收；不为测量擅自创建 preview/production 部署。

普通切片只跑 A/B 小型负载；真实输入冷/暖和实际函数打包在所有相关编辑完成后各做一次。
任一超限先定位图遍历、对象解析、重复恢复、缓存或 tracing 的成本，再做不改变语义的修正。
不得改成 first-parent、裁剪旧历史、略过原文件验证、压缩后按压缩字节判定、引入远端运行时数据库，
或扩大阈值来通过。确需改变预算或架构，必须说明实测值、负载及原因并重新取得批准。

## 7. 实施与验收结论

功能、身份迁移规则及数值预算均已获批并完成实现。
正确性、实际页面、参考环境成本和固定官方 builder 产物的证据见 `tasks/todo.md`。
未降低预算或既有质量门；没有新增生产存储或运行时依赖。
后续发布仍须另行授权；本次验收不包含部署、推送或更换用户 checkout。
