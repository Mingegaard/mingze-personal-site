# M.GAO · 高铭泽的个人网站

打开网站，一张印着高铭泽 ASCII 半身像的工牌会从对话区上方垂下来。你可以拖动工牌、轻点翻面，也可以直接在底部输入框提问，了解我的研究、产品和设计经历。[进入网站](https://gaomingze.com/)

## 在网站里可以做什么

| 页面 | 交互 |
| --- | --- |
| [Chat](https://gaomingze.com/#chat) | 和我的 AI 分身对话。输入框上方的像素强度条可以切换五档推理强度，默认选中 Medium。项目和聊天记录保存在当前浏览器。 |
| [Works](https://gaomingze.com/#works) | ASCII 画廊按方向筛选 8 个项目，鼠标悬停或手机滚动可预览原图。[站内案例](https://gaomingze.com/#works/palmtrack)提供中英文章节、可放大的原型图和视频演示。 |
| [Publications](https://gaomingze.com/#publications) | 查看论文、作者和发表出处，打开 PDF 或复制引用。[Google Scholar](https://scholar.google.com/citations?user=p05ZFekAAAAJ) 收录情况以个人主页为准。 |
| [Snaps](https://gaomingze.com/#snaps) | 浏览登山、骑行和旅行照片。打开大图后可滑动或按方向键切换，Esc 关闭。 |
| [Token activity](https://gaomingze.com/#profile) | 按天、按周或累计查看我公开的 Codex 用量。图表读取仓库里的聚合快照，更新日期取决于最近一次发布。 |
| [Guestbook](https://gaomingze.com/#guestbook) | 留下公开消息，或展开一条留言回复。首次发言时会获得匿名身份。 |

网站默认使用英文和浅色主题，设置中可以切换语言与外观。主页面之间使用 ASCII 扩散转场：字符从内容区的多个位置生长、汇合，再散开露出下一页。侧边栏始终可用。开启系统的「减少动态效果」后会直接切页。

## 在本地运行

使用 Node.js 24 和 npm，从仓库根目录执行：

```sh
cd public-site
npm ci
npm run preview:local
```

打开 [本地完整预览](http://localhost:4210/)。在 macOS 上安装依赖后，也可以双击 `public-site/preview.command` 打开预览，使用期间请保持终端窗口开启。工牌、主题和转场可以直接体验。需要生成回答或朗读时，先为运行预览的进程配置对应服务，再启动预览。

| 本地能力 | 服务端配置 |
| --- | --- |
| AI 对话 | 设置 `PERSONAL_DEEPSEEK_API_KEY`，预览服务通过 DeepSeek 生成回答。 |
| 克隆语音 | 设置 `MINIMAX_VOICE_ID` 选择音色，并配置 `MINIMAX_API_KEY`。也可在 `public-site/` 下运行 `python3 scripts/set-voice-key.py` 将密钥保存到本机的私有数据库。朗读时工牌上的人物会跟随语音做口型。 |

调整样式时，在同一目录运行 `npm run dev`，打开[热更新预览](http://127.0.0.1:4173/)。检查静态发布产物可依次运行 `npm run build` 和 `npm run preview`，然后打开[构建预览](http://127.0.0.1:4174/)。

本地连接云端留言板时，将 `.env.example` 复制为 `.env.local`，填写 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`，并在云端 `ALLOWED_ORIGINS` 中加入所用预览地址的 Origin。模型和语音密钥仅配置在服务端。

## 代码与数据

| 位置 | 内容 |
| --- | --- |
| [public-site/src](public-site/src) | React / Vite 网站外壳、导航、主题和对话布局 |
| [public-site/src/badge](public-site/src/badge) | Three.js 工牌的卡面、卡带、挂扣、拖动和投影 |
| [public-site/public/portrait](public-site/public/portrait) | 人物模型、ASCII 头像渲染与静态备用卡面 |
| [PageCurtain.jsx](public-site/src/PageCurtain.jsx) | 跟随主题配色的字符扩散转场 |
| [personal-ocean/src](personal-ocean/src) | 聊天记录、项目、推理强度、用量图表和留言板 |
| [public-site/src/portfolio](public-site/src/portfolio) | 作品、论文和相册页面。作品详情在 [cases](public-site/src/portfolio/cases) 中维护。作品及照片在 [works](public-site/public/works) 和 [snaps](public-site/public/snaps) 目录，论文条目取自 2026 年 12 月 15 日的 Scholar 主页，手动维护。 |
| [profile-usage.json](public-site/public/profile-usage.json) | 供 Token activity 展示的公开聚合数据 |
| [mingze.txt](personal-ocean/prompts/mingze.txt) | 个人 AI 回答问题时使用的资料与行为设定 |
| [supabase](supabase) | 匿名留言、回复和线上 AI 对话的服务端实现 |

## 发布与维护

GitHub Pages 托管静态网站，线上对话和留言分别由 Supabase 的 `personal-chat` 和 `guestbook` 函数处理。配置好服务端语音后，输入框左下角的喇叭控制声音，设置里的自动朗读开关控制是否跟读新回复。口型跟随音轨同步。语音未配置时，人物根据文字做无声口型。[前端与语音说明](public-site/README.md)

1. 在仓库 **Settings → Pages** 中选择 **GitHub Actions** 作为发布来源。
2. 在 **Settings → Secrets and variables → Actions → Variables** 中设置 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`。这两个值会进入浏览器构建。
3. 将网站源码改动推送到 `main`，或手动运行 **Deploy personal website to GitHub Pages**。工作流安装锁定的依赖、构建前端，并发布 `public-site/dist/`。[发布工作流](.github/workflows/pages.yml)

更新 AI 资料后，在仓库根目录运行 `node supabase/sync-prompt.mjs`，再部署 `personal-chat`。数据库迁移、匿名访客限流、预算和留言管理由 Supabase 单独维护。[服务端部署说明](supabase/README.md)

从仓库根目录运行聊天、口型与留言客户端测试

```sh
node --test public-site/test/*.test.mjs personal-ocean/chat-store.test.mjs personal-ocean/guestbook-api.test.mjs
```

服务端测试使用独立依赖：

```sh
npm --prefix supabase/tests ci
npm --prefix supabase/tests test
```

## 致谢

可拖动工牌参考了 React Bits 的 Lanyard，使用 Three.js 绘制。项目保留了相关许可。[Lanyard 许可](public-site/public/licenses/react-bits-lanyard.txt) · [Three.js 许可](public-site/public/licenses/three.txt)

早期版本的海洋背景使用了 ASCII Sharks，源码与许可保留在仓库中。[ASCII Sharks](ascii-sharks/LICENSE)
