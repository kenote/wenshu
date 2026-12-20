# 文枢

文枢第一版只提供前后端分离的运行骨架，没有登录、文章、栏目、发布、媒体库、评论、搜索或权限。

## 服务

| 服务 | 是什么 | 地址 |
| --- | --- | --- |
| web | Nuxt 4（Vue 3）前端。`/` 服务端渲染，`/admin` 与 `/admin/**` 由 `routeRules` 关闭 SSR，在浏览器里渲染。 | http://localhost:3000 |
| api | Fastify HTTP API，只用 TypeScript，不渲染页面。 | http://localhost:3001 |
| db | PostgreSQL 16。只把空库拉起来给 api 连接，没有业务表。 | 仅 Compose 网络内的 `db:5432` |

数据库名、用户、密码都是 `wenshu`。api 在 Compose 里的连接串是 `postgres://wenshu:wenshu@db:5432/wenshu`。数据库端口不映射到宿主机。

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

Compose 把该变量设为 `http://localhost:3001`，这是浏览器访问 api 的地址。页面目前不请求接口，只把这个地址接到运行时配置上。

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

下面三条命令在仓库根目录执行，不依赖 Docker。需要本机 Node.js 22。首次先安装依赖：

```bash
npm install
```

然后：

```bash
npm run lint
npm run typecheck
npm run test
```

`lint` 用 ESLint 检查 `web` 和 `api`。`typecheck` 用 `nuxt typecheck` 检查 `web`，用 `tsc --noEmit` 检查 `api`。`test` 只跑一个与业务无关的 Node 自带测试。
