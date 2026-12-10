# GitHub Pages 静态版

这个目录是给 GitHub Pages 用的纯静态版本：

- `index.html` 使用相对路径，能部署在 `https://用户名.github.io/仓库名/` 这样的子路径下。
- `vendor/three/` 里已经放好了 Three.js、addons 和 MIT 许可证，不需要在网页端安装 npm 依赖。
- `window.__SNOW_CAMP_STATIC__ = true` 会让游戏使用浏览器 `localStorage` 存档，并避免向静态托管请求不存在的 `/api/save`。

**限制**：GitHub Pages 没有 Node 服务，因此没有 `saves/` 文件夹存档，也没有同一 Wi-Fi 局域网访问。需要这两个功能时，请下载源码并运行 `start-game.cmd`。

发布方法：仓库 Settings → Pages → Deploy from a branch → 选择 `main` 分支和 `/docs` 目录 → Save。
