<template>
  <main
    v-if="!currentEmail"
    class="login"
  >
    <section class="login-card">
      <h1>文枢后台</h1>
      <el-form
        class="login-form"
        label-position="top"
        @submit.prevent="onLogin"
      >
        <el-form-item label="邮箱">
          <el-input
            v-model="emailInput"
            type="email"
            name="email"
            autocomplete="username"
            required
          />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="password"
            type="password"
            name="password"
            autocomplete="current-password"
            required
          />
        </el-form-item>
        <el-form-item>
          <el-button
            class="login-submit"
            type="primary"
            native-type="submit"
            :disabled="pending"
            :loading="pending"
          >
            登录
          </el-button>
        </el-form-item>
      </el-form>
      <p
        v-if="errorMessage"
        class="login-error"
      >
        {{ errorMessage }}
      </p>
    </section>
  </main>
  <div
    v-else
    class="admin-shell"
  >
    <aside class="admin-aside">
      <div class="admin-brand">
        文枢
      </div>
      <el-menu
        class="admin-menu"
        :default-active="section"
        @select="onSelectSection"
      >
        <el-menu-item index="columns">
          <el-icon>
            <Folder />
          </el-icon>
          <span>栏目</span>
        </el-menu-item>
        <el-menu-item index="articles">
          <el-icon>
            <Document />
          </el-icon>
          <span>文章</span>
        </el-menu-item>
      </el-menu>
    </aside>
    <div class="admin-column">
      <header class="admin-toolbar">
        <h2>{{ section === 'columns' ? '栏目' : '文章' }}</h2>
        <div class="toolbar-actions">
          <el-radio-group
            v-if="section === 'articles'"
            v-model="articleFilter"
            @change="onArticleFilterChange"
          >
            <el-radio-button value="">
              全部
            </el-radio-button>
            <el-radio-button value="draft">
              草稿
            </el-radio-button>
            <el-radio-button value="published">
              已发布
            </el-radio-button>
          </el-radio-group>
          <el-button
            v-if="section === 'columns'"
            type="primary"
            :disabled="contentPending"
            @click="openCreateColumn"
          >
            新建栏目
          </el-button>
          <el-button
            v-else
            type="primary"
            :disabled="contentPending"
            @click="openCreateArticle"
          >
            新建文章
          </el-button>
          <span class="admin-email">{{ currentEmail }}</span>
          <el-button
            :disabled="pending"
            @click="onLogout"
          >
            退出
          </el-button>
        </div>
      </header>
      <div class="admin-content">
        <section
          v-if="section === 'columns'"
          class="panel"
        >
          <p
            v-if="errorMessage"
            class="panel-message"
          >
            {{ errorMessage }}
          </p>
          <el-text
            v-if="columnMessage"
            class="panel-message"
            type="danger"
            tag="p"
          >
            {{ columnMessage }}
          </el-text>
          <el-table
            :data="columns"
            empty-text="还没有栏目"
          >
            <el-table-column
              prop="name"
              label="名称"
            />
            <el-table-column
              prop="sort"
              label="排序"
              width="120"
            />
            <el-table-column
              label="操作"
              width="200"
            >
              <template #default="{ row }">
                <el-button
                  size="small"
                  :disabled="contentPending"
                  @click="openEditColumn(row)"
                >
                  编辑
                </el-button>
                <el-button
                  size="small"
                  type="danger"
                  :disabled="contentPending"
                  @click="onDeleteColumn(row)"
                >
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-dialog
            v-model="columnDialogVisible"
            :title="editingColumnId ? '编辑栏目' : '新建栏目'"
            width="480px"
            append-to-body
            :before-close="beforeCloseDialog"
            @closed="onColumnDialogClosed"
          >
            <el-text
              v-if="columnFormMessage"
              type="danger"
              tag="p"
            >
              {{ columnFormMessage }}
            </el-text>
            <el-form
              class="dialog-form"
              label-position="top"
              @submit.prevent="onSaveColumn"
            >
              <el-form-item label="名称">
                <el-input
                  v-model="columnName"
                  name="column-name"
                />
              </el-form-item>
              <el-form-item label="排序">
                <el-input-number
                  v-model="columnSort"
                  :step="1"
                  :step-strictly="true"
                />
              </el-form-item>
            </el-form>
            <template #footer>
              <el-button
                :disabled="contentPending"
                @click="closeColumnDialog"
              >
                取消
              </el-button>
              <el-button
                type="primary"
                :disabled="contentPending"
                :loading="contentPending"
                @click="onSaveColumn"
              >
                保存
              </el-button>
            </template>
          </el-dialog>
        </section>

        <section
          v-else
          class="panel"
        >
          <p
            v-if="errorMessage"
            class="panel-message"
          >
            {{ errorMessage }}
          </p>
          <el-text
            v-if="articleMessage"
            class="panel-message"
            type="danger"
            tag="p"
          >
            {{ articleMessage }}
          </el-text>
          <el-table
            :data="articles"
            empty-text="还没有文章"
          >
            <el-table-column
              prop="title"
              label="标题"
            />
            <el-table-column
              label="栏目"
              width="160"
            >
              <template #default="{ row }">
                {{ columnLabel(row.columnId) }}
              </template>
            </el-table-column>
            <el-table-column
              label="状态"
              width="120"
            >
              <template #default="{ row }">
                <el-tag :type="row.status === 'published' ? 'success' : 'info'">
                  {{ statusLabel(row.status) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column
              label="发布时间"
              width="200"
            >
              <template #default="{ row }">
                {{ formatPublishedAt(row.publishedAt) }}
              </template>
            </el-table-column>
            <el-table-column
              label="操作"
              width="280"
            >
              <template #default="{ row }">
                <el-button
                  size="small"
                  :disabled="contentPending"
                  @click="openEditArticle(row)"
                >
                  编辑
                </el-button>
                <el-button
                  size="small"
                  :disabled="contentPending || row.status === 'published'"
                  @click="onPublish(row)"
                >
                  发布
                </el-button>
                <el-button
                  size="small"
                  :disabled="contentPending || row.status === 'draft'"
                  @click="onUnpublish(row)"
                >
                  撤回
                </el-button>
                <el-button
                  size="small"
                  type="danger"
                  :disabled="contentPending"
                  @click="onDeleteArticle(row)"
                >
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-dialog
            v-model="articleDialogVisible"
            :title="editingArticleId ? '编辑文章' : '新建文章'"
            width="640px"
            append-to-body
            :before-close="beforeCloseDialog"
            @closed="onArticleDialogClosed"
          >
            <el-text
              v-if="articleFormMessage"
              type="danger"
              tag="p"
            >
              {{ articleFormMessage }}
            </el-text>
            <el-form
              class="dialog-form"
              label-position="top"
              @submit.prevent="onSaveArticle"
            >
              <el-form-item label="标题">
                <el-input
                  v-model="articleTitle"
                  name="article-title"
                />
              </el-form-item>
              <el-form-item label="摘要">
                <el-input
                  v-model="articleSummary"
                  type="textarea"
                  :rows="3"
                />
              </el-form-item>
              <el-form-item
                class="article-body"
                label="正文"
              >
                <el-input
                  v-model="articleBody"
                  type="textarea"
                  :rows="8"
                />
              </el-form-item>
              <el-form-item label="栏目">
                <el-select
                  v-model="articleColumnId"
                  placeholder="选择栏目"
                >
                  <el-option
                    v-for="column in columns"
                    :key="column.id"
                    :label="column.name"
                    :value="column.id"
                  />
                </el-select>
              </el-form-item>
            </el-form>
            <template #footer>
              <el-button
                :disabled="contentPending"
                @click="closeArticleDialog"
              >
                取消
              </el-button>
              <el-button
                type="primary"
                :disabled="contentPending"
                :loading="contentPending"
                @click="onSaveArticle"
              >
                保存
              </el-button>
            </template>
          </el-dialog>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Document, Folder } from '@element-plus/icons-vue'
import { onMounted, onUnmounted, ref, useRuntimeConfig } from '#imports'

if (import.meta.client) {
  document.documentElement.classList.add('dark')
}

const tokenStorageKey = 'wenshu.admin.token'
const apiBase = useRuntimeConfig().public.apiBase
const currentEmail = ref('')
const emailInput = ref('')
const password = ref('')
const errorMessage = ref('')
const pending = ref(false)
const contentPending = ref(false)

type Column = {
  id: string
  name: string
  sort: number
}

type ArticleStatus = 'draft' | 'published'

type Article = {
  id: string
  title: string
  summary: string
  body: string
  columnId: string
  status: ArticleStatus
  publishedAt: string | null
}

type RequestFailure = 'unauthorized' | 'network'

const columns = ref<Column[]>([])
const articles = ref<Article[]>([])
const columnMessage = ref('')
const articleMessage = ref('')
const columnFormMessage = ref('')
const articleFormMessage = ref('')
const columnName = ref('')
const columnSort = ref<number | null | undefined>(0)
const editingColumnId = ref<string | null>(null)
const columnDialogVisible = ref(false)
const articleTitle = ref('')
const articleSummary = ref('')
const articleBody = ref('')
const articleColumnId = ref('')
const editingArticleId = ref<string | null>(null)
const articleDialogVisible = ref(false)
const articleFilter = ref<'' | ArticleStatus>('')
const section = ref<'columns' | 'articles'>('columns')
let articleLoadSeq = 0

function onSelectSection(index: string): void {
  if (index !== 'columns' && index !== 'articles') {
    return
  }
  if (index !== section.value) {
    columnDialogVisible.value = false
    articleDialogVisible.value = false
    resetColumnForm()
    resetArticleForm()
  }
  section.value = index
}

function beforeCloseDialog(done: (cancel?: boolean) => void): void {
  if (contentPending.value) {
    return
  }
  done()
}

function apiUrl(path: string): string {
  return `${apiBase.replace(/\/$/, '')}${path}`
}

function readToken(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const token = (value as { token?: unknown }).token
  return typeof token === 'string' && token ? token : null
}

function readEmail(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const email = (value as { email?: unknown }).email
  return typeof email === 'string' && email ? email : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readColumns(value: unknown): Column[] | null {
  if (!Array.isArray(value)) {
    return null
  }
  const next: Column[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string' || typeof item.sort !== 'number') {
      return null
    }
    next.push({ id: item.id, name: item.name, sort: item.sort })
  }
  return next
}

function readArticles(value: unknown): Article[] | null {
  if (!Array.isArray(value)) {
    return null
  }
  const next: Article[] = []
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      typeof item.title !== 'string' ||
      typeof item.summary !== 'string' ||
      typeof item.body !== 'string' ||
      typeof item.columnId !== 'string' ||
      (item.status !== 'draft' && item.status !== 'published') ||
      !(item.publishedAt === null || typeof item.publishedAt === 'string')
    ) {
      return null
    }
    next.push({
      id: item.id,
      title: item.title,
      summary: item.summary,
      body: item.body,
      columnId: item.columnId,
      status: item.status,
      publishedAt: item.publishedAt,
    })
  }
  return next
}

function failureText(failure: RequestFailure): string {
  return failure === 'network' ? '无法连接接口' : '登录已失效'
}

function clearSession(): void {
  localStorage.removeItem(tokenStorageKey)
  currentEmail.value = ''
  columns.value = []
  articles.value = []
  section.value = 'columns'
  columnDialogVisible.value = false
  articleDialogVisible.value = false
  resetColumnForm()
  resetArticleForm()
}

async function adminRequest(path: string, method: string, body?: unknown): Promise<Response | RequestFailure> {
  const stored = localStorage.getItem(tokenStorageKey)
  if (!stored) {
    clearSession()
    return 'unauthorized'
  }
  try {
    const response = await fetch(apiUrl(path), {
      method,
      headers: {
        Authorization: `Bearer ${stored}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (response.status === 401) {
      clearSession()
      return 'unauthorized'
    }
    return response
  } catch {
    return 'network'
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function loadColumns(): Promise<void> {
  const response = await adminRequest('/admin/columns', 'GET')
  if (typeof response === 'string') {
    columnMessage.value = failureText(response)
    return
  }
  if (!response.ok) {
    columnMessage.value = '无法读取栏目'
    return
  }
  const parsed = readColumns(await readJson(response))
  if (!parsed) {
    columnMessage.value = '无法读取栏目'
    return
  }
  columns.value = parsed
}

async function loadArticles(): Promise<void> {
  const seq = ++articleLoadSeq
  const query = articleFilter.value ? `?status=${articleFilter.value}` : ''
  const response = await adminRequest(`/admin/articles${query}`, 'GET')
  if (seq !== articleLoadSeq) {
    return
  }
  if (typeof response === 'string') {
    articleMessage.value = failureText(response)
    return
  }
  if (!response.ok) {
    articleMessage.value = '无法读取文章'
    return
  }
  const parsed = readArticles(await readJson(response))
  if (!parsed) {
    articleMessage.value = '无法读取文章'
    return
  }
  articles.value = parsed
}

async function loadWorkspace(): Promise<void> {
  await loadColumns()
  await loadArticles()
}

function resetColumnForm(): void {
  editingColumnId.value = null
  columnName.value = ''
  columnSort.value = 0
  columnFormMessage.value = ''
}

function resetArticleForm(): void {
  editingArticleId.value = null
  articleTitle.value = ''
  articleSummary.value = ''
  articleBody.value = ''
  articleColumnId.value = ''
  articleFormMessage.value = ''
}

function closeColumnDialog(): void {
  if (contentPending.value) {
    return
  }
  columnDialogVisible.value = false
}

function closeArticleDialog(): void {
  if (contentPending.value) {
    return
  }
  articleDialogVisible.value = false
}

function onColumnDialogClosed(): void {
  if (columnDialogVisible.value) {
    return
  }
  resetColumnForm()
}

function onArticleDialogClosed(): void {
  if (articleDialogVisible.value) {
    return
  }
  resetArticleForm()
}

function openCreateColumn(): void {
  resetColumnForm()
  columnDialogVisible.value = true
}

function openCreateArticle(): void {
  resetArticleForm()
  articleDialogVisible.value = true
}

function isColumn(value: Record<PropertyKey, unknown>): value is Column {
  return typeof value.id === 'string' && typeof value.name === 'string' && typeof value.sort === 'number'
}

function isArticle(value: Record<PropertyKey, unknown>): value is Article {
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.summary === 'string' &&
    typeof value.body === 'string' &&
    typeof value.columnId === 'string' &&
    (value.status === 'draft' || value.status === 'published') &&
    (value.publishedAt === null || typeof value.publishedAt === 'string')
  )
}

function columnLabel(columnId: string): string {
  return columns.value.find((column) => column.id === columnId)?.name ?? '未知栏目'
}

function statusLabel(status: ArticleStatus): string {
  return status === 'published' ? '已发布' : '草稿'
}

function formatPublishedAt(value: string | null): string {
  if (!value) {
    return '未发布'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString()
}

async function onSaveColumn(): Promise<void> {
  if (contentPending.value) {
    return
  }
  contentPending.value = true
  columnFormMessage.value = ''
  const name = columnName.value.trim()
  if (!name) {
    columnFormMessage.value = '栏目名称不能为空'
    contentPending.value = false
    return
  }
  if (typeof columnSort.value !== 'number' || !Number.isInteger(columnSort.value)) {
    columnFormMessage.value = '排序必须是整数'
    contentPending.value = false
    return
  }
  const columnId = editingColumnId.value
  try {
    const payload = { name, sort: columnSort.value }
    const response = columnId
      ? await adminRequest(`/admin/columns/${columnId}`, 'PATCH', payload)
      : await adminRequest('/admin/columns', 'POST', payload)
    if (typeof response === 'string') {
      columnFormMessage.value = failureText(response)
      return
    }
    if (!response.ok) {
      columnFormMessage.value = '保存栏目失败'
      return
    }
    columnDialogVisible.value = false
    await loadColumns()
  } finally {
    contentPending.value = false
  }
}

function openEditColumn(row: Record<PropertyKey, unknown>): void {
  if (!isColumn(row)) {
    return
  }
  editingColumnId.value = row.id
  columnName.value = row.name
  columnSort.value = row.sort
  columnFormMessage.value = ''
  columnDialogVisible.value = true
}

async function onDeleteColumn(row: Record<PropertyKey, unknown>): Promise<void> {
  if (!isColumn(row)) {
    return
  }
  columnMessage.value = ''
  contentPending.value = true
  try {
    const response = await adminRequest(`/admin/columns/${row.id}`, 'DELETE')
    if (typeof response === 'string') {
      columnMessage.value = failureText(response)
      return
    }
    if (response.status === 409) {
      columnMessage.value = '该栏目下还有文章，不能删除'
      articleFilter.value = ''
      await loadColumns()
      await loadArticles()
      return
    }
    if (!response.ok) {
      columnMessage.value = '删除栏目失败'
      return
    }
    if (editingColumnId.value === row.id) {
      columnDialogVisible.value = false
    }
    await loadColumns()
  } finally {
    contentPending.value = false
  }
}

async function onSaveArticle(): Promise<void> {
  if (contentPending.value) {
    return
  }
  contentPending.value = true
  articleFormMessage.value = ''
  const title = articleTitle.value.trim()
  if (!title) {
    articleFormMessage.value = '文章标题不能为空'
    contentPending.value = false
    return
  }
  if (!articleColumnId.value) {
    articleFormMessage.value = '请选择栏目'
    contentPending.value = false
    return
  }
  const creating = editingArticleId.value === null
  const articleId = editingArticleId.value
  try {
    const payload = {
      title,
      summary: articleSummary.value,
      body: articleBody.value,
      columnId: articleColumnId.value,
    }
    const response = creating
      ? await adminRequest('/admin/articles', 'POST', payload)
      : await adminRequest(`/admin/articles/${articleId}`, 'PATCH', payload)
    if (typeof response === 'string') {
      articleFormMessage.value = failureText(response)
      return
    }
    if (!response.ok) {
      articleFormMessage.value = '保存文章失败'
      return
    }
    articleDialogVisible.value = false
    if (creating) {
      articleFilter.value = ''
    }
    await loadArticles()
  } finally {
    contentPending.value = false
  }
}

function openEditArticle(row: Record<PropertyKey, unknown>): void {
  if (!isArticle(row)) {
    return
  }
  editingArticleId.value = row.id
  articleTitle.value = row.title
  articleSummary.value = row.summary
  articleBody.value = row.body
  articleColumnId.value = row.columnId
  articleFormMessage.value = ''
  articleDialogVisible.value = true
}

async function changeArticleState(article: Article, action: 'publish' | 'unpublish'): Promise<void> {
  articleMessage.value = ''
  contentPending.value = true
  try {
    const response = await adminRequest(`/admin/articles/${article.id}/${action}`, 'POST')
    if (typeof response === 'string') {
      articleMessage.value = failureText(response)
      return
    }
    if (!response.ok) {
      articleMessage.value = action === 'publish' ? '发布失败' : '撤回失败'
      return
    }
    articleFilter.value = action === 'publish' ? 'published' : 'draft'
    if (editingArticleId.value === article.id) {
      articleDialogVisible.value = false
    }
    await loadArticles()
  } finally {
    contentPending.value = false
  }
}

function onPublish(row: Record<PropertyKey, unknown>): void {
  if (!isArticle(row)) {
    return
  }
  void changeArticleState(row, 'publish')
}

function onUnpublish(row: Record<PropertyKey, unknown>): void {
  if (!isArticle(row)) {
    return
  }
  void changeArticleState(row, 'unpublish')
}

async function onDeleteArticle(row: Record<PropertyKey, unknown>): Promise<void> {
  if (!isArticle(row)) {
    return
  }
  articleMessage.value = ''
  contentPending.value = true
  try {
    const response = await adminRequest(`/admin/articles/${row.id}`, 'DELETE')
    if (typeof response === 'string') {
      articleMessage.value = failureText(response)
      return
    }
    if (!response.ok) {
      articleMessage.value = '删除文章失败'
      return
    }
    if (editingArticleId.value === row.id) {
      articleDialogVisible.value = false
    }
    await loadArticles()
  } finally {
    contentPending.value = false
  }
}

function onArticleFilterChange(value: string | number | boolean | undefined): void {
  if (value === '' || value === 'draft' || value === 'published') {
    articleFilter.value = value
  }
  void loadArticles()
}

async function loadCurrentAdmin(stored: string): Promise<void> {
  const response = await fetch(apiUrl('/auth/me'), {
    headers: { Authorization: `Bearer ${stored}` },
  })
  if (response.status === 401) {
    localStorage.removeItem(tokenStorageKey)
    currentEmail.value = ''
    return
  }
  if (!response.ok) {
    errorMessage.value = '无法连接接口'
    return
  }
  const email = readEmail(await response.json())
  if (!email) {
    errorMessage.value = '无法连接接口'
    return
  }
  currentEmail.value = email
}

async function onLogin(): Promise<void> {
  errorMessage.value = ''
  if (!apiBase) {
    errorMessage.value = '未配置 API 地址'
    return
  }
  pending.value = true
  try {
    const response = await fetch(apiUrl('/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailInput.value, password: password.value }),
    })
    if (response.status === 401) {
      errorMessage.value = '邮箱或密码错误'
      return
    }
    if (!response.ok) {
      errorMessage.value = '无法连接接口'
      return
    }
    const token = readToken(await response.json())
    if (!token) {
      errorMessage.value = '无法连接接口'
      return
    }
    localStorage.setItem(tokenStorageKey, token)
    password.value = ''
    await loadCurrentAdmin(token)
    if (currentEmail.value) {
      await loadWorkspace()
    }
  } catch {
    errorMessage.value = '无法连接接口'
  } finally {
    pending.value = false
  }
}

async function onLogout(): Promise<void> {
  errorMessage.value = ''
  const stored = localStorage.getItem(tokenStorageKey)
  pending.value = true
  try {
    if (stored) {
      const response = await fetch(apiUrl('/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${stored}` },
      })
      if (!response.ok && response.status !== 401) {
        errorMessage.value = '退出失败'
        return
      }
    }
    localStorage.removeItem(tokenStorageKey)
    currentEmail.value = ''
    password.value = ''
    columns.value = []
    articles.value = []
    columnMessage.value = ''
    articleMessage.value = ''
    section.value = 'columns'
    columnDialogVisible.value = false
    articleDialogVisible.value = false
    resetColumnForm()
    resetArticleForm()
  } catch {
    errorMessage.value = '无法连接接口'
  } finally {
    pending.value = false
  }
}

onUnmounted(() => {
  if (import.meta.client) {
    document.documentElement.classList.remove('dark')
  }
})

onMounted(() => {
  const stored = localStorage.getItem(tokenStorageKey)
  if (!stored || !apiBase) {
    return
  }
  void loadCurrentAdmin(stored)
    .then(async () => {
      if (currentEmail.value) {
        await loadWorkspace()
      }
    })
    .catch(() => {
      errorMessage.value = '无法连接接口'
    })
})
</script>

<style scoped>
:global(html.dark),
:global(html.dark body) {
  background: var(--el-bg-color-page);
  color: var(--el-text-color-primary);
}

.login {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 24px;
  overflow: auto;
  background: var(--el-bg-color-page);
}

.login-card {
  width: min(100%, 400px);
  box-sizing: border-box;
  margin: auto;
  padding: 32px 32px 16px;
  background: var(--el-bg-color-overlay);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
}

.login-card h1 {
  margin: 0 0 24px;
  color: var(--el-text-color-primary);
  font-size: 22px;
  font-weight: 600;
  line-height: 1.4;
  text-align: center;
}

.login-form :deep(.el-input) {
  width: 100%;
}

.login-submit {
  width: 100%;
}

.login-error {
  margin: 0 0 16px;
  color: var(--el-color-danger);
}

.admin-shell {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: row;
  overflow: hidden;
  background: var(--el-bg-color-page);
}

.admin-aside {
  display: flex;
  flex: 0 0 240px;
  flex-direction: column;
  width: 240px;
  height: 100%;
  overflow: hidden;
  background: var(--el-bg-color);
  border-right: 1px solid var(--el-border-color-lighter);
  box-sizing: border-box;
}

.admin-brand {
  flex: 0 0 auto;
  padding: 20px 16px 8px;
  color: var(--el-text-color-primary);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
}

.admin-menu {
  --el-menu-bg-color: transparent;
  --el-menu-text-color: var(--el-text-color-regular);
  --el-menu-hover-text-color: var(--el-text-color-primary);
  --el-menu-active-color: var(--el-text-color-primary);
  --el-menu-hover-bg-color: var(--el-fill-color);
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  padding: 8px;
  overflow: auto;
  background: transparent;
  border-right: none;
  box-sizing: border-box;
}

.admin-menu :deep(.el-menu-item) {
  height: 40px;
  margin: 4px 0;
  color: var(--el-text-color-regular);
  line-height: 40px;
  border-radius: 8px;
  overflow: visible;
  white-space: nowrap;
}

.admin-menu :deep(.el-menu-item:hover) {
  color: var(--el-text-color-primary);
  background-color: var(--el-fill-color);
}

.admin-menu :deep(.el-menu-item.is-active) {
  color: var(--el-text-color-primary);
  background-color: var(--el-fill-color-light);
}

.admin-column {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.admin-toolbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 56px;
  padding: 0 16px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
  box-sizing: border-box;
}

.admin-toolbar h2 {
  flex: 0 0 auto;
  margin: 0;
  color: var(--el-text-color-primary);
  font-size: 16px;
  font-weight: 600;
  line-height: 32px;
  white-space: nowrap;
}

.toolbar-actions {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  min-width: 0;
  margin-left: auto;
}

.admin-email {
  flex: 0 1 auto;
  max-width: 240px;
  min-width: 0;
  overflow: hidden;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-content {
  flex: 1 1 auto;
  min-height: 0;
  padding: 16px;
  overflow: auto;
  box-sizing: border-box;
}

.panel {
  overflow: hidden;
  background: var(--el-bg-color-overlay);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
}

.panel :deep(.el-table) {
  width: 100%;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: transparent;
}

.panel-message {
  margin: 0;
  padding: 12px 16px 0;
  color: var(--el-color-danger);
}

.dialog-form :deep(.el-form-item__content) {
  display: block;
}

.dialog-form :deep(.el-input),
.dialog-form :deep(.el-textarea),
.dialog-form :deep(.el-select),
.dialog-form :deep(.el-input-number) {
  width: 100%;
  max-width: 100%;
}

.article-body :deep(.el-textarea__inner) {
  min-height: 168px;
}
</style>
