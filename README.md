# 文枢

文枢目前提供前后端分离的运行骨架，以及管理员登录。没有文章、栏目、发布、媒体库、评论、搜索或角色权限。

## 服务

| 服务 | 是什么 | 地址 |
| --- | --- | --- |
| web | Nuxt 4（Vue 3）前端。`/` 服务端渲染，`/admin` 与 `/admin/**` 由 `routeRules` 关闭 SSR，在浏览器里渲染。 | http://localhost:3000 |
| api | Fastify HTTP API，只用 TypeScript，不渲染页面。 | http://localhost:3001 |
| db | PostgreSQL 16。api 启动时创建 `admins` 和 `sessions`。 | 仅 Compose 网络内的 `db:5432` |

数据库名、用户、密码都是 `wenshu`。api 在 Compose 里的连接串是 `postgres://wenshu:wenshu@db:5432/wenshu`。数据库端口不映射到宿主机。

## 管理员

数据库里还没有管理员时，api 启动时用环境变量创建第一个账号。邮箱会去掉首尾空白并转成小写后保存。密码只用 Node 自带的 scrypt 哈希写入 `admins.password_hash`，不保存明文。

| 变量 | 作用 | Compose 里的本地默认值 |
| --- | --- | --- |
| `ADMIN_EMAIL` | 第一个管理员的邮箱 | `admin@wenshu.local` |
| `ADMIN_PASSWORD` | 第一个管理员的密码 | `wenshu-admin` |

已经有管理员时，不会覆盖密码，也不会再创建管理员。这两个变量没有写进 TypeScript 或 JavaScript 源码。在 Compose 之外运行 api 时，需要自己设置它们和 `DATABASE_URL`。没有管理员且变量缺失或不可用时，api 仍会启动，但不会创建账号，日志里会记录错误。

会话写在 `sessions`。发给浏览器的令牌是随机串，表里只存它的 SHA-256 哈希和过期时间（7 天）。退出会删除该会话，原来的令牌不能再使用。过期会话同样无效。

## 登录

浏览器和 API 不在同一个端口，所以使用 `Authorization: Bearer` 令牌，不使用依赖同站 Cookie 的会话。

`POST /auth/login`，正文 JSON 是 `email` 和 `password`。成功时 HTTP 200，正文 `{ "token": "<明文令牌>" }`。邮箱或密码错误都是 HTTP 401，正文 `{ "error": "unauthorized" }`，响应不区分是哪一个错。缺少这两个字段，或字段不是字符串时，HTTP 400，正文 `{ "error": "bad request" }`。

登录接口给浏览器跨端口调用使用，响应包含 `Access-Control-Allow-Origin: *`。`/health` 不带这个头。

`POST /auth/logout`，请求头 `Authorization: Bearer <令牌>`。成功时 HTTP 204。没有令牌、令牌错误、令牌过期或已经退出，都是 HTTP 401。

`GET /auth/me` 使用同一请求头。成功时 HTTP 200，正文 `{ "email": "<邮箱>" }`。没有令牌、令牌错误、令牌过期或已经退出，都是 HTTP 401。

`/admin` 关闭了服务端渲染。未登录时显示邮箱、密码和登录按钮。登录成功后显示当前邮箱和退出按钮。退出后回到登录表单。令牌保存在浏览器的 `localStorage`（键名 `wenshu.admin.token`）。页面请求 API 时带上 `Authorization`。API 根地址只用 `runtimeConfig.public.apiBase`。前台 `/` 仍然是服务端渲染的空页面，没有登录。

```bash
curl -sS -H 'Content-Type: application/json' \
  -d '{"email":"admin@wenshu.local","password":"wenshu-admin"}' \
  http://localhost:3001/auth/login
```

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

`lint` 用 ESLint 检查 `web` 和 `api`。`typecheck` 用 `nuxt typecheck` 检查 `web`，用 `tsc --noEmit` 检查 `api`。`test` 会先编译 `api`，再跑 Node 自带测试。其中脚手架测试不访问数据库。认证测试会临时启动一个 Postgres 16 容器，走真实的登录和会话，结束时删除该容器。认证测试使用自己的账号，不使用上面的本地默认管理员。
