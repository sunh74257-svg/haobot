# Haobot Vercel 部署设计

## 目标

将现有号码租赁后台与 Telegram 客户端交互原型发布到 Vercel，提供无需登录即可访问的生产地址，同时保留现有 Codex Sites 配置，不改动原型业务功能。

## 已确认问题

此前 Vercel 项目从 GitHub 仓库根目录构建，但应用的 `package.json` 和 Next.js 源码位于 `prototype` 目录。结果分别表现为：空部署返回 404、无法识别 Next.js，或找不到 Vite 命令。

## 方案

- 复用 Vercel 团队 `vast` 下的现有 `haobot` 项目。
- 将 `prototype` 作为实际应用根目录进行部署。
- 使用 Next.js 原生生产构建，并固定使用 Webpack，避免当前环境的 Turbopack 端口限制。
- 保持站点公开访问，不增加登录、数据库或环境变量配置。
- 不删除 `.openai/hosting.json`，以免影响现有 Codex Sites 发布能力。

## 变更范围

- 在 `prototype/package.json` 中增加 Vercel 专用构建脚本。
- 增加最小 Vercel 配置，仅声明 Next.js 框架和生产构建命令。
- 将本地 `prototype` 目录链接到现有 Vercel `haobot` 项目并发布生产版本。

## 验证标准

- 类型检查通过。
- Next.js Webpack 生产构建通过。
- Vercel 部署状态为 Ready。
- 生产地址首页返回 200，并可看到号码租赁后台。
- 后台右上角的客户端原型入口可正常切换。

## 异常处理

如果复用项目仍受旧配置影响，则先读取构建日志确认具体设置；只有确认旧项目无法安全修正时，才创建新的 Vercel 项目，避免重复产生无用项目。
