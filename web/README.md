# web

Nuxt 4 frontend for 文枢. Pages do not import the `api/` package.

`runtimeConfig.public.apiBase` is the API address. Set `NUXT_PUBLIC_API_BASE` to override it.

`/admin` signs in through that address with a bearer token stored in the browser. It does not import `api/`.

See the repository root README for how to start the stack.
