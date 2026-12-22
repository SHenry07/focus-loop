# 极简模式（Focus Loop）

> **English**: A plugin for Mira. State a task once; the agent builds it, self-tests, hands it to an independent reviewer from another model family, fixes the issue list, gets re-reviewed within a capped number of rounds, and gives you one honest report. UI text is in Chinese.

![极简模式](pro.mira/cover.png)

一个输入框说清要做什么，剩下的由智能体自己闭环：

```
开工 → 一句话定目标和验收标准 → 自己做完 → 自测
     → 交给另一家族智能体做独立复审 → 问题清单退回原负责人修改
     → 再复审（默认最多 2 轮，可设到 5 轮）→ 一份如实的交付报告
```

三条硬规矩：**派单成功才算开工**；**自测不算独立复核**；**复审限定轮数**，到上限把剩余问题交给用户裁定。

## 装之前先知道

- **装上后，新会话都会带上闭环规矩。** 开场钩子会在每个会话开始时注入一段说明，交来的任务会按上面的流程做；只是聊天、问问题不受影响。
- **复审要花额度。** 每一轮复审都会新开一个另一家族智能体的会话。
- **需要至少两家智能体**（例如 Claude Code 和 Codex）。只有一家时照样能做完，但报告会写明「未经独立复核」。

| 权限 | 用来做什么 |
|---|---|
| `session:read` | 看板和控制台读会话的标题、状态、文件夹名，读不到对话内容 |
| `session:prompt` | 点按钮时，把固定模板加上你写的话发进旁边的会话 |
| `host:run`（钩子带来的） | 会话开始时执行一条 `cat`，读出包里的 `hooks/focus-context.md` |

插件不联网，不收集数据；账本只存在 Mira 的插件存储里。

## 安装

- **Mira 市场**：设置 › 插件 › Mira 插件，搜索「极简模式」（审核通过后可见）。
- **从 Git 添加**：设置 › 插件 › Mira 插件 › 添加自己的 › 从 Git 添加，填 `SHenry07/focus-loop`。

装好后如果看不到页面和主题，到插件页看是不是「待批准」。开着受控空间（成员沙盒）的空间不能装插件。

## 怎么用

1. 打开一个会话，从右栏「应用」或 ⌘K 打开「极简控制台」，写下任务点「开工」；内容会填进会话输入框，看一眼再按发送。
2. 也可以不开控制台，直接在会话里发 `/focus 你的任务`。
3. 右栏「应用」里打开「派单看板」，看谁接了单、谁没启动和原因、复审到第几轮。
4. 设置 › 外观里可以选「极简 · 夜 / 昼」。

控制台和看板目前只在桌面端和网页端；手机上用 `/focus` 开工，发「汇报」看进度。

## 包里有什么

| 部分 | 在哪 |
|---|---|
| 极简控制台、派单看板 | `pro.mira/ui/` |
| 记账工具 `record`、`ledger` 和规矩检查 | `pro.mira/functions.js` |
| 闭环技能与复审模板 | `skills/focus-loop/` |
| `/focus` 命令 | `commands/focus.md` |
| 开场钩子 | `hooks/` |
| 两套主题 | `pro.mira/themes/` |

## 已知限制

- 插件不能隐藏 Mira 的侧栏和标签栏，也不能自动切主题。
- 看板显示的是智能体自己记的账，再用会话状态核对；不是 Mira 的派单系统。
- 控制台有时认不出旁边是哪个会话，这时内容会追加到你眼前的输入框里。

## 开发

```sh
node dev/test-functions.mjs                       # 账本规则测试
~/.mirasim/bin/mirasim-publish plugin check .     # 清单与页面检查
```

`dev/mock.js` 是渲染截图用的 `space` 替身，不参与运行。

## 许可

MIT
