# Dogfood Report: 修真聊天群 MUD（玩家 Web）

| Field | Value |
|-------|-------|
| **Date** | 2026-07-18 |
| **App URL** | http://127.0.0.1:8080 |
| **Session** | web-eval-0718 |
| **Scope** | 未登录、注册与恢复密钥确认、新手引导、地图/出口/NPC/任务、背包、命令面板、聊天、战斗日志、设置、会话恢复、响应式、键盘/基础无障碍、控制台错误 |

## Summary

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 0 |
| Medium | 2 |
| Low | 2 |
| **Total** | **4** |

## Coverage Notes

| Area | Result | Evidence / Notes |
|------|--------|------------------|
| 未登录与登录边界 | PASS | 空提交触发原生必填提示；错误密钥显示“账号或恢复密钥不正确”，无控制台错误。`initial-logged-out.png`、`logged-out-empty-submit.png`、`invalid-login-feedback-mobile.png` |
| 注册与一次性密钥确认 | PASS（密钥未留证） | 唯一账号注册成功；“复制密钥—离线保存确认—进入游戏”门槛有效。密钥本身未写入截图、报告或状态文件。`register-form.png`、`register-filled-before-submit.png`、`registered-entered-game.png` |
| 跨 Telnet→Web 同角色续接 | PASS | 角色位置、属性、任务、背包、装备与战斗历史均恢复。`cross-client-login-mobile-guide-mismatch.png` |
| 刷新会话恢复 | PASS | 同一浏览器上下文刷新后仍为已登录角色、仍在“四艺遗坊入口”；本地会话项刷新前后均存在且已轮换。`session-restore-before-reload.png`、`session-restore-after-reload.png` |
| 新手引导 | PARTIAL | 操作可执行，但存在 ISSUE-001、ISSUE-003 两套进度/完成态问题。 |
| 场景、出口、NPC | PASS | 窄屏可切换场景视图；出口按钮和 NPC 对话有效。`mobile-scene-current.png`、`mobile-npc-interaction.png` |
| 地图 | PASS（信息密度高） | `地图` 可打开交互地图，桌面显示完整房间与危险度；命令流同时输出长文本地图。`mobile-map-flat-list.png`、`logged-in-desktop-1440x900.png` |
| 背包/装备 | PASS | 搜索、分类、排序、物品勾选与当前装备区域均可访问。`mobile-structured-inventory.png` |
| 任务 | PASS（发现性压力） | 可用/已完成任务、进度、追踪和接取控件正常，但新人会一次看到大量跨阶段任务。`mobile-structured-quests-actual.png` |
| 命令面板 | PARTIAL | 英文命令按钮可用；中文别名搜索无结果，见 ISSUE-004。`mobile-command-panel.png` |
| 聊天 | PASS | 世界频道消息发送成功，频道切换正常。`mobile-world-chat.png` |
| 战斗日志 | PASS | 最近战斗选择、类型过滤、回合折叠、暂停滚动、复制/导出入口存在。`mobile-combat-log-tab.png` |
| 显示设置 | PASS | 浅色/深色/系统、字号调节、减少动效、高对比度均可操作且状态即时更新。`mobile-display-settings.png`、`mobile-settings-dark-120-contrast-reduced.png` |
| 桌面与窄屏响应式 | PASS（1 个视觉问题） | 1440×900 三栏与 390×844 底部主视图切换均无横向溢出；登录品牌对比度见 ISSUE-002。`logged-in-desktop-1440x900.png`、`logged-out-mobile-390x844.png` |
| 键盘/基础无障碍 | PASS（有限抽查） | 登录页 Tab 顺序为登录、注册、账号、密钥、提交；主要区域、标签、开关、滑杆和按钮均有可访问名称。未做完整屏幕阅读器审计。 |
| Console / page errors | PASS | 在未登录、失败登录、刷新恢复、窄屏、设置、背包、任务、聊天、战斗页多次检查，未观察到 JS exception 或 page error。 |

限制：单轮本地体验不能代表真实玩家采用率；未做多人实时协同和完整屏幕阅读器审计。录屏工具会重建浏览器上下文，因此没有把该工具行为归因于应用，也没有将失败录屏作为问题证据。

## Issues

### ISSUE-001: 引导完成到 4/4 后仍只提供“跳过引导”，没有完成态

| Field | Value |
|-------|-------|
| **Severity** | low |
| **Category** | ux / content |
| **URL** | http://127.0.0.1:8080/ |
| **Repro Video** | N/A（完成态静态问题） |

**Description**

完成“确认场景、角色状态、地图、任务”四步后，进度已经显示 4/4，但抽屉不会自动收起，也没有“完成/开始游戏”动作；唯一的关闭动作在无障碍树中仍命名为“跳过引导”。关闭后再次打开仍可复现。这会让首次用户误以为最后一步没有成功，或误以为点击关闭会丢失进度。

**Repro Steps**

1. 注册并进入游戏，依次完成四项入门操作。
2. 在第四项“选择修行任务”执行后观察引导抽屉。
3. **Observe:** 页面显示 4/4，但仍只有“跳过引导”，没有明确完成态。
   ![Result](screenshots/onboarding-complete.png)

---

### ISSUE-002: 窄屏登录页品牌标题与背景对比度过低

| Field | Value |
|-------|-------|
| **Severity** | low |
| **Category** | visual / accessibility |
| **URL** | http://127.0.0.1:8080/ |
| **Repro Video** | N/A（静态问题） |

**Description**

390×844 视口下，登录卡片上方“修真聊天群 MUD”标题使用深色字并直接叠在深色插画上，标题后半段几乎不可辨认。桌面布局也存在同样趋势，但窄屏上背景裁切后更明显。建议给品牌区增加稳定底色/遮罩或使用满足对比度要求的浅色文字。

**Repro Steps**

1. 未登录访问首页，将视口调整为 390×844。
2. **Observe:** 卡片上方品牌标题与背景融在一起，辨识度很低。
   ![Result](screenshots/logged-out-mobile-390x844.png)

---

### ISSUE-003: 服务端引导已持久化完成，Web 仍显示独立的 3/4 未完成进度

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | functional / ux |
| **URL** | http://127.0.0.1:8080/ |
| **Repro Video** | N/A（跨客户端持久化状态的静态对照） |

**Description**

同一角色先在 Telnet 完成持久化新手引导，再登录 Web。Web 命令区执行 `guide` 明确返回“新手引导：6/6”“已完成”“状态已经持久化”，但 Web 顶部“新手引导”抽屉仍显示另一套 3/4。本地 Web 引导既不读取服务端状态，步骤数和任务也与服务端不一致，跨端玩家会被要求重复教学。

**Repro Steps**

1. 在 Telnet 完成服务端新手引导并安全退出。
2. 用同一角色登录 Web，在命令框执行 `guide`。
3. 打开 Web 顶部“新手引导”。
4. **Observe:** 中央视图显示服务端 6/6 已完成，抽屉同时显示 3/4。
   ![Result](screenshots/issue-003-server-vs-web-guide.png)

---

### ISSUE-004: 命令面板搜索不识别正式命令的中文别名

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | functional / ux |
| **URL** | http://127.0.0.1:8080/ |
| **Repro Video** | N/A（搜索结果静态状态） |

**Description**

命令输入框明确提示可输入“命令或中文别名”，正式命令也要求提供中文别名；但命令面板只展示英文命令，搜索“状态”后所有命令按钮消失，无法找到对应 `status`。这使中文入口与服务端能力脱节，尤其影响不熟悉英文命令的新玩家。

**Repro Steps**

1. 登录后打开顶部“命令面板”。
2. 在“搜索命令”中输入“状态”。
3. **Observe:** 搜索结果为空，没有显示 `status` 或中文别名对应项。
   ![Result](screenshots/command-search-chinese-no-results.png)

---
