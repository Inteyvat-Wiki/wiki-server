# Wiki 后端 HTTP API

以下路径相对于同一个 Wiki 站点。本地开发地址默认 `http://localhost:4000`。公开接口用于**读取已经发布的资料**，不是 genshin-db 原始查询接口。管理接口仅供可信发布端使用。部署、数据目录及反向代理见[网站 README](https://github.com/Inteyvat-Wiki/wiki#readme)。

## 从目录查一条资料

```sh
curl -fsS 'http://localhost:4000/api/characters?lang=zh_hans'
curl -fsS 'http://localhost:4000/api/character/hu_tao?lang=en'
```

普通栏目目录返回页面数组。`id` 是 **Wiki 页面 ID**；`items` 是该页面的条目 ID，`related_items` 是关联成员。分组页可以包含多个成员，不能把显示标题、游戏数字 ID 或组 ID 一律传给详情接口。目录行另有 `name`、`icon`、`show` 和栏目特有的筛选字段。详情按单个**条目 ID**读取，返回结构随栏目变化，无统一的 `data` 外壳。公开 TypeScript 定义为 [wiki-contracts/api](https://github.com/Inteyvat-Wiki/wiki-contracts/blob/HEAD/src/api.ts) 的 `ContentPages<C>`、`DisplayResponse<C>` 等；不要用落盘的 `/export` 类型代替 HTTP 类型。

| 栏目 (`category`) | GET 目录 | GET 条目 |
| --- | --- | --- |
| 角色 `character` | `/api/characters` | `/api/character/:id` |
| 武器 `weapon` | `/api/weapons` | `/api/weapon/:id` |
| 圣遗物 `artifact` | `/api/artifacts` | `/api/artifact/:id` |
| 材料 `material` | `/api/materials` | `/api/material/:id` |
| 书籍 `book` | `/api/books` | `/api/book/:id` |
| 阅读物 `readable` | `/api/readables` | `/api/readable/:id` |
| 生物志 `living_being` | `/api/living-beings` | `/api/living-being/:id` |
| 地理志 `geography` | `/api/geographies` | `/api/geography/:id` |
| 章节组 `chapter_group` | `/api/chapter-groups` | `/api/chapter-group/:id` |
| 任务 `task` | `/api/tasks` | `/api/task/:id` |
| NPC `npc` | `/api/npcs` | `/api/npc/:id` |
| 任务道具 `quest_item` | `/api/quest-items` | `/api/quest-item/:id` |
| 尘歌壶 `serenitea` | `/api/archive/serenitea` | `/api/archive/serenitea/:id` |
| 七圣召唤 `tcg` | `/api/archive/tcg` | `/api/archive/tcg/:id` |
| 千星奇域 `miliastra` | `/api/archive/miliastra` | `/api/archive/miliastra/:id` |
| 杂项 `misc` | `/api/misc` | `/api/misc/:id` |
| 装扮 `outfit` | `/api/outfits` | `/api/outfit/:id` |

- `lang` 可选 `zh_hans`、`zh_hant`、`de`、`en`、`es`、`fr`、`id`、`it`、`ja`、`ko`、`pt`、`ru`、`th`、`tr`、`vi`。缺省或不支持的请求值回退简体中文；已支持语言若缺少数据文件，不会改读英文数据。Wiki 界面和派生标签可使用英文补齐。`settings` 是 **URL 编码的 JSON 字符串**，可指定 `traveller`（`aether` 空 / `lumine` 荧）、`traveller_name`、`wanderer_name`、`littleone_name`。名称留空使用当前语言默认值。例如：`curl -G 'http://localhost:4000/api/task/ID' --data-urlencode 'settings={"traveller":"lumine","traveller_name":"星"}'`。
- `GET /api/menu`：取得站点菜单。`GET /api/inline-link/:category/:name`：取得普通内联链接目标的简要信息（`name` 和可选 `icon`），不是完整详情。内联类别采用[内联链接协议](https://github.com/Inteyvat-Wiki/wiki-contracts/blob/HEAD/src/inline_link.ts)，不等同于表中数据文件夹名。地图定位链接不走此接口。
- 图片用响应中的 `/images/…` 原地址读取（支持 GET/HEAD 和条件请求），不要从标题推算文件名。

## 地图

| GET 路径 | 内容及参数 |
| --- | --- |
| `/api/map/scenes` | 场景索引，从 `scenes[].id` 选择场景。 |
| `/api/map/scenes/:id` | 单个场景的地图、地点、标记、图层与条件；可带页内查询参数。 |
| `/api/map/catalogue` | 地图记录分页：`id` 精确选记录，`kind` 筛类型，`search` 过滤候选，`offset` 为非负整数。返回 `{schema,total,offset,items}`，每批最多 40 条。`q` 是对返回记录逐项标出命中，含义不同于 `search`。 |
| `/api/map/task_dependencies` | 地图条件所用的任务步骤依赖。 |

`/map?place=地点ID` 和 `/map?scene=场景ID&x=X&z=Z` 是**网站导航 URL**，不是 API。旧手工地图接口 `/api/maps`、`/api/map/map_conditions`、`/api/map/mapback/:name`、`/api/map/maplayer/:name` 已退役，返回 410。

地图的 `condition` / `labelVariants[].condition` / `maskConditions[].rules[].when` 与任务、NPC 对话共用后缀条件表达式（`[A, B, "and"]` 或 `[A, "not"]`）。地图展示条件使用 `selected`、`constant`、`unknown` 操作数，遮罩规则可引用任务步骤、数字和布尔值。缺少输入不等于条件不成立；任务、NPC、地图各自在当前浏览上下文中提供值，不会同步进度。已落盘的旧地图条件树在读取时转成新格式，API 只返回后缀表达式。

## 搜索：全站与页内

两种查询均搜索指定的**详情字段**，不搜索目录行。没在前端展开的对话分支也可以命中。字面查询不区分大小写，统一 Unicode NFC 与空白；`regex=1` 开启区分大小写的 RE2 风格正则，不支持环视和反向引用，只返回非空匹配。`q` 最长 128 个 Unicode 码点。用 URL 参数编码器传值：例如 `{#0}` 中的 `#` 不能裸写在 URL 里，否则浏览器会把后半段当作片段。

三个名称槽位：`{#0}` 旅行者、`{#1}` 流浪者、`{#2}` 小家伙。匹配发生在模板上，**之后**按设置代入名称并重新计算显示区间；查玩家自定义名字并不等于查槽位。字面查询不接受残缺的槽位。下标是从 0 开始的 **Unicode 码点**半开区间 `[start,end)`，不是 UTF-8 字节或 JavaScript UTF-16 索引。用 `Array.from(text).slice(start,end).join('')` 可以取出命中原文。

**页内**：在条目、地图场景或地图记录请求上加 `q`，例如 `/api/character/hu_tao?lang=zh_hans&q=胡桃`。无命中就不附加搜索字段。命中时会返回：

| 字段 | 解释 |
| --- | --- |
| `match_paths`、`match_texts` | 每个字段一条，二者一一对应；路径中对象键为字符串、数组下标为数字；文本是去掉显示标记后的可见文字。 |
| `matches` | 每次出现一条 `{path,start,end}`，即使路径相同也重复列出；区间相对于该路径的 `match_texts`。 |
| `match_templates` | 可选；当名称替换改变文本时提供对应模板，`null` 表示与显示文本相同。 |

路径相对于各自的返回对象，不相对于整页 DOM。服务端不在文本内插入高亮标签。分组页分别查询成员；网站链接的 `#hit=2` 是第 2 次出现，由浏览器处理，不是 HTTP 参数。

**全站**：`GET /api/search` 需要 `q`，可另传 `lang`、`settings`、`regex` 和以下参数：

| 参数 | 作用 |
| --- | --- |
| `category` | 限制到上表的栏目键或 `map`；省略时跨栏目。 |
| `traveller` | `aether` 或 `lumine`；优先于 `settings.traveller`，均未提供时用 `aether`。 |
| `view=differences` | 只返回两主角命中**字段路径**不同的部分；同一路径的内容、位置或次数不同不单列。 |
| `limit`、`offset` | 按页面分页，默认 20、0；范围是 1–100、0–1,000,000。 |

```sh
curl -fsSG 'http://localhost:4000/api/search' --data-urlencode 'q={#0}' --data 'lang=zh_hans&category=task&limit=5'
```

响应为 `{indexRelease,stale,limit,offset,hasMore,results}`。每个结果有 `category,pageId,name,href,fields`；每个字段有 `kind`（`item|scene|record`）、`objectId,path,text,ranges,variants`。`ranges` 列出该字段的全部命中，`variants` 位掩码为 1=空、2=荧、3=两者。`stale` 表示结果来自先前的数据 release。

**从全站跳到页内**：`GET /api/search/locate` 接受 `q,category,page,field,occ`，可指定 `lang,regex,traveller`；地图使用 `scene` 或 `place` 等定位参数和可选 `record`。`page` 为普通栏目的页面 ID；`field` 是 `JSON.stringify([kind,objectId,...path])`，`occ` 是该字段内**从 1 开始**的出现序号。用 `URLSearchParams` 编码。返回 `{"hit":2}` 或 `{"hit":null}`，再组成 `href?q=…#hit=2`；不要拿个性化文本的字符下标当页内序号。

## 管理接口

所有接口要求 `Authorization: Bearer <WIKI_UPLOAD_TOKEN>`；不接受 Cookie、Origin 或查询字符串。只从受信服务端、HTTPS 管理入口或回环隧道调用。参考 Nginx 配置对公网隐藏这些路由。

| 方法与路径 | 返回／作用 |
| --- | --- |
| `GET /api/admin/data` | `{schema,releaseId,limits}`。未发布时 `releaseId` 为 `null`。 |
| `POST /api/admin/data` | 上传完整快照，成功返回 `{schema,releaseId,fileCount,totalBytes}`。从前次 GET 取 releaseId（首次为 `none`），放入 `x-wiki-base-release`；不是 multipart 或 zip。通常应直接用 [wiki-release 发布客户端](https://github.com/Inteyvat-Wiki/wiki-release#readme)。 |
| `GET /api/admin/search` | 查询 `current,index,ready,fresh,buildingHere,failedRelease` 等状态。`ready` 表示已有索引，`fresh` 才表示匹配当前 release 与索引格式。 |
| `POST /api/admin/search` | 请求强制重建，返回 HTTP 202 和 `{scheduled}`；随后轮询 GET 直到建库完成。 |

自制上传客户端须遵循 [upload 定义](https://github.com/Inteyvat-Wiki/wiki-contracts/blob/HEAD/src/upload.ts)：Content-Type 为 `application/vnd.inteyvat-wiki.data-bundle`，依次发送 `INTEYVAT-WIKI-DATA/1\n`、4 字节大端清单长度、原始 UTF-8 清单、按清单顺序的所有文件字节、32 字节清单 SHA-256 原始摘要，然后 EOF。releaseId 为同一摘要的小写十六进制。不得压缩、拼接第二个包或仅发送本轮改动的文件。

新上传必须提供全部 15 种语言的目录、条目和地图数据，且各语言的 ID 与分组成套对应。默认上限为 600,000 个文件、128 MiB 清单、256 MiB 单文件及 20 GiB 文件总量；以 `GET /api/admin/data` 返回的实际限制为准，两端须使用同版契约。

**常见错误**：400 表示查询或请求格式有误；404 表示目标不存在或管理路由被代理隐藏；401 表示凭证错误；503 可表示管理接口未启用或搜索索引尚不可用。上传缺少基线返回 428，基线变化或并发发布返回 409；不要自动重试覆盖其他发布。全站正则超过处理预算返回 422，请缩小范围或表达式。
