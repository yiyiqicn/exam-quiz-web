# exam-quiz-web

把复习提纲、教材、课件或笔记变成**单文件、离线、可交互**的刷题网页：练习模式、模拟考试、自动判分、错题回顾、考点速查，一个 HTML 文件双击即用，无任何外部依赖。

它同时是一个 **WorkBuddy Skill**：安装后，只需把复习资料交给 AI，就能按本仓库的流程完成「读提纲 → 出题 → 打包 → 验证」并交付成品页面。

![桌面端预览](docs/screenshot-desktop.png)

<p align="center"><img src="docs/screenshot-mobile.png" width="300" alt="移动端预览"></p>

## 特性

- **五种题型**：单项选择、多项选择、填空（每空独立计分、多写法兼容）、简答、问答（参考答案 + 评分要点 + 三档自评）
- **多套模拟卷**：每套独立保存进度与成绩，切换即用
- **模拟考试**：限时倒计时、交卷前不显示答案、超时自动交卷、成绩单（总分 / 各题型得分 / 用时 / 错题号）
- **练习模式**：即时判分与详细解析、易错提醒、错题一键重做
- **答题卡**：按题型分组，答对 / 答错 / 部分掌握 / 待自评 / 未答五态，支持错题、未答筛选与跳转
- **考点速查**：按知识板块整理的考前清单
- **离线单文件**：CSS / JS / 数据全部内联，无 CDN、无网络请求；进度存在本机 `localStorage`
- **响应式**：桌面端侧栏 + 题卡，窄屏自动切换抽屉式答题卡

## 安装为 Skill

把 `exam-quiz-web/` 整个目录放到 WorkBuddy 的用户级 skills 目录：

```bash
# macOS / Linux
cp -r exam-quiz-web ~/.workbuddy-ai/skills/

# Windows (PowerShell)
Copy-Item -Recurse exam-quiz-web "$env:USERPROFILE\.workbuddy-ai\skills\"
```

之后在对话里说「根据这份提纲做一套刷题网页」即可触发。也可以直接把本目录作为技能包上传到支持 `SKILL.md` 的 Agent 平台。

## 快速开始

需要 Python 3.8+；校验步骤需要 Node.js（可选，未安装时脚本会提示并跳过校验）。

```bash
# 1) 构建最小示例（1 套卷 · 12 题 · 计算机网络基础）
python scripts/build.py --data examples/demo/data.js --out dist/demo.html

# 2) 构建完整示例（3 套卷 · 105 题 · 地图学）
python scripts/build.py --data examples/cartography/data.js --out dist/cartography.html

# 3) 单独校验题库数据
node scripts/validate.js examples/demo/data.js
```

也可以直接打开仓库里已构建好的示例：

- `examples/demo/demo-quiz.html` —— 12 题小示例，适合快速了解数据格式
- `examples/cartography/cartography-quiz.html` —— 3 套模拟卷 105 题的完整成品

## 自定义题库

题库数据是一个 `.js` 或 `.json` 文件，核心是四个部分：

| 部分 | 作用 |
|---|---|
| `META` | 标题、印章字、副标题、考试时长、`storeKey`（本地存储键名） |
| `SECTIONS` | 题型分段：题号区间 `from`–`to`、每题分值 `per`、小计 `points`、配色 |
| `PAPERS` | 若干套试卷，每套的 `questions` 题号从 1 连续编号并与 `SECTIONS` 对应 |
| `SYLLABUS` | “考点速查”里的分组条目 |

各题型的完整字段、示例与出题规范见 [SKILL.md](SKILL.md)。

最小骨架：

```js
const META = { title: '科目 · 自测题库', seal: '学', subtitle: '…', examMinutes: 120, storeKey: 'my-quiz' };
const SECTIONS = [
  { id:'single', name:'单项选择题', short:'单选', from:1, to:10, per:2, points:20, color:'#1F5C4F', soft:'#E2EEE8', desc:'…' },
  // …
];
const PAPERS = [{ id:'p1', name:'模拟卷一', tag:'基础巩固', desc:'…', questions: [ /* … */ ] }];
const SYLLABUS = [{ title:'知识板块', items:['考点 1', '考点 2'] }];
```

## 仓库结构

```
exam-quiz-web/
├── SKILL.md                 # Skill 说明与完整工作流
├── README.md
├── LICENSE                  # MIT
├── assets/template/
│   ├── head.html            # 页面骨架 + 样式
│   ├── engine.js            # 刷题引擎
│   └── tail.html
├── scripts/
│   ├── build.py             # 数据 + 模板 → 单文件 HTML（含校验）
│   └── validate.js          # 题库结构校验器
├── examples/
│   ├── demo/                # 12 题最小示例
│   └── cartography/         # 105 题完整示例（地图学 3 套模拟卷）
└── docs/                    # 截图
```

## 校验器会检查什么

- `META` 必填字段、`storeKey` 字符集、`examMinutes` 为正数
- `SECTIONS` 题号从 1 连续、`points = per × 题数`、颜色格式
- 每套卷题量与总题号一致、题号 1..N 递增、`type` 与所属分节一致
- 单选 / 多选答案合法且在选项范围内、解析非空
- 填空题 `{{n}}` 占位符连续、与 `answer` 组数一致、每组答案非空
- 主观题 `model` 与 `rubric` 完整、每条评分要点含 `s` 与 `p`
- `SYLLABUS` 结构；跨卷重复题干、多选全选等给出提示

## 许可

[MIT](LICENSE)
