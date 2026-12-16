# Agent QA Study 2026

一个轻量、**纯静态**的 Agent 平台测试开发学习网站，适合从 Python/pytest/Kubernetes 测试迁移到 Agent 平台测试。无后端、无用户登录、无构建工具。

- **课程**：MCP、Agent Runtime、Session/Context、RAG、Memory、Skill、Sandbox、Multi-Agent + asyncio、Agent E2E/Trace/Eval（共 9 个模块）
- **内容**：80 道带追问面试题、24 项质量与性能指标、30 个易混淆追问、功能测试案例及 Python 代码速查
- **独立学习模块**：八股 P0、Docker、Kubernetes、云网络架构、AI Coding、端侧大模型。主站首页和侧栏可以进入，进度按模块存在各自的浏览器本地存储里。
- **交互**：站内搜索、课程完成标记、面试随机抽题、收藏、笔记、JSON 导入/导出、明暗主题
- **存储**：所有个人记录仅保存在浏览器 `localStorage`，不会上传到 GitHub，换设备请手动备份。

## 在线访问（发布后）

<https://echoleisure.github.io/agentstudy2026/>

此地址只有在仓库代码上传并且 GitHub Pages 发布成功后才能访问。

## 本地预览

```bash
python3 -m http.server 8000
```

打开 <http://localhost:8000/>。也可以直接打开 `index.html`，但建议用本地服务以模拟 GitHub Pages。

## 公开部署

在仓库 `Echoleisure/agentstudy2026` 的默认 `main` 分支根目录上传本项目文件，进入 **Settings → Pages → Build and deployment**：

1. **Source** 选 `Deploy from a branch`
2. **Branch** 选 `main`
3. **Folder** 选 `/(root)`
4. 保存，等待 GitHub Pages 构建完成
5. 在 <https://echoleisure.github.io/agentstudy2026/> 访问

详细步骤见 [DEPLOY.md](DEPLOY.md)。**仓库设为 Private 不代表 Pages 访问受限**；仅发布公开的通用教学数据。

## 学习模块

| 路径 | 内容 |
| --- | --- |
| `interview-p0/` | MySQL、Redis、网络、API 网关、LLM 调用的八股题 |
| `docker/` | 镜像、隔离、网络、存储、Compose 和容器测试 |
| `k8s/` | 工作负载、网络存储、调度、RBAC、控制器和验收 |
| [云网络架构](cloud-network/) | 产品与研发讲稿、业务流量图、网络验收案例和追问 |
| `ai-coding/` | IDE / CLI / 云端编码 Agent、说明文件、技能、MCP、Hook |
| `edge-llm/` | 量化、端侧运行时、端云路由和终端指标 |

Docker、Kubernetes、云网络架构、AI Coding、端侧大模型共用 `kit/module.js` 和 `kit/module.css`。每个模块只有一个页面 `index.html` 和一份数据 `content.js`。`content.js` 的格式是 `window.MODULE_DATA = { ... };`，里面包括：

- `meta`：模块 id、标题、简介、核对日期
- `lessons`：`id`、`title`、`one`、`principle`、`flow`、`pitfalls`、`testView`、可选 `code`
- `questions`：`id`、`topic`、`question`、`answer`、`followups`、`testing`
- `briefings`、`labs` 和 `sources`：可选的架构讲稿、实操和资料

新增一个模块时：复制任一模块目录，改 `meta.id` 和正文，在根目录 `app.js` 的 `studyModules` 里加一条入口，然后运行 `python3 scripts/check_modules.py`。不要把密钥、内网地址和个人笔记写进 `content.js`。

## 维护内容

- `index.html` / `styles.css` / `app.js`：主站 UI 与交互
- `data.js`：由 Python 脚本生成的 Agent 主站数据
- `scripts/content_source.py`：课程知识、问答与指标的原始内容
- `scripts/generate_data.py`：生成 `data.js`：`python3 scripts/generate_data.py`
- `scripts/check_modules.py`：检查独立学习模块的数据、链接和公开内容
- `kit/`：独立模块共用的页面引擎
- `assets/agent-qa-pytest-lab.zip`：匿名 pytest 示例工程

本仓库展示的是通用测试示例，**不是** AgentWorks 内部源码或内部部署架构。部分指标属于团队自定义口径。
