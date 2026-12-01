## 架构
- 纯静态站点：index.html + css/style.css + js/{api,app,db,zip,pngmeta,artists}.js，无构建步骤，预览 tools/serve.py（serve.py 需忽略未知参数）
- js/api.js 两种生成格式（nai 官方 / openai 兼容）+ 空悲切 chat 协议（kbq, /v1/chat/completions, character_references 精准参考）
- 氛围图 localStorage，生成历史 IndexedDB（js/db.js，images store + kv store）

## What Didn't Work
- ❌ dev 脚本直接 python3 -m http.server：pnpm 附加 `-- --port 3015` 导致报错 → 用 tools/serve.py
- ❌ 浏览器文件选择器拿不到文件夹路径（隐私限制）→ 出处显示改为「清洗文件名 + 点击改名（srcLabel 持久化）」
- ❌ heredoc 内联 python 批量替换偶发截断/多锚点匹配失败（head.appendChild 等多处出现）→ Write 落盘 patch 脚本 + 限定函数区间替换 + 断言 count

## Lessons
- 部署"按钮没反应"类问题：加全局 error/unhandledrejection toast 让用户报出真实错误再定位
- Seed 功能已彻底移除（UI+绑定+画风锁定注入），collectParams 固定 randomSeed()；用户说"去掉"要先确认是删开关还是删整块功能
- 编码缓存三层：内存同步读 > localStorage > IndexedDB kv（双写+启动恢复），localStorage 超配额静默丢由 IndexedDB 兜底
- git 推送通道间歇抖动（TLS/认证误报/超时），原样重试常成功；沙箱重置会丢 git remote origin
- 排查"线上没生效"先 git diff origin/main..HEAD 确认已 commit；缓存刷新靠 index.html 的 `js/xx.js?v=` 版本串，改 js 必须同步递增并推送
- jsdom 全量冒烟受环境怪癖拖累，简单逻辑过滤类修复用 node 单测直接验证更省
