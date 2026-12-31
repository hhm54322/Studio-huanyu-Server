# WhatsApp 多号码分配 · 第一阶段

本模块使用独立 Fastify 进程、PostgreSQL 和独立管理员账号。无需调用患者、专家或报告 API。网页的链接依赖该服务，必须先完成服务和代理验收，再切换主站静态包。生产已于 2026-12-17 接入 /go/wa。

## 启动

- 在受限环境文件中设置 WA_DATABASE_URL（专用 PostgreSQL 数据库或独立 schema，应用角色需能创建和访问 wa_* 表）、WA_ORIGIN（默认 https://huanyumedical.com）、WA_PORT（默认 3096）、WA_MAIL_KEY（32 字节随机密钥的 64 位十六进制字符串，务必妥善保留，用于加密 SMTP 授权码）。发件服务由运维通过 SSH 在服务目录运行 node configure163.js，加载受限服务环境并在标准输入分两行传入 163 地址和客户端授权码。禁止将授权码写入参数或日志。SMTP 465 登录通过后加密保存，后台仅维护多个收件人。未配置后台发件服务时可选用 WA_SMTP_URL 和 WA_FROM 作为后备配置。不得提交凭证。使用单一后台域名。开发可用 http://127.0.0.1:3096。
- 在 Server 目录执行 npm ci、npm run wa:build。首次启动或初始化管理员时幂等建表。新建空库的号码列表为空，运营人员在后台添加并启用接待号码后才会跳转。已有库的接待配置保持不变。
- 在已加载环境的终端中，安全读取密码后一次性创建或重置具名账号。重置将注销该用户的历史会话。密码至少 12 位。不要将 WA_PASSWORD 保留在常驻进程环境。

```bash
read -rs WA_PASSWORD
WA_PASSWORD="$WA_PASSWORD" node dist/wa/main.js account ops
unset WA_PASSWORD
node dist/wa/main.js
```

生产使用受限用户管理进程并设置故障重启。只监听回环地址。管理后台使用一次登录 8 小时的 HttpOnly 会话和严格的同源写入校验。若后台采用裸域名，www 的管理入口转到裸域名。两个域名的 /go/wa 都直接代理，禁止 CDN 缓存或预取。主站原有 SPA 路由之前添加以下 Nginx 配置，代理必须覆盖伪造的客户端来源头。不要记录查询串。

```nginx
location = /go/wa {
    proxy_pass http://127.0.0.1:3096;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_cache off;
    proxy_intercept_errors off;
    access_log off;
}
location = /admin/whatsapp {
    return 302 https://huanyumedical.com/admin/whatsapp/;
}
location ^~ /admin/whatsapp/ {
    if ($host = www.huanyumedical.com) { return 302 https://huanyumedical.com$request_uri; }
    proxy_pass http://127.0.0.1:3096;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_cache off;
    access_log off;
}
```

## 运营与验收

### 如何识别咨询来源

号码可选多条路由，留空表示全站通用。系统去掉语言前缀，按最具体的可匹配路径分组。配置 /dental 会匹配牙科下级页面，广告页 /dental-implant 需单独添加。首页 / 只匹配首页。用「分流测试」检查匹配结果和接待比例，预览不占轮次。权重 1 和 3 表示每 4 位新访客各接待 1 位和 3 位。同一访客分组绑定。

#### 导入接待范围

在 Server 目录加载对应环境的 WA_DATABASE_URL，运行 `npm run wa:build`，然后用 `node dist/wa/importRoutes.js` 只读预览当前版本、路由、状态和权重。lumi、stellar 匹配 `/dental` 及其子页和 `/dental-implant`，两位 Iris 的路由留空。按号码沿用已保存的权重，新号码初始权重为 1。

缺失的号码需要先在接待后台登记。四个号码均已启用，且无其他启用账号时，重新预览，在获准切换的环境中运行 `node dist/wa/importRoutes.js --apply <预览版本号>`。只将占位参数替换为数字，不带尖括号。配置变更会使旧预览失效。该操作切换到权重轮询，服务启动不会自动导入。也可以在后台逐项维护路由及权重。

#### 预填与统计

预填消息开头显示来源码（例如 [UK-IMP]）。国家优先取两位 country，缺省按 en、zh、id、ms 映射到 UK、CN、ID、MY。种植牙为 IMP，其他牙科为 DEN，肿瘤、疾病与技术及 Why China 为 ONC，其他为 GEN。自定义正文也对客户可见，不要填写追踪参数或患者信息。登录接待后台后，在「数据统计 → 点击明细」中按接待号码和北京时间核对来源。以下示例只在后台和授权导出中展示。

> 【独立站】Facebook 付费广告<br>
> 种植牙落地页（英文） → 右上角咨询按钮<br>
> 广告活动 · 1218-my-dental-landing

第一行区分独立站和 WhatsApp 直链，第二行显示点击位置，最后一行保留投放时填写的活动名称。直链省略页面和按钮，没填活动名时省略活动行。来源依据链接标记及本次访问保留的渠道信息。同一标签页内换语言可能沿用之前的广告活动。单凭种植牙页的默认标记无法判断广告平台，此时显示“渠道未标注”。

需要对账时展开「查看原始参数」。CSV 保留原列，并在末尾追加来源说明、原始追踪串。服务启动时为点击记录增加可空的 `source_context`，只补充页面语言、渠道和公开路径。历史记录沿用当时已保存的字段，不推测缺失的语言或生成历史追踪串。明细中兼容旧版 HY1 的默认 `channel=meta` 只用于技术对账。

已发消息和已经打开的草稿不会变化。系统只记录站点跳转时的点击，未接入 WhatsApp 收件箱。不要用点击时间推断某位客户的身份或将点击计为实际询盘。普通直链没有客服专用的聊天备注字段。

### 核对步骤

1. 后台 /admin/whatsapp 配置收件邮箱，每行一个。在隔离环境确认全部不可用时显示 503、无 Location、站内出现告警且每个收件人实际收到告警。SMTP 未配置时仅排队，投递失败最多尝试 8 次。投手负责暂停和核对广告。邮件投递不能代替人工核对。
2. 按后台保存的号码、状态、适用路由和分配方式接待。运营方负责确认号码能否正常使用。技术故障用“技术故障”按钮，只有开启自动补位且存在同接待范围的备用号时才补位。日常暂停或平台限制不自动补位。固定号码停用且无合格补位时，所有入口停止跳转，重新指定后恢复。平台限制请先确认影响范围并停用所有受影响号码，按平台要求整改复审。恢复后人工启用。
3. 同一浏览器使用匿名 Cookie，绑定默认从首次分配起 7 天，不因回访续期。修改绑定天数只影响新分配。永久绑定仍受浏览器 Cookie 保留期限约束。3 秒内连点不重复计数。停用或更换号码即失效。固定模式和路由变更即时生效，回访只复用当前可接待该页面的号码。同一人不同设备或缺失 Cookie 可能分别计数。两次没有任何标识的首次直链请求无法判定为同一人。链接预览与自动访问依可识别的请求头过滤。
4. 广告直链使用 /go/wa，可附 utm_source、utm_medium、utm_campaign。网站传入 src=landing 或 site、路由名和按钮标识。只统计服务端分配结果；失败单列。北京时间统计，按匿名标识去重。CSV 包含总计、号码小计、来源分组、点击明细，勿重复相加。没有消息来源，询盘统一显示“未接入”。Meta 原生直聊广告不经过系统。integrations.ts 仅预留类型，没有自动停投或消息接入。
5. 本地验证使用独立数据库 WA_TEST_DATABASE_URL，执行 npm run wa:test，测试自动创建、删除专属随机 schema。客户端构建预览时设置 BASE=http://127.0.0.1:5497 后执行 node scripts/wa-routing-qa.cjs。检查跳转地址、预填文案和号码分配。使用「分流测试」可输入 `/report?lang=zh` 验证中文报告的配置，不必提交真实报告编号。网站不发送测试消息，账号能否收发消息由运营方自行管理。
6. 发布遵守 ECS_UPDATE.md 和客户端 docs/deployment.md。若使用新独立组件，先登记部署路径、备份与保留策略，切换前建立可用回退版本。验证服务、双域名、公网缓存、权限及邮件后仅对本次更新组件执行 plan、verified、再次 plan 和健康检查。回退时先恢复前端，再恢复代理和服务，保留数据库。
