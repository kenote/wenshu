# web

Nuxt 4 frontend for 文枢. Pages do not import the `api/` package.

`runtimeConfig.public.apiBase` is the API address. Set `NUXT_PUBLIC_API_BASE` to override it.

`/admin` signs in through that address with a bearer token stored in the browser. After login, a header and a sidebar switch the main area between column management and article management. It does not import `api/`. The public page does not request or list articles.

See the repository root README for how to start the stack.
