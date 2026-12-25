# 公共网站服务

`guestbook` 和 `personal-chat` 为 Supabase Edge Functions。公开网页只持有项目 URL 和 publishable key；服务端使用 Supabase 注入的 service role key。Supabase Auth 不创建账号，访客首次发言或点赞时得到随机 256-bit 令牌，浏览器保存它；数据库只保存令牌 SHA-256。清除浏览器数据会产生新访客身份。

## 部署配置

- `ALLOWED_ORIGINS`：逗号分隔的完整 Origin，例如 `https://gaomingze.com,https://www.gaomingze.com,http://localhost:4210,http://127.0.0.1:4210`；不要包含 URL 路径。
- `REQUEST_HASH_SALT`：至少 32 字符的随机服务端秘密，用于请求来源摘要。
- `PERSONAL_DEEPSEEK_API_KEY`：DeepSeek 官方 API 密钥，只设置为函数秘密。
- 可选的 `MINIMAX_API_KEY` 和 `MINIMAX_VOICE_ID` 只在 Supabase Edge Function Secrets 中配置。不要将它们写入仓库、构建变量或浏览器。
- `AI_DAILY_REQUEST_LIMIT`：全站每天最多请求数，默认 50，支持 1–500。
- `AI_DAILY_TOKEN_LIMIT`：每天保守 Token 预算，默认 500000，支持 1–2000000。每次按输入 UTF-8 字节数和输出上限预留，失败也保留预留额度，故不是账单的实际 Token 用量。

`SUPABASE_URL` 与 `SUPABASE_SERVICE_ROLE_KEY` 由平台注入，不写进仓库。`verify_jwt=false` 是针对自定义匿名访客令牌的端点配置；写入和 AI 请求在处理函数内校验 `X-Visitor-Token`，没有公开的匿名写表权限。CORS 不是鉴权机制；数据库事务负责全站硬限制。源 IP 摘要限流作为额外保护，不替代全站限制。

`schema.sql` 是待迁移的完整 schema。使用当前 CLI 的 `migration new` 生成实际 migration 文件，再放入 SQL。部署前后检查 Supabase advisors；用 SQL / Data API 验证匿名用户不能读 `site_visitors`、`site_rate_limits`、`site_ai_requests` 或写 `site_messages`。所有函数使用 `security invoker` 和固定空 search_path；需要管理员权限的 RPC 只授权 service_role。

## 网站点赞

- `GET /functions/v1/guestbook?action=likes` 返回全站总数 `{"count":0}`，无需注册访客。
- `POST /functions/v1/guestbook` 携带 `X-Visitor-Token` 和 `{"action":"like","requestId":"<UUID>"}`。每次新点赞生成一个 UUID，超时重试沿用原值。成功时只返回当前总数。
- 每个来源 IP 在滚动 60 秒内最多成功点赞 30 次，超限返回 HTTP 429。点赞独立于 AI 额度。

服务端从托管入口的 `CF-Connecting-IP` 读取地址。每次有效点赞都在同一事务内写入 `site_private.site_likes`（请求编号、原始 IP、时间）并递增 `site_private.site_like_total`。重复请求直接返回总数。匿名和登录用户均无权读取明细。仅在 Supabase 管理后台查看操作记录，勿将 IP 输出到公开页面或日志。

## 留言接口

- `GET guestbook?action=list&cursor=<optional>`：根留言倒序，每页 20 条。
- `GET guestbook?action=replies&parentId=<uuid>&cursor=<optional>`：该根留言的回复正序，每页 20 条。
- `POST guestbook {action:"register"}`：`{token,visitor:{id,displayName,avatarSeed}}`。
- `POST guestbook {action:"post",requestId,content,parentId?,replyToId?}`：请求头 `X-Visitor-Token`，返回一条 Comment。requestId 是客户端 UUID，同一次提交的重试保留此值；服务器复用已成功的同一条记录，不再次消耗限流计数。相同 requestId 携带不同内容返回 409 `conflict`。
- Comment：`{id,content,displayName,avatarSeed,createdAt,parentId,replyToId,replyToDisplayName,replyCount}`。
- 列表返回 `{items,nextCursor}`；cursor 含时间戳和 UUID，避免同时间戳分页遗漏。回复只能关联同一根留言，数据库 trigger 再次校验。
- 内容 1–1000 Unicode 字符。访客每 10 秒 1 条、每天 30 条；来源每小时 60 条；全站每天 1000 条。访客注册来源每小时 10 次、全站每天 500 次。

管理员可在数据库将 `site_messages.visible` 设为 false 隐藏留言，将 `site_visitors.blocked` 设为 true 禁止该访客继续发帖或调用模型。不要向前端暴露管理员接口。

失效令牌返回 401 `visitor`；被封禁令牌返回 403 `blocked`，前端不得为后一种情况自动创建新身份。无账号访客仍可手动清除浏览器身份，来源和全站限流保留为额外约束。

## AI 接口

`POST personal-chat` 接收原聊天 `{messages,model,reasoningEffort}`，同时带 `X-Visitor-Token`。调用 DeepSeek 官方 `https://api.deepseek.com/chat/completions`，仅使用 `deepseek-flash`，UI 显示名由前端决定；最多 24 条、总计 50000 字符，仅 user/assistant 文本，服务端插入个人 Prompt。界面继续保留 off/low/medium/high/max 五档选择及保存的偏好，服务端继续校验其合法性。为控制费用，所有有效档位的实际请求暂时统一为 `thinking: {type:"disabled"}`，不发送 `reasoning_effort`，输出上限固定为 1024 Token；客户端自行传入的上游推理或输出参数也不能覆盖此限制。本地聊天接口采用同一规则。旧客户端的 `deepseek-v4-flash` 请求仍兼容为当前模型。

请求带有 `stream: true` 时，接口通过 `text/event-stream` 逐段发送 `{delta}` 正文，再发送完整的 `{answer: {content, followUp?}, usage?}`。启用朗读时，后续事件携带音频。生成中断时的 `{error}` 不会把未完成的正文写入历史。

未启用流式传输时，回复格式为 `{content, followUp?, usage?}`。`content` 用于展示和朗读。模型在同一次请求里生成一句简短的 `followUp`，供访客在输入框中按 Tab 或点按提示键填入。追问只在访客发送后进入下一轮请求。模型返回纯文本或缺少有效追问时，界面仍显示正文，保留访客自己的草稿。

`GET personal-chat?action=speech-status` 只返回语音配置是否齐全，不调用模型或合成服务。开启声音和自动朗读后，网页在流式聊天请求中附带 `speech: true` 和 `speechStream: true`。服务端仅将解析后的正文交给 MiniMax，在同一次限额预留内以 1.3 倍速合成一次。每个 `speech.pcmHex` 分段为 24 kHz 单声道 PCM16LE，`speech.done` 标识结束。浏览器在首段起播时开始显示正文。旧客户端只传 `speech: true` 时仍收取完整的 MP3 `speech.audioHex`。每次合成会消耗语音额度。语音失败时保留正文和追问，并返回 `speech.error`。前端不会把音频写入聊天历史。

GitHub Pages 工作流只发布静态页面。修改 `functions/personal-chat/` 下的代码后，需要单独部署 Supabase 的 `personal-chat`，保留线上配置与个人资料。部署后在正式站发一条简短问题，核对接口返回的 `followUp` 与空输入框里的提示一致，按 Tab 后内容可编辑且不会自动发送。这一步使用一次正常对话额度。

`usage` 只包含供应商返回的非负安全整数计数：`prompt_tokens`、`completion_tokens`、`total_tokens`、`prompt_cache_hit_tokens`、`prompt_cache_miss_tokens`。110 秒上游超时返回 `timeout` (504)，网络不可达返回 `upstream-unreachable` (502)，不自动重试付费请求或透传供应商错误详情。

全站最多同时 3 个模型请求，单访客 1 个；每访客每分钟 3 次、每天 15 次；来源每小时 30 次。预留账本与并发租约在一个事务内更新，跨多个 Edge Function 实例共享，不能通过并发绕过；租约 3 分钟自动过期。中止请求不保证上游停止计费，因此仍计入当日预算。

同一来源 IP 的摘要在**滚动 24 小时内最多预留 10 次 AI 请求**，与访客身份无关；清空浏览器数据、重新注册访客或跨过 UTC 零点均不重置额度。第 11 次在调用模型之前返回 `ip-limit`，前端按既有余额不足提示展示。完成、失败、中止或租约过期均不返还这 10 次额度；被限额拒绝的请求不会新增预留，也不会占用其他限流计数。留言和回复使用独立账本，不计入 AI 次数。

AI 额度表仅保存服务端计算的带盐 `request_hash`，不保存原始 IP。窗口条件为 `created_at > now() - interval '24 hours'`，恰好满 24 小时的记录不再计数。旧预留保留为 `request_hash = null`，仍计入原有全站预算，不能追溯归属于某个 IP；新预留 RPC 拒绝空或非法摘要及空预算参数。摘要和时间的复合索引用于窗口计数；配额检查与插入继续持有原全局事务锁。若轮换 `REQUEST_HASH_SALT`，已有摘要将无法与新摘要对应，因此会重置按来源统计的窗口；不要把轮换当作日常刷新操作。

来源识别依赖 Supabase 托管入口的 Cloudflare 覆盖并提供 `CF-Connecting-IP`；后端只接受合法单个 IPv4/IPv6 地址并规范化，不接受浏览器自行提供的身份字段，不退回 `X-Forwarded-For` 或 `unknown`。缺少可信来源时停止请求。代理、公司网络或家庭网络共用同一出口 IP 的访客会共享这 10 次额度；更换网络也会改变来源。上线检查应验证托管入口确实覆盖伪造的该请求头，不能仅凭 CORS 认为来源可信。

`functions/personal-chat/profile.ts` 是 `personal-ocean/prompts/mingze.txt` 生成的纯源码模块。改变个人 Prompt 后运行 `node supabase/sync-prompt.mjs` 并重新部署函数；无需静态文件打包，兼容 Supabase API 部署。

## 验证

先运行 `npm ci --prefix supabase/tests --ignore-scripts` 安装锁定的测试依赖，再运行 `node --test supabase/tests/backend.test.mjs supabase/tests/database.test.mjs`。HTTP 层测试使用模拟模型请求；数据库测试在本地 PGlite PostgreSQL 中执行完整 schema 和从旧结构升级的迁移，验证回复关联、游标分页、幂等重试、匿名 RLS 权限、封禁区分、AI 预算以及跨访客共享的来源窗口上限、窗口边界、跨 UTC 日和失败不返还。测试不连接远程 Supabase、不调用付费模型。PGlite 只提供单连接执行；并发提交测试能验证排队后的配额与租约行为，不能模拟真实多连接抢锁，仍需线上或独立 PostgreSQL 的跨连接验证。

部署后仍需检查 Supabase advisors、实际网关/CORS 配置与跨连接并发，不能以本地验证替代上线检查。
