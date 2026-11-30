# AGENTS.md

## 依赖
- 纯静态站点（无第三方运行时依赖），预览用 `python3 tools/serve.py`（pnpm run dev 会附加 `-- --port 3015`，serve.py 需忽略未知参数）

## 架构
- 纯前端 SPA：index.html + css/style.css + js/{api,app,db,zip,pngmeta,artists}.js，无构建步骤
- js/api.js 负责 NovelAI 官方 payload（V4 v4_prompt/characterPrompts、V3 uc）与 OpenAI 兼容 payload；第三种接口格式 kbq（空悲切 Chat 协议，逆向自 MochiNai）：POST /v1/chat/completions，消息体为 JSON 字符串，精准参考字段为 character_references，氛围为 controlnet.images
- 氛围图（vibes）持久化 localStorage（超配额静默失败），生成历史 IndexedDB（js/db.js）
- 画风锁定：PNG 元数据（js/pngmeta.js）→ 命名预设 localStorage → generate() 注入
- 多会话并行改动同一仓库：动手前先 git fetch origin main 并合并，避免覆盖其他会话的功能（参数锁定等由其他会话实现）

## What Didn't Work
- ❌ dev 脚本直接用 `python3 -m http.server 3015`：pnpm 附加 `-- --port 3015` 导致 python 报未知参数 → 用 tools/serve.py
- ❌ Read 工具读取本仓库 .js 文件会被误判为图片 → 用 Bash sed/cat 与 python patch 脚本做定点编辑
- ❌ 大文件批量替换用「起止标记 + count==1 断言」时，相似代码块（如 head.appendChild(del)）会在全文件多次命中 → 把替换限定在目标函数切片（app.index(start, start+6000)）内再断言

## Lessons
- collectParams 曾因加 kbq 格式漏写 return p; 导致所有通道点不了；patch return 字面量函数时必须检查返回值
- localStorage 恢复的 params.characters 必须过滤 null/非对象条目，否则 collectParams 读 c.prompt 崩溃且发生在 try 之前（所有通道都崩）
- vibe 编码缓存存 localStorage 手机端易超配额静默失败；导出编码入口需兜底：缓存丢失且有原图时现场 encodeVibe 重编码再导出
- 部署页"按钮没反应"类问题：加全局 error/unhandledrejection toast 让用户报出真实错误再定位
- Seed 功能已彻底移除（UI+绑定+画风锁定注入），collectParams 固定 randomSeed()；用户改需求时先确认是"去掉开关"还是"整块功能删除"
- git 推送通道间歇抖动（TLS/认证误报/超时），原样重试常成功；沙箱重置会丢 git remote origin（先查 remote 再怀疑令牌）
- 排查"线上没生效"先确认改动是否已 commit：git diff origin/main..HEAD 看不到工作区未提交内容
- 缓存刷新靠 index.html 的 `js/xx.js?v=日期字母` 版本串，每次改 js 后递增；升版本号本身也要 commit 推送，否则线上缓存拿旧 js
- 浏览器文件选择器只返回文件名、不给文件夹路径（隐私限制），"显示编码来源文件夹名"做不到；替代：氛围卡片出处标签（prettyVibeSrc 清洗扩展名）+ 点击改名（srcLabel 持久化）
