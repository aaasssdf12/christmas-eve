# 把《圣诞夜 · 松雪营地》发布到 GitHub

这个项目有两种分享方式，建议**两种都做**：

| 方式 | 别人怎么玩 | 存档 | 局域网 | 需要安装 |
| --- | --- | --- | --- | --- |
| **GitHub Pages**（推荐给普通玩家） | 点开网页直接玩 | 浏览器 `localStorage` | 不支持 | 不需要 |
| **下载源码本地启动**（完整版） | 下载 ZIP 后双击 `start-game.cmd` | 项目里的 `saves/` 文件夹 | 支持 | Node.js LTS |

> 本机目前没有安装 `git`，也没有 GitHub Desktop。下面先给图形界面方案，再给命令行方案。

---

## 一、先创建 GitHub 仓库

1. 打开 <https://github.com>，注册/登录。
2. 右上角 `+` → **New repository**。
3. Repository name 填 `snow-camp`（或 `christmas-eve`）。
4. 选择 **Public**（免费 GitHub Pages 需要公开仓库；私人仓库的 Pages 通常要付费）。
5. 不要勾选 “Add a README file”，因为项目里已经有 README。
6. 点 **Create repository**。

---

## 二、把项目传上去（图形界面，推荐）

### 1. 安装 GitHub Desktop

下载安装：<https://desktop.github.com/>

安装后用 GitHub 账号登录。

### 2. 让 GitHub Desktop 接管这个文件夹

1. 打开 GitHub Desktop。
2. 菜单 **File → Add Local Repository…**。
3. 选择：
   `D:\DSH_workspace\christmas-eve`
4. 如果提示 “This directory is not a Git repository”，点提示里的 **create a repository** / **Create Repository**。
5. 仓库名填 `snow-camp`，本地路径保持即可，点 **Create Repository**。

> 如果 GitHub Desktop 不允许在已有文件夹上创建，请改用下面的命令行方案；或者先把整个项目复制到新目录再让 GitHub Desktop 创建仓库。

### 3. 提交并发布

1. 左侧会列出所有改动；在左下角 Summary 填 `v2.4 首个公开版本`。
2. 点 **Commit to main**。
3. 顶部点 **Publish repository**。
4. 取消勾选 “Keep this code private”（如果要公开）。
5. 点 **Publish repository**。

之后在浏览器打开：

`https://github.com/你的用户名/snow-camp`

应该能看到 `index.html`、`src/`、`docs/`、`screenshots/` 等文件。

---

## 三、把项目传上去（命令行方案）

### 1. 安装 Git

Windows 下载：<https://git-scm.com/download/win>

安装时保持默认即可，会附带 Git Credential Manager，第一次推送会弹浏览器登录 GitHub。

### 2. 在项目目录执行

打开 PowerShell 或 Git Bash：

```powershell
cd D:\DSH_workspace\christmas-eve

git init
git add .
git commit -m "v2.4 首个公开版本"
git branch -M main

# 把下面的用户名和仓库名换成你自己的
git remote add origin https://github.com/你的用户名/snow-camp.git
git push -u origin main
```

第一次 `git push` 会要求登录。按浏览器弹窗授权即可，**不要把 Personal Access Token 写进项目文件或发给别人**。

### 已存在的仓库

```powershell
cd D:\DSH_workspace\christmas-eve
git add .
git commit -m "更新到 v2.4"
git push
```

---

## 四、开启 GitHub Pages（别人点开网页就能玩）

项目已经准备好了 `docs/` 静态版：

- `docs/index.html` 使用相对路径，能部署在 `/snow-camp/` 子路径。
- `docs/vendor/three/` 已经内置 Three.js 和用到的 addons，不需要 npm。
- `docs/index.html` 设置了 `window.__SNOW_CAMP_STATIC__ = true`，游戏会自动改用浏览器存档，不会请求不存在的 `/api/save`。

### 开启步骤

1. 打开 GitHub 仓库页面。
2. **Settings** → 左侧 **Pages**。
3. **Build and deployment** → Source 选 **Deploy from a branch**。
4. Branch 选 **main**，目录选 **/docs**。
5. 点 **Save**。
6. 等 1–2 分钟，页面顶部会显示：

`https://你的用户名.github.io/snow-camp/`

把这个链接发给别人即可直接玩。

### Pages 版的限制

- 存档在各自浏览器的 `localStorage`，清理浏览器数据会丢。
- 不同设备/浏览器各有独立存档。
- **没有** `saves/` 文件夹，也**没有**局域网访问。
- 想要完整功能，让对方下载源码本地运行。

---

## 五、让别人下载完整版

对方在仓库页面点：

**Code → Download ZIP**

解压后：

1. 安装 **Node.js LTS**：<https://nodejs.org/>
2. 双击 `start-game.cmd`。
3. 第一次会自动执行 `npm install` 安装 Three.js，然后打开 `http://127.0.0.1:8787`。
4. 同一 Wi-Fi 的其他人可以看 `访问地址.txt` 里的局域网地址（可能需要在 Windows 防火墙允许 Node.js）。

如果只想发一个压缩包，可以在 GitHub 的 **Releases → Draft a new release** 里：

- Tag 填 `v2.4`
- 标题填 `圣诞夜 · 松雪营地 v2.4`
- 把项目 ZIP 拖到 Assets 里
- Publish release

不要把 `node_modules/` 打进发布包，`start-game.cmd` 会自动安装；这样包更小。

---

## 六、哪些文件不应该上传

项目里的 `.gitignore` 已经处理：

- `node_modules/`
- `saves/*.json`（玩家存档）
- `访问地址.txt`（每台电脑的局域网 IP 不同）
- 临时截图和 `.chrome-profile/`

`docs/`、`screenshots/final-*.png`、`README.md`、`优化提示词与工作流.md` 都应该上传。

---

## 七、发布后自检

1. 打开 Pages 链接，确认开场画面出现。
2. 点“开始游戏”，确认能进入营地。
3. 走几步，确认没有 404 或黑屏。
4. 打开浏览器控制台，确认没有红色报错。
5. 上传/下载一个存档，确认刷新后还能继续。
6. 用手机或另一台电脑打开 Pages 链接，确认可独立开始。

如果 Pages 打开是 404：

- 确认 Settings → Pages 的目录是 `/docs`，不是 `/root`。
- 确认 `docs/index.html` 已上传。
- 等 1–3 分钟再刷新。
- 确认仓库是 Public。

如果本地启动提示找不到 Node：

- 安装 Node.js LTS 后关闭旧命令行窗口，再双击 `start-game.cmd`。
- 或在项目目录执行 `npm install`，再执行 `npm start`。
