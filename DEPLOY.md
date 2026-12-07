# SpriteBook **V3** — 部署说明

产品能力与版本说明见根目录 [README.md](./README.md)；功能扩展与已实现对照见 [DEV_PLAN_extensions.md](./DEV_PLAN_extensions.md)。

![部署相关示意图](image/DEPLOY/1773816518080.png)

## 推送远程

- **默认 / GitHub**：`git push` 或 `git push origin main`

## 不应提交到版本库的文件

已通过 `.gitignore` 排除：
- `backend/uploads/*`：用户上传文件（.gitkeep 除外）
- `dist/`、`frontend/dist/`：构建产物
- `*.log`、`.env` 等
