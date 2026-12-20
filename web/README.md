# web

Nuxt 4 frontend for 文枢. Pages do not import the `api/` package.

`runtimeConfig.public.apiBase` is the API address. Set `NUXT_PUBLIC_API_BASE` to override it.

`/admin` signs in through that address with a bearer token stored in the browser, then manages columns and articles. It does not import `api/`. The public page does not request or list articles.

See the repository root README for how to start the stack.
