# 素心读鉴 — 桌面版 (.exe) 云端编译指南

本项目已集成 **Tauri v2** 桌面架构与 **GitHub Actions** 自动打包工作流，上传至 GitHub 后即可在云端免费编译出 Windows `.exe` 安装包与便携程序。

## 一、在 GitHub 云端一键编译 Windows `.exe`

1. 点击下方工具栏或对话中的 **GitHub** 按钮，将当前代码推送到你的 GitHub 仓库（或手动上传全部源码，包含 `src-tauri/` 与 `.github/workflows/build-desktop.yml`）。
2. 打开你的 GitHub 仓库页面，点击顶部的 **Actions** 标签页。
3. 在左侧选择 **Build Windows Desktop (.exe)**，点击右侧 **Run workflow**（或推送到 `main` 分支后会自动触发）。
4. 等待约 3–5 分钟编译完成，进入该次运行记录页面，在底部的 **Artifacts** 中下载 `suxin-dujian-windows-exe`，解压即可得到：
   - `素心读鉴_1.0.0_x64-setup.exe`（Windows 安装包）
   - `suxin-dujian.exe`（免安装便携版可执行文件）

## 二、独立便携存储（`data` 文件夹）

桌面 `.exe` 采用**纯独立文件存储**：运行后会自动在 `.exe` 同级目录生成 `data` 文件夹（包含全部导入的书籍、去重插图、批注、书签、人物地点卡片与阅读偏好）。
- 升级新版本时，只需把旧版旁边的 **`data` 文件夹**直接复制到新版 `.exe` 同级目录即可无缝继承全部资料。
- 若之前旧版曾用浏览器缓存导入过书籍，升级后首次打开会自动把旧书籍与批注迁移进 `data` 文件夹。

## 三、可选：在桌面版中连接云端 AI 助手

桌面 `.exe` 默认采用**纯离线本地书库模式**（内置典籍、EPUB/TXT 导入、批注、书签、人物地点卡片、导图检索全部本地可用）。
如果希望桌面端也能调用 AI 智囊研读与词条考据：
1. 先在 AI Studio 中将应用 **Publish（发布）**，复制发布后的线上地址。
2. 在你的 GitHub 仓库打开 **Settings → Secrets and variables → Actions → Variables**，新建变量 `VITE_API_BASE_URL`，值填你的线上地址（例如 `https://xxx.run.app`）。
3. 重新运行 **Build Windows Desktop (.exe)** 即可。
