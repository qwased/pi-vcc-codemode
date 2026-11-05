# pi-vcc-codemode 0.1.6 兼容升级方案：多轮压缩下的意图保留、Session Goal 时间线与深会话预算阶梯

- 日期：2026-11-06。
- 状态：**已实施（0.1.6）**，实施记录见 [patches/0.1.6-intent-and-goal-timeline.md](../patches/0.1.6-intent-and-goal-timeline.md)。§9 的 5 项按本文执行；§4.7 的阶段名 R3 是笔误，按 §3 根因表用 R4（标记文本）。
- 代码基线：tag `v0.1.5`（HEAD `68145e7`），package 版本 `0.1.5`。
- 依据：[0.1.5 使用感受与 0.2.0 方向](../reviews/CODEMODE_0.1.5_EXPERIENCE_AND_0.2.0_DIRECTION.md) §11/§13、[0.1.5 升级计划](CODEMODE_0.1.5_UPGRADE_PLAN.md)。后者 §3.3 第 4 条把"Session Goal 全历史重建"明确列为**后续独立设计**，并要求解决来源对应、范围变更、edited checkpoint 与旧 header 继承；本文件就是该后续设计。
- 数据边界：只用本机真实会话做只读重放，**只记录聚合计数与长度**；不含会话正文、会话文件名或绝对路径。研究脚本与中间产物留在 git-ignored 的 `research/`，不进入仓库与 npm 包。
- 方法：真实会话按"每次压缩时点"重放生产 seam（`buildBriefHistory` → `briefBudgetChars` → `compileRankedWithDetail`）；合成链用于确定性复现；候选修复只在 `research/proto-016/` 的源码副本上验证，`src/` 未改动（`md5sum` 与备份一致，`git status` 干净）。

## 0. 结论摘要

1. **用户反馈可复现，但不是字面上的"归零"。** 26 次真实 codemode 压缩里，带 `// goal:` 的工具行保留率从第 1 次的 **26.1%** 衰减到第 5 次的 **7.7%**；合并口径 **361/2,103 = 17.2%**；单次最差 **17/373 = 4.6%**（该次正文只剩 17/374 条工具行，助手文本 1,017 字符）。读者看到的确实是"几乎只有助手旁白"。
2. **主因不是"助手偷走了工具配额"，而是剩余配额的借用顺序。** 初始 40/30/30 固定，工具行只拿到 30% 的初选份额；未用满的配额按 **user → assistant → tool** 的顺序借出，而助手是几乎永远"未满"的角色。基线实测：正文 90,678 字符中工具行只占 **30,721（33.9%）**、省略标记 1,546；按 counts 口径助手文本保留 31,830 字符（最大的文本角色）、用户文本 19,217。把顺序改为 **user → tool → assistant**（40/30/30、折叠、重试、上限全部不变）后：工具行 **399 → 580（+45%）**、意图保留率 **17.2% → 24.3%**、助手文本 **31,830 → 18,677（−41%）**、正文总占用基本不变（90,678 → 90,878）。
3. **两个"更语义"的候选被实测否决。** 单独给意图行开通道：17.3%（+0.6pp）；给上次摘要引用过的行开携带通道：17.4%（+0.5pp）。意图行的瓶颈是**总量**，通道只能保护极少数最新行。
4. **85% 的真实摘要带着不可执行的恢复指令。** 26 次压缩中 **22 次**正文含 `scan saved history #a..#b`，而 `scan` 必须带 query，按范围读原文的调用是 `range:[a,b]`（precedence 见 `src/core/recall-request.ts:201`）。0.1.6 把标记改为 `recall range:[a, b]`，并给工具省略标记加"其中 N 条带意图"。
5. **Session Goal 是"累积 + 尾部截断"，不是重建。** 新路径 header 只在本轮新消息上做 `extractGoals`，再与上一份摘要行并集后 `slice(-8)`，从**头部**丢弃；旧路径 `mergeHeaderSection` 同样 `slice(-CAP)`（`src/core/summarize.ts:162`）。当前代码重放 8 条 legacy 多轮会话只到 8 行、未丢首行，但合成输入（每次压缩新增 3 行目标）在**第 3 次压缩**就静默丢掉最初目标行；历史落库记录里也出现过（早于当前版本）。
6. **Session Goal 方案：** 新路径改为**从有效历史重建的位置时间线**——原始目标 4 行 + 最新用户发言 2 行 + 每行 `(#N)` 引用 + 被截断时的显式标记；不再合并上一份的 Session Goal。实测：带引用 **0/26 → 23/26**、末行引用正是最新用户条目 **0/26 → 20/26**、"未展示"标记 **0/26 → 7/26**、header 中位 **504 → 480** 字符（省下的 header 额度回到正文）。
7. **兼容代价可审阅。** 242 条 allocator golden：只改借用顺序影响 **12** 条，只改标记文本影响 **50** 条，两者合计 **58** 条；意图计数不新增任何 golden 记录。沿用 0.1.5 的做法：新增 `allocator-golden-0.1.6.json` 差异清单 + 集合相等测试，原始 fixture 与生成器不动。
8. **明确不做：** 删除语义章节（0.2.0）、意图/携带通道（已否决）、`#N@fp`（本轮没有收益证据）、语言检测与范围变更推断（真实语料 0/74 命中）。
9. **预算阶梯：新增，取温和档。** 5 次深会话压缩（>200K token）在固定 2,000 上限下只剩 98 条工具行、意图 98/1,007（9.7%）；"每多 100K 加 250 token、封顶 3,000"后为 131 条 / 131/1,007（+34% 行、13.0%），额外正文 5,632 字符（单次最多 +1,702），按 3 chars/token 与压缩后轮数摊销约 +7.6K token（约为 410K 窗口的 1.9%）。§12.3 的 4,000/0.005 变体可达 172 条（+75%、17.1%），但额外正文 10,798 字符、摊销约 +15K token；**放大档留作 0.1.7 的现场复核触发项**。

## 1. 样本与方法

| 项 | 实测 |
|---|---|
| 本机会话文件 | 123 |
| 含 pi-vcc 压缩记录 | 35 个会话 / **74** 条压缩记录 |
| 多轮压缩会话（≥2 次） | 14 |
| codemode 会话 | 13 个会话 / **26** 次压缩走新路径 |
| legacy 多轮压缩会话（无 codemode） | 8 |
| `details.version` | 2：70 条；缺失：4 条 |

重放口径（每次压缩独立重放，不用落库摘要的可见性当证据）：

1. 分支路径取到该 compaction 节点为止，`firstKeptEntryId` 用该记录自己的值；
2. 有效历史 = `buildBriefHistory`（context edits 走 host 投影）；
3. 预算 = `briefBudgetChars(normalize(有效历史).length, calibrateCharsPerToken(...))`；
4. 本轮新消息 = 上一条 compaction 之后的条目；
5. `previousSummary` = 上一条压缩的落库摘要；
6. 记录 `detail.counts` / `detail.metrics`（生产 seam 的真实口径）与正文行分类计数。

复现脚本（`research/`，git-ignored，只输出计数）：`replay-016.ts`（落库摘要的 goal 漂移）、`probe-goal-016.ts`（新窗口 goal 提取）、`cmp-016.ts`（基线/变体对照）、`synth-016.ts`（合成压缩链）、`golden-016.ts`（golden 差异清单规模）、`probe-legacy-goal.ts`（旧路径重放）、`probe-goalcap.ts`（cap 合成复现）、`inv-016.ts`（预算/注记/围栏不变量）、`ctx-016.ts`（上下文规模分布）、`ladder-016.ts`（阶梯预算的收益与摊销）。

## 2. 测量结果

### 2.1 意图保留率随压缩次数衰减（26 次真实 codemode 压缩）

| 压缩序号 | n | 带 goal 行保留率 | codemode 行/次 | 助手文本保留 chars/次 |
|---|---|---|---|---|
| 1 | 13 | 26.1% | 20.2 | 1,009 |
| 2 | 6 | **9.1%** | 11.3 | 1,358 |
| 3 | 3 | 11.8% | 12.0 | 1,934 |
| 4 | 2 | 10.1% | 9.0 | 1,440 |
| 5 | 2 | **7.7%** | 7.5 | 943 |
| 合计 | 26 | **17.2%**（361/2,103） | 15.3 | 1,224（31,830） |

极差案例（同一会话内，按压缩顺序）：

- 第 2 次压缩：意图行 17/373、工具行 17/374；助手文本 1,017 字符。
- 5 轮压缩会话：codemode 行 10 → 4 → 9 → 7 → 6，工具省略数 0 → 30 → 65 → 114 → 175；助手文本从 0 增至 2,473 字符（第 3 次）。
- 该会话助手文本 2,473 字符时工具行只有 9 条：助手吃掉了 user 未用满的部分（见 2.2）。

### 2.2 预算去哪了：角色占比与借用顺序

基线（26 次，同一口径）：正文 90,678 字符 = 工具行 30,721（**33.9%**，按渲染行正则）+ 省略标记 1,546 + 其余文本/结构。按 counts 口径，助手文本保留 **31,830 字符**（最大的文本角色），用户文本 19,217。

在**同一预算、同一 40/30/30 初选份额、同一重试/超限处理**下只改"剩余额度借给谁"：

| 变体 | 意图保留率 | 工具行 | 助手文本 chars | 工具行 chars |
|---|---|---|---|---|
| 基线 user→assistant→tool | 17.2% | 399 | 31,830 | 30,721 |
| 意图通道（最新 goal 行 20% 工具配额） | 17.3% | 402 | 31,958 | — |
| 携带通道（上次摘要引用过的行） | 17.4% | 404 | 31,760 | — |
| 初选份额 40/25/35 | 19.3% | 449 | 28,143 | 34,528 |
| 初选份额 40/20/40 | 21.5% | 503 | 24,900 | 38,508 |
| 助手借用上限 = 自身配额 25% | 22.6% | 536 | 21,494 | 40,856 |
| **借用顺序 user→tool→assistant** | **24.3%** | **580** | **18,677** | **44,246** |

借用顺序变体的分轮次表现（与 2.1 同口径）：

| 压缩序号 | 意图保留率 | codemode 行/次 | 助手文本 chars/次 |
|---|---|---|---|
| 1 | 32.5% | 25.0 | 702 |
| 2 | 14.9% | 19.3 | 783 |
| 3 | 24.5% | 24.7 | 884 |
| 4 | 21.1% | 18.5 | 623 |
| 5 | 15.4% | 14.0 | 544 |

读法：**借用顺序是唯一同时改善三件事的单点改动**——工具行更多、意图保留更高、助手旁白更少，而总字符基本不变；代价是助手正文深度（见 §6.1）。

### 2.3 省略标记：22/26 不可执行

| 指标 | 26 次压缩 |
|---|---|
| 含 `scan saved history #a..#b` 的摘要 | **22** |
| 该文本可被 `vcc_recall` 原样执行 | 否（`scan` 需要 query） |
| 工具省略标记数/次 | 1.0（中位 1） |
| 标记消耗字符/次 | 59 |

标记是"丢了多少、去哪找"的唯一接口；不可执行等于把恢复成本推给读者。

### 2.4 Session Goal

**(a) 新路径（26 次 codemode 压缩）**

| 指标 | 基线 | 时间线方案（原型） |
|---|---|---|
| 目标行带 `(#N)` | 0/26 | **23/26** |
| 末行引用 = 最新用户条目 | 0/26 | **20/26** |
| 显式"未展示"标记 | 0/26 | **7/26** |
| 目标行数中位 | 3 | 2 |
| header 字符中位 | 504 | 480 |
| header 合计（26 次） | 11,988 | 11,717 |

**(b) legacy 路径（8 条多轮压缩会话，当前代码重放）**

- 目标行数随压缩增长（最多到 8 行）；当前代码在这 8 条会话里没有丢首行，但**合成输入**（原始 1 行 + 每次压缩新增 3 行）在第 3 次压缩即丢掉原始目标行，且没有任何标记：

| 压缩序号 | 基线目标行 | 原始行在? | 标记 |
|---|---|---|---|
| 1 | 3 | 是 | 0 |
| 2 | 6 | 是 | 0 |
| 3 | 8 | **否** | 0 |
| 4 | 8 | **否** | 0 |

- 同一合成输入在 head+tail 方案下：第 3、4 次压缩保留原始行，并各渲染 1 条 `- (+N earlier goal lines not shown)`。
- 落库历史里（早于当前版本写入）确有 10 次压缩的会话在第 9/10 次把最初目标行挤出 8 行窗口。

**(c) 提取侧的真实命中率**

| 指标 | 74 条压缩 |
|---|---|
| 本轮窗口提取不到新 goal 行 | 11 |
| 其中有用户文本却提取不到 | 2 |
| 第 2 次及以后提取不到（分母 39） | 9（23%） |
| `[Scope change]` 命中（新窗口 / 落库） | 0 / 0 |

读法：`TASK_RE` / `SCOPE_CHANGE_RE` 是英文动词表；中文指令基本不触发"范围变更"，所以现行为是"每轮窗口的头几行被追加，攒满 8 行后从头部丢"，既不是目标，也不是变更。

## 3. 根因

| 编号 | 根因 | 位置 | 证据 |
|---|---|---|---|
| R1 | 剩余配额按 user → assistant → tool 借出；助手是几乎永远"未满"的角色，工具是唯一随历史无界增长的候选集，却最后认领 | `src/core/rank.ts:1050`（循环）、`:1066`（assistant）、`:1076`（tool） | §2.2：工具行只占正文 33.9%；顺序一变，工具行 +45% |
| R2 | 候选集 = 整个有效历史，逐次压缩单调增长；预算在上限饱和（`clamp(15×blocks, 1100, 2000)`） | `src/hooks/before-compact.ts:514` | 第 1→5 次压缩历史块数 164→335，预算已封顶 |
| R3 | 意图行只按 activity class + 近因排序，注解分被封顶（`Math.min(6, annotation)`） | `src/core/brief.ts:712`、`:723`、`:727` | 消融 goal 权重 4/12/30/60：输出 0 变化（封顶 6 与 4 的差仅 2 分） |
| R4 | 省略标记文本不可执行，且标记成本记在工具配额内 | `src/core/brief.ts:841`、`:858` | §2.3：22/26 |
| R5 | Session Goal 是"行并集 + 尾部截断"：新路径 `mergeHeaderParts`，旧路径 `mergeHeaderSection` 的 `slice(-CAP)` | `src/core/summarize.ts:136`、`:162`、`:322`、`:388` | §2.4：累积、静默丢首行、无引用 |

**关键区分**：R1 是"配额使用顺序"，不是"配额大小"。0.1.6 不改 40/30/30、不改斜率与下限、不改折叠/重试规则；阶梯（§4.5）只抬高深会话的天花板。

## 4. 0.1.6 设计

### 4.1 契约变化一览

| 项 | 0.1.5 | 0.1.6 | 兼容性 |
|---|---|---|---|
| 预算斜率与下限 | `15×blocks`，下限 1,100 token | 不变 | 完全兼容 |
| 预算上限（天花板） | 固定 2,000 token | **`min(3000, 2000 + 0.0025×max(0, ctx−200K))`**（§4.5） | 仅深会话输出变化，需新增预算测试 |
| 初始 40/30/30 | 不变 | 不变 | 完全兼容 |
| 剩余额度借用顺序 | user → assistant → tool | **user → tool → assistant** | 输出变化，进差异清单 |
| 省略标记文本 | `; scan saved history #a..#b` | **`; recall range:[a, b]`** | 接口变化，需更新测试 |
| 工具省略标记 | `* (N earlier tool-call entries omitted; …)` | **`* (N …, M with intent; …)`**（M>0 时） | 接口变化 |
| Session Goal（新路径） | 本轮窗口提取 + 与上份摘要并集 | **有效历史重建的时间线 + 引用 + 显式标记** | 输出变化，需更新测试 |
| Session Goal（旧路径） | `slice(-CAP)` 静默丢首行 | （可选）head+tail + 计数标记 | 唯一的非 codemode 变更，待决策 |
| counts 键与含义 | 冻结 | **不改**；只增 metrics | 兼容 |
| details.version | 2 | 2（只增 additive 字段） | 旧记录报 unknown |

### 4.2 P0-a：剩余额度先借给工具行（`src/core/rank.ts`）

改动只在 `allocateOnce` 的借用循环（`:1050`）：

    pass 循环内顺序改为：
      1. user（未满）
      2. tool（未满）      ← 上移
      3. assistant（未满） ← 下移

不变：每轮重算 `unused`、实际成本核算、8 次累计超额重试、`reserve` 通道（错误 20% / 直连 20%）与收缩顺序。

理由（写进注释）：工具候选集随历史单调增长，文本角色受轮次约束；把"无界集合"排在"有界集合"之后，会让每次压缩都重排并丢掉旧意图。

新增 additive metrics（不新开 counts 键）：`quotaToolInitialChars`、`quotaToolFinalChars`、`quotaAssistantFinalChars`、`quotaUserFinalChars`。审计据此直接核对"借了多少、给谁"。

### 4.3 P0-b：可执行标记与意图计数（`src/core/brief.ts`）

- `scanSuffix`（`:841`）→ `; recall range:[${min}, ${max}]`（文本与工具标记共用）。
- `formatToolOmissionMarker`（`:858`）增加可选 `intentCount`：`* (12 earlier tool-call entries omitted, 5 with intent; recall range:[3, 47])`；`renderToolOmissionMarker` 与 `rank.ts` 的增量标记各自传入 `hint?.goal` 计数。
- 接口测试：把渲染出的每条标记原样交给 `parseToolRequest`，必须解析为 `{ kind: "range", range: [a, b] }`（不得落入 `invalid`，也不得退化成无 query 的 `scan`）。
- 语义边界不变：计数只说明"被省略的行里有多少带 `// goal:`"，不表示成功、完成或当前状态。
- 调用面：不可执行的 `scan saved history` **只出现在新路径**（`src/core/brief.ts:842`）；旧路径的 `omissionMarker`（`:470`）本来就写 `recall range:[a, b]`。因此 P0-b 不改旧路径文本，不新增非 codemode 变更。

### 4.4 P1：Session Goal 时间线（新路径：`src/extract/goals.ts` + `src/core/build-sections.ts` + `src/core/summarize.ts`）

**契约**：`[Session Goal]` 在 codemode 新路径上**每次压缩从有效历史重建**，不合并上一份摘要；内容是位置性的（第一条用户块的头 4 行 + 最新用户块的 2 行），不是关键词推断。

渲染形状：

    [Session Goal]
    - <原始目标行 1> (#2)
    - <原始目标行 2> (#2)
    - <最新用户发言行> (#214)
    - (+5 earlier goal lines not shown; recall range:[2, 214])

规则：

1. **head**：有效历史中第一条含实质行的 user 块，取前 4 行（`MAX_GOAL_CHARS=200`、模板截断、`isSubstantiveGoal` 沿用）。
2. **tail**：有效历史中最后一条含实质行的 user 块（若与 head 不同），取前 2 行。**位置式，语言无关**——这正是中文会话"目标冻结"的修复点。
3. **引用**：每条渲染 `(#sourceIndex)`；单条用 `read #N`，范围用 `recall range:[a, b]`。
4. **省略标记**：head/tail 被截断时追加 `- (+N earlier goal lines not shown; recall range:[a, b])`；标记行不参与合并（本来也不再合并）。
5. **不做范围变更推断**：新路径不再调用 `SCOPE_CHANGE_RE`（真实语料 0/74 命中）；`extractGoals` 原函数保留给旧路径，行为不变。
6. **edited checkpoint**：`hasContextEdits` 时 header 本就用有效历史，时间线与之一致；`limitedReason` 的注记不变。
7. **header 20% 上限**：`trimHeaderToBudget`（`src/core/format.ts:129`）从末尾丢行，所以时间线的 tail 最先受影响。本机 26 次压缩未出现 Session Goal 被裁（0/26），文档与 details 必须写明这条边界，不得宣称"最新目标永不丢"。
8. **与偏好去重**：`dedupPreferencesAgainstGoals` 比较前先剥离 `(#N)` 与标记行。渲染阶段的 `Session Goal` 标题、`HEADER_NAMES`、`details.headerNames`、`HISTORICAL_NOTE`（395 单元、末句 "Session Goal is a condensed excerpt; recall the original for constraints."）全部不变。

**落库（additive）**：

    "goalTimeline": { "headLines": 4, "tailLines": 2, "omitted": 5, "cited": 6, "mode": "timeline" }

旧记录无此字段 → 报告为 "goal timeline unknown"，不倒填、不从旧摘要复活目标行。

**验收要点**：`extractGoalTimeline` 单独单测（无 user 块、全噪声、超长块、中文块、head=tail、edited history）；`compile` 层断言"不合并上一份 Session Goal"；`brief-history.test.ts` 的 headerNames 不变。

### 4.5 P0-c：深会话的预算阶梯（`src/hooks/before-compact.ts`）

公式（只抬高天花板，斜率与下限不动）：

    ceiling(ctxTokens) = min(3000, 2000 + 0.0025 × max(0, ctxTokens - 200_000))
    budget = round(clamp(15 × blocks, 1100, ceiling(ctxTokens)) × charsPerToken)

- `ctxTokens` 取宿主 `preparation.tokensBefore`（与 `details.briefBudget` 同源）；缺失或 ≤0 时 ceiling 退回 2,000（fail-safe，不因未知规模膨胀）。
- 200K 及以下完全不变；300K → 2,250；410K → 2,525；600K 及以上封顶 3,000。
- 不做 `min(ceiling, needed)` 精炼：26 次压缩中 20 次"全候选集最小成本"已超过预算，`needed` 在这批会话上不生效；短会话由 15×blocks 与 1,100 下限决定，天花板不参与。
- `details.briefBudget` 追加 `contextTokens`、`ceilingTokens`（additive）；旧记录报 unknown。

实测（同样带 §4.2/§4.4 的改动，26 次真实压缩，其中深会话 5 次）：

| 变体 | 全量工具行 | 深会话工具行 | 深会话意图 | 额外正文 chars | 单次最多 | 摊销 token |
|---|---|---|---|---|---|---|
| 固定 2,000 | 583 | 98 | 98/1,007（9.7%） | 0 | 0 | 0 |
| **温和 3,000 / 0.0025** | **616** | **131（+34%）** | **131/1,007（13.0%）** | **5,632** | **1,702** | **≈ +7.6K** |
| §12.3 的 4,000 / 0.005 | 657 | 172（+75%） | 172/1,007（17.1%） | 10,798 | 3,294 | ≈ +15K |

读法：阶梯不改变"谁先认领额度"的结构（§4.2），只把深会话的绝对深度补回来；温和档的摊销成本约为 410K 窗口的 1.9%，放大档约 3.7%。**0.1.6 取温和档**，放大档留作发布后的现场复核触发项。

口径说明：表中的 583 与 §2.2 的 580 相差 3 条，来自 §4.3 标记文本变短后工具行多认领到的额度（同一预算、同一借用顺序）。

### 4.6 P1'：旧路径 cap（0.1.6 不采纳，仅记录）

现状（`src/core/summarize.ts:162`）：`combined.length > CAP` 时 `slice(-CAP)`，从头部静默丢弃。

0.1.6 **不改**（见 §9 第 1 条）：这是一条非 codemode 输出变化，旧路径按仓库规则保持上游逐字兼容；把"第 8 行后可能静默丢首行"写进 README/AGENTS 的已知边界，留到 0.2.0 删除语义章节时一起消失。

若将来单独批准，方案是：

- 保留 **head 2 行 + tail 5 行 + 1 行计数标记**（总 8 行不变）：`- (+N earlier goal lines not shown)`；
- 读取上一份摘要时过滤该标记行（与 `stripCapMarker` 同类规则），避免标记被当目标行再并入；
- 需要 AGENTS 记录第二条非 codemode 变更（第一条是 0.1.5 的 orphan-closer 修复），并写 CHANGELOG。

### 4.7 golden 差异清单（`tests/fixtures/allocator-golden-0.1.6.json`）

沿用 0.1.5 的机制（`tests/allocator-golden-0.1.5.test.ts`）：

- 原始 `allocator-golden.json`、生成器与 `amended` 字段**字节不变**；
- 新清单只登记本轮**实际变化**的 242 条中的记录，字段沿用 `baseline/next/hs/stages/refs/folds/countDelta/reason`（`hs` 用 `["R1"]` / `["R4"]` 或两者；§3 的根因表把标记文本记为 R4）；
- 新测试同样断言"登记集合 == 实际变化集合"，差一条即失败。

规模（实测）：

| 改动 | 变化记录 |
|---|---|
| 仅借用顺序 | 12 |
| 仅标记文本 | 50 |
| 借用顺序 + 标记 | **58** |
| 追加意图计数 | 0（golden 候选不带 `hint.goal`） |
| 预算阶梯 | 0（242 条用例都显式传 `maxChars`，不经过 `briefBudgetChars`） |

### 4.8 审计与文档

- `scripts/codemode-brief-audit.ts`：增加按压缩序号的对照（第 k 次压缩的意图保留率/工具行/助手文本）、`goalTimeline` 计数、标记意图计数；仍然只写计数与长度。
- `AGENTS.md`：更新"借用顺序"一句（user → tool → assistant）、新增 Session Goal 时间线契约、标记文本契约、`details.goalTimeline` 与阶梯公式；把旧路径 cap 记为已知边界（不修改行为）。
- `README.md`：章节表不变；"Session Goal 是摘录"一段改为"新路径重建、带 `#N` 引用、最多 6 行 + 一条省略标记；旧路径仍是旧的合并规则"。
- `CHANGELOG.md`：`[Unreleased]` 下按"分配顺序 / 标记可执行 / 深会话预算阶梯 / Session Goal 时间线 / details 增量"分条。

## 5. 验收矩阵

**A. 不变量（每次提交必须全部成立）**

| 用例 | 断言 |
|---|---|
| 预算 | 所有 golden 用例与真实重放：`usedChars + reservedChars ≤ maxChars` |
| 注记 | `HISTORICAL_NOTE` 恰好出现一次；395 单元文本不变 |
| 围栏 | 摘要内代码围栏计数为偶；`[user]` / `[assistant]` / note 都在围栏外 |
| 标记可执行 | 每条 `recall range:[a, b]` 交给 `parseToolRequest` 得到 `kind:"range"`，不产生 `invalid` |
| 空正文 | `kind === "ok"` 且有效历史有 codemode 候选时，禁止整段无工具行（`toolKept === 0`） |
| 目标行 | 有效历史有实质用户行时，Session Goal 至少 1 行或 1 条显式标记；唯一例外是 header 被 20% 上限整体裁空，此时必须由 `details.headerSections` 报出 `omitted > 0` |
| 旧路径 | 非 codemode 会话正文除 P1' 记录外逐字不变（compile 对照测试） |
| golden | 原始 fixture SHA 不变；0.1.6 清单集合相等；242 条全覆盖 |
| 阶梯预算 | ctx ≤ 200K → ceiling 2,000；300K → 2,250；410K → ≈2,525；600K+ → 3,000；ctx 缺失/0 → 2,000；所有算例仍满足 `used + reserved ≤ maxChars` |
| 宿主 | Pi 1.0.0 兼容跑（`npm i --no-save @earendil-works/pi-coding-agent@1.0.0 …`）后 typecheck + test 全绿 |

**B. 受控收益（真实重放，记录数值并写进 patch 记录）**

| 指标 | 0.1.5 基线 | 0.1.6 目标 |
|---|---|---|
| 意图行保留率（26 次 codemode 压缩） | 17.2% | **≥ 22%**（原型 24.3%） |
| codemode 行/次 | 15.3 | **≥ 20**（原型 22.4） |
| 助手文本 chars/次 | 1,224 | **≤ 900**（原型 718） |
| 第 5 次压缩意图保留率 | 7.7% | **≥ 12%**（原型 15.4%） |
| Session Goal 带引用 | 0/26 | **≥ 20/26** |
| 末行引用 = 最新用户条目 | 0/26 | **≥ 18/26**（原型 20/26） |
| 深会话（>200K，5 次）工具行 | 98 | **≥ 125**（温和阶梯 131） |
| 深会话意图保留率 | 9.7% | **≥ 12%**（温和阶梯 13.0%） |
| 正文 used 合计（26 次） | 90,678 | ≤ 97,000（温和阶梯 96,621） |

**C. 合成链（确定性，进 `tests/`）**

| 用例 | 断言 |
|---|---|
| 5 次压缩链（助手 700 字符/轮 + 每轮一条 codemode goal） | 每次压缩 ≥ 1 条 goal 行；第 5 次 codemode 行 ≥ 第 1 次的 50%；正文始终在预算内。**实施时修正（2026-11-06）**：不设"助手文本 ≤ body 的 50%"。该池里助手文本是唯一的大内容（用户行与工具行都只有几十字符），40/30/30 的未用额度按 user → tool → assistant 借完后必然归助手；0.1.5 与 0.1.6 实测都是 83–85%，与借用顺序无关。助手占比改由真实重放衡量（目标准入 ≤900 chars/次，见 §5 B），合成链只钉"意图不消失、工具行不腰斩、预算不超"。 |
| 中文指令（不在英文动词表内） | 最新中文指令出现在 Session Goal tail，且带 `(#N)` |
| 12 行目标累积（旧路径） | 基线在第 3 次压缩丢首行；批准 P1' 后首行保留 + 1 条标记 |
| edited checkpoint | 时间线只覆盖有效历史；`limitedReason` 注记仍渲染；不复活被编辑掉的目标行 |
| 极窄预算（1,100 token） | 仍满足预算与注记不变量；若 Session Goal 被裁，`details.headerSections` 的 `omitted > 0` |

## 6. 风险与权衡

1. **助手正文深度下降（真实代价）。** H1 的两个最近长文本目标：保留字符 19.3K → 12.0K（−38%），达到 256 单元的目标 33/38 → 23/38；折叠数始终为 0。这是"把剩余额度给工具行"的直接结果。两个选择：
   - **接受**（推荐）：0.1.6 的目标是把工具/意图救回来，助手旁白本来就是低密度成本；H1 目标仍不会被折叠，且多数仍 ≥256。
   - **补偿**：把 H1 的 allowance 从"本次调用的 assistant 配额"改为"初始 30% 配额"计算，保持 0.1.5 的深度承诺。代价是改 AGENTS 里 0.1.5 已固定的 H1 口径，并让差异清单再多几条；本轮先不做，留作复核项。
2. **58 条 golden 变化**是 242 条的 24%，必须走 0.1.5 同款审阅清单；不允许重生成原始 fixture。
3. **接口变化**：标记文本与 Session Goal 行格式都是 agent 直接消费的文本，属"故意改变"，需同步 README/AGENTS/测试。
4. **旧路径 cap**（§4.6）不修，意味着非 codemode 会话仍可能在第 8 行后静默丢首行；这是已知边界，不是回归（README/AGENTS 记录）。
5. **衰减没有根治**：固定 2,000 token 上限 + 单调增长的有效历史，第 5 次压缩仍会衰减（原型 15.4%）。根治需要预算阶梯（0.2.0 §12.3），0.1.6 只削平斜率。
6. **不宣称**：本方案不提高任务成功率、不宣称"意图永不丢失"、不把 `// goal:` 当作事实、不从注解推断完成。
7. **样本边界**：单机 13 个 codemode 会话、26 次压缩、1 个模型；数字是方向与量级，不是通用最优参数。换语言、换任务类型或换预算档位后需重跑同一重放口径再定验收值。
8. **阶梯预算的摊销成本**：深会话单次最多 +1,702 字符（约 +570 token），按压缩后轮数摊销，5 次深会话合计约 +7.6K token（约 410K 窗口的 1.9%）；放大档约翻倍（+15K token），本轮不取。每次压缩会因摘要变大而略微提前触发（+570 token 相对数十万 token 的剩余量可忽略）。
9. **阶梯只影响深会话**：26 次压缩中只有 5 次 >200K，其余 21 次的预算与输出不变；因此它不是"整体加预算"，而是"深会话不再被 2,000 上限压扁"。

## 7. 实施顺序

| 步 | 内容 | 主要文件 | 测试 |
|---|---|---|---|
| 1 | 标记可执行 + 意图计数 | `src/core/brief.ts`、`src/core/rank.ts` | `brief.test.ts`、`rank.test.ts`、`codemode-brief.test.ts`、`result-navigation.test.ts`；新增"标记可解析"用例 |
| 2 | 借用顺序 + 配额 metrics | `src/core/rank.ts` | `rank.test.ts`、`tool-channels.test.ts`、`details-budget.test.ts` |
| 3 | 预算阶梯 + details 字段 | `src/hooks/before-compact.ts`、`src/details.ts` | `details-budget.test.ts`；新增阶梯算例（50K/200K/300K/410K/600K/ctx 缺失） |
| 4 | golden 0.1.6 差异清单 | `tests/fixtures/allocator-golden-0.1.6.json`、`tests/allocator-golden-0.1.6.test.ts` | 集合相等 + 逐条复现（58 条） |
| 5 | Session Goal 时间线 | `src/extract/goals.ts`、`src/core/build-sections.ts`、`src/core/summarize.ts`、`src/details.ts` | 新增 `session-goal-timeline.test.ts`；更新 `build-sections`、`compile`、`brief-history`、`report` |
| 6 | 审计脚本 + 文档 + CHANGELOG（含旧路径 cap 已知边界） | `scripts/codemode-brief-audit.ts`、`README.md`、`AGENTS.md`、`CHANGELOG.md` | 审计只输出聚合数 |
| 7 | 版本与发布 | `package.json` 0.1.6 | typecheck + 全量测试 + Pi 1.0.0 兼容跑 |

每步都跑：`bun run typecheck`、`bun test`；第 4/5 步后额外跑真实重放（`research/cmp-016.ts` 口径），把数值写进 `docs/patches/0.1.6-*.md`（只写聚合数）。

## 8. 不做的事

1. 预算阶梯的放大档（4,000 / 0.005，0.2.0 §12.3）；0.1.6 只取温和档（§4.5）。
2. 删除 `[Session Goal]` / `[Outstanding Context]` / `[User Preferences]`（0.2.0 §13.2）。
3. 意图通道、携带通道（实测 +0.6pp / +0.5pp）。
4. `#N@<fp6>` 指纹（本轮没有漂移证据；`recall` 侧成本另测）。
5. 语言检测、范围变更推断、"未完成/待办"章节。
6. 台账/覆盖行/旁挂索引（0.2.0 与 pi-context-index 的范围）。
7. 任何以 LLM 或语义分类器替代确定性选择的做法。

## 9. 已定事项（按推荐方案）

| # | 事项 | 决定 |
|---|---|---|
| 1 | 旧路径 8 行 cap | **不修**：0.1.6 只覆盖 codemode 路径；把"非 codemode 会话在第 8 行后可能静默丢首行"写进 README/AGENTS 的已知边界，留到 0.2.0 随语义章节一起消失。 |
| 2 | 助手深度 −38% | **接受**；不把 H1 allowance 固定在初始 30%。复核触发条件：0.1.6 现场数据若显示"最近长报告中部数字"恢复明显变差，再作为独立改动补偿。 |
| 3 | 标记额外输出"区间外意图行数" | **不加**：标记保持"省略行数 + 带意图数 + 可执行 range"，避免标记膨胀与二次语义。 |
| 4 | Session Goal 4+2 自适应 | **固定 4+2**：不做预算自适应降级；极窄预算由 20% header 裁剪 + `details.headerSections.omitted` 兜底。 |
| 5 | 预算阶梯 | **引入温和档**（§4.5）：`min(3000, 2000 + 0.0025×max(0, ctx−200K))`；不取 §12.3 的 4,000/0.005。放大触发条件：发布后现场重放若深会话意图保留仍 < 12%，再提到 4,000/0.005 并重跑同一重放口径。 |
