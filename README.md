# 文枢

文枢目前提供前后端分离的运行骨架、管理员登录，以及登录后的栏目和文章管理。没有媒体库、评论、搜索、注册或角色权限。前台不展示文章。

## 服务

| 服务 | 是什么 | 地址 |
| --- | --- | --- |
| web | Nuxt 4（Vue 3）前端。`/` 服务端渲染，`/admin` 与 `/admin/**` 由 `routeRules` 关闭 SSR，在浏览器里渲染。 | http://localhost:3000 |
| api | Fastify HTTP API，只用 TypeScript，不渲染页面。 | http://localhost:3001 |
| db | PostgreSQL 16。api 启动时创建 `admins`、`sessions`、`columns` 和 `articles`。 | 仅 Compose 网络内的 `db:5432` |

数据库名、用户、密码都是 `wenshu`。api 在 Compose 里的连接串是 `postgres://wenshu:wenshu@db:5432/wenshu`。数据库端口不映射到宿主机。

## 管理员

数据库里还没有管理员时，api 启动时用环境变量创建第一个账号。`ADMIN_EMAIL` 会去掉首尾空白并转成小写后写入 `admins.email`。这一列继续保存账号字符串，不改列名。密码只用 Node 自带的 scrypt 哈希写入 `admins.password_hash`，不保存明文。

| 变量 | 作用 | Compose 里的本地默认值 |
| --- | --- | --- |
| `ADMIN_EMAIL` | 第一个管理员的账号，写入 `admins.email` | `admin@wenshu.local` |
| `ADMIN_PASSWORD` | 第一个管理员的密码 | `wenshu-admin` |

已经有管理员时，不会覆盖密码，也不会再创建管理员。这两个变量没有写进 TypeScript 或 JavaScript 源码。在 Compose 之外运行 api 时，需要自己设置它们和 `DATABASE_URL`。没有管理员且变量缺失或不可用时，api 仍会启动，但不会创建账号，日志里会记录错误。

会话写在 `sessions`。发给浏览器的令牌是随机串，表里只存它的 SHA-256 哈希和过期时间（7 天）。退出会删除该会话，原来的令牌不能再使用。过期会话同样无效。

## 登录

浏览器和 API 不在同一个端口，所以使用 `Authorization: Bearer` 令牌，不使用依赖同站 Cookie 的会话。

`POST /auth/login`，正文 JSON 是 `account` 和 `password`。`account` 会去掉首尾空白并转成小写，再和 `admins.email` 比较，不检查邮箱格式。成功时 HTTP 200，正文 `{ "token": "<明文令牌>" }`。账号不存在或密码错误都是 HTTP 401，正文 `{ "error": "unauthorized" }`，响应不区分是哪一个错。缺少这两个字段，或字段不是字符串时，HTTP 400，正文 `{ "error": "bad request" }`。

登录接口给浏览器跨端口调用使用，响应包含 `Access-Control-Allow-Origin: *`。`/health` 不带这个头。

`POST /auth/logout`，请求头 `Authorization: Bearer <令牌>`。成功时 HTTP 204。没有令牌、令牌错误、令牌过期或已经退出，都是 HTTP 401。

`GET /auth/me` 使用同一请求头。成功时 HTTP 200，正文 `{ "account": "<账号>" }`。没有令牌、令牌错误、令牌过期或已经退出，都是 HTTP 401。

`/admin` 关闭了服务端渲染。未登录时只有居中的登录卡片，字段是账号和密码，没有顶栏和侧栏。登录成功后进入文章列表。桌面宽度达到 1024px 时，左侧栏常驻，右侧是不随内容滚动的顶栏：顶栏左侧是「栏目」或「文章」，右侧是文章筛选、新建、当前账号和退出。栏目页不显示筛选。窄于 1024px 时侧栏收成抽屉，顶栏有「菜单」。只有内容区滚动。退出后回到没有侧栏的登录卡片，并清掉令牌。令牌保存在浏览器的 `localStorage`（键名 `wenshu.admin.token`）。页面请求 API 时带上 `Authorization`。API 根地址只用 `runtimeConfig.public.apiBase`。前台 `/` 仍然是服务端渲染的空页面，不请求文章接口，也不列出文章。

```bash
curl -sS -H 'Content-Type: application/json' \
  -d '{"account":"admin@wenshu.local","password":"wenshu-admin"}' \
  http://localhost:3001/auth/login
```

## 栏目和文章

栏目有名称。名称会去掉首尾空白，去掉后仍为空则 HTTP 400。创建和修改都只接收名称；新栏目的 `sort` 写入默认值 0，修改不改变已有排序。库里的 `sort` 列保留。文章有标题、Markdown 正文和所属栏目。创建和修改请求如果带 `summary` 字段，HTTP 400，不写入该值。新建文章的摘要存空字符串，修改保留库里原来的摘要。一篇文章只属于一个栏目。正文按原文写入 `articles.body`，不转成 HTML。

这些接口都要有效的管理员令牌，请求头是 `Authorization: Bearer <令牌>`。没有令牌或令牌无效时 HTTP 401，正文 `{ "error": "unauthorized" }`，数据库不新增行。不提供不带令牌的公开读取接口。字段不合法时 HTTP 400，正文 `{ "error": "bad request" }`。资源不存在时 HTTP 404，正文 `{ "error": "not found" }`。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `GET` | `/admin/columns` | 栏目列表，按排序和 id 升序 |
| `POST` | `/admin/columns` | 创建栏目。JSON 为 `name`。成功时 HTTP 201，`sort` 为 0 |
| `PATCH` | `/admin/columns/:id` | 修改名称。JSON 为 `name`，不改变 `sort` |
| `DELETE` | `/admin/columns/:id` | 栏目下没有文章时删除，HTTP 204。还有文章时 HTTP 409，正文 `{ "error": "conflict" }`，文章不删除 |
| `GET` | `/admin/articles` | 文章列表。查询参数 `status` 可以是 `draft` 或 `published`；不带则返回全部 |
| `POST` | `/admin/articles` | 创建文章。JSON 为 `title`、`body`、`columnId`，不接收 `summary`。新文章状态是 `draft`，摘要为空字符串，`publishedAt` 为 `null`。成功时 HTTP 201 |
| `PATCH` | `/admin/articles/:id` | 修改标题、正文和所属栏目，不接收 `summary`，也不改变原来的摘要。不改变状态，也不能靠它发布 |
| `DELETE` | `/admin/articles/:id` | 删除文章，HTTP 204 |
| `POST` | `/admin/articles/:id/publish` | 状态变为 `published`，并写入发布时间。已经发布时保留原来的发布时间 |
| `POST` | `/admin/articles/:id/unpublish` | 状态变为 `draft`，发布时间改为 `null` |

栏目 JSON 是 `{ "id", "name", "sort" }`。文章 JSON 是 `{ "id", "title", "summary", "body", "columnId", "status", "publishedAt" }`。`id` 和 `columnId` 是字符串。列表是 JSON 数组。

这些接口和登录一样带 `Access-Control-Allow-Origin: *`，供另一个端口上的后台页面调用。`/health` 仍然不带这个头。

后台登录后，栏目和文章在侧栏对应的内容区里管理。栏目表格只有名称和操作。新建、编辑用弹窗，只有名称；删除前先确认。删除被拒绝时页面显示失败，栏目和文章都还在。文章表格是标题、栏目、状态和操作，不显示摘要。筛选在顶栏，有全部、草稿和已发布。草稿行可以编辑、发布和删除；已发布行可以编辑、撤回到草稿和删除。正文用至少 10 行的 Markdown 文本框编辑，不做富文本。没有栏目时不能保存文章。

## 用 Docker 启动

在仓库根目录执行：

```bash
docker compose up -d --build
docker compose ps
```

三个服务名是 `web`、`api`、`db`。web 容器监听 3000，api 容器监听 3001，Compose 把它们映射到宿主机的相同端口。若宿主机端口已被占用，只改映射左侧的宿主机端口。

停止并移除容器：

```bash
docker compose down
```

## API 地址

前端不引用 `api/` 里的代码。API 地址只来自 Nuxt `runtimeConfig.public.apiBase`，运行时用环境变量 `NUXT_PUBLIC_API_BASE` 覆盖。

Compose 把该变量设为 `http://localhost:3001`，这是浏览器访问 api 的地址。前台页面不请求接口，只把这个地址接到运行时配置上。后台页面用这个地址调用登录接口。

## 健康检查

`GET http://localhost:3001/health` 用 `pg` 执行 `SELECT 1`。

- 查通：HTTP 200，正文 `{"postgres":"connected"}`
- 没有连接串或查询失败：HTTP 503，正文 `{"postgres":"disconnected"}`

```bash
curl -sS http://localhost:3001/health
curl -sS http://localhost:3000/
curl -sS http://localhost:3000/admin
```

`/` 的 HTML 里有前台正文。`/admin` 的首屏 HTML 不包含后台正文。

## 检查命令

下面三条命令在仓库根目录执行。需要本机 Node.js 22。`npm run test` 里的认证测试还需要本机 Docker。首次先安装依赖：

```bash
npm install
```

然后：

```bash
npm run lint
npm run typecheck
npm run test
```

`lint` 用 ESLint 检查 `web` 和 `api`。`typecheck` 用 `nuxt typecheck` 检查 `web`，用 `tsc --noEmit` 检查 `api`。`test` 会先编译 `api`，再跑 Node 自带测试。其中脚手架测试不访问数据库。认证测试和栏目文章测试各自临时启动一个 Postgres 16 容器，走真实的 SQL 和接口，结束时删除该容器。它们使用自己的账号，不使用上面的本地默认管理员。
