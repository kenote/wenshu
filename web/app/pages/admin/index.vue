<template>
  <main
    v-if="!currentAccount"
    class="admin-screen login-screen"
  >
    <div class="login-card">
      <h1 class="login-title">
        文枢
      </h1>
      <p class="login-note">
        登录后管理栏目和文章
      </p>
      <el-form
        class="login-form"
        label-position="top"
        @submit.prevent="onLogin"
      >
        <el-form-item label="账号">
          <el-input
            v-model="accountInput"
            name="account"
            autocomplete="username"
            :disabled="pending"
          />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="password"
            type="password"
            name="password"
            autocomplete="current-password"
            :disabled="pending"
          />
        </el-form-item>
        <el-form-item>
          <el-button
            class="login-submit"
            type="primary"
            native-type="submit"
            :disabled="pending"
          >
            {{ pending ? '登录中' : '登录' }}
          </el-button>
        </el-form-item>
      </el-form>
      <p
        v-if="errorMessage"
        class="form-error"
      >
        {{ errorMessage }}
      </p>
    </div>
  </main>
  <el-container
    v-else
    class="admin-screen shell"
    direction="horizontal"
  >
    <button
      v-if="drawerOpen"
      type="button"
      class="sidebar-backdrop"
      aria-label="关闭菜单"
      @click="drawerOpen = false"
    />
    <el-aside
      class="sidebar"
      :class="{ 'is-open': drawerOpen }"
      width="220px"
    >
      <div class="brand">
        文枢
      </div>
      <el-menu
        class="side-menu"
        :default-active="section"
        @select="onSelectSection"
      >
        <el-menu-item index="columns">
          栏目
        </el-menu-item>
        <el-menu-item index="articles">
          文章
        </el-menu-item>
      </el-menu>
    </el-aside>
    <el-container
      class="workspace"
      direction="vertical"
    >
      <el-header
        class="topbar"
        height="64px"
      >
        <div class="topbar-left">
          <button
            type="button"
            class="menu-button"
            @click="drawerOpen = true"
          >
            菜单
          </button>
          <h1 class="page-title">
            {{ pageTitle }}
          </h1>
        </div>
        <div class="topbar-right">
          <el-radio-group
            v-if="section === 'articles'"
            v-model="articleFilter"
            class="article-filter"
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
            type="primary"
            :disabled="contentPending"
            @click="onCreate"
          >
            新建
          </el-button>
          <span class="account-label">{{ currentAccount }}</span>
          <el-button
            :disabled="pending"
            @click="onLogout"
          >
            退出
          </el-button>
        </div>
      </el-header>
      <el-main class="content">
        <p
          v-if="errorMessage"
          class="form-error"
        >
          {{ errorMessage }}
        </p>
        <section
          v-if="section === 'columns'"
          class="panel"
        >
          <el-text
            v-if="columnMessage"
            type="danger"
            tag="p"
          >
            {{ columnMessage }}
          </el-text>
          <div class="data-card">
            <el-table
              :data="columns"
              empty-text="还没有栏目"
            >
              <el-table-column
                prop="name"
                label="名称"
              />
              <el-table-column
                label="操作"
                width="180"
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
          </div>
          <el-dialog
            v-model="columnDialogVisible"
            class="admin-dialog"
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
              label-position="top"
              @submit.prevent="onSaveColumn"
            >
              <el-form-item label="名称">
                <el-input
                  v-model="columnName"
                  name="column-name"
                  :disabled="contentPending"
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
          <el-text
            v-if="articleMessage"
            type="danger"
            tag="p"
          >
            {{ articleMessage }}
          </el-text>
          <div class="data-card">
            <el-table
              :data="articles"
              :empty-text="articleEmptyText"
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
                  <span
                    class="status-pill"
                    :class="row.status === 'published' ? 'is-published' : 'is-draft'"
                  >
                    {{ statusLabel(row.status) }}
                  </span>
                </template>
              </el-table-column>
              <el-table-column
                label="操作"
                width="340"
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
                    v-if="row.status === 'draft'"
                    size="small"
                    :disabled="contentPending"
                    @click="onPublish(row)"
                  >
                    发布
                  </el-button>
                  <el-button
                    v-if="row.status === 'published'"
                    size="small"
                    :disabled="contentPending"
                    @click="onUnpublish(row)"
                  >
                    撤回到草稿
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
          </div>
          <el-dialog
            v-model="articleDialogVisible"
            class="admin-dialog"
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
              label-position="top"
              @submit.prevent="onSaveArticle"
            >
              <el-form-item label="标题">
                <el-input
                  v-model="articleTitle"
                  name="article-title"
                  :disabled="contentPending"
                />
              </el-form-item>
              <el-form-item label="栏目">
                <el-select
                  v-model="articleColumnId"
                  placeholder="选择栏目"
                  :disabled="contentPending"
                >
                  <el-option
                    v-for="column in columns"
                    :key="column.id"
                    :label="column.name"
                    :value="column.id"
                  />
                </el-select>
              </el-form-item>
              <el-form-item label="正文">
                <el-input
                  v-model="articleBody"
                  type="textarea"
                  :rows="10"
                  placeholder="支持 Markdown"
                  :disabled="contentPending"
                />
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
                @click="onSaveArticle"
              >
                保存
              </el-button>
            </template>
          </el-dialog>
        </section>
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup lang="ts">
import { ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message-box/style/css'
import { computed, onMounted, ref, useRuntimeConfig } from '#imports'

const tokenStorageKey = 'wenshu.admin.token'
const apiBase = useRuntimeConfig().public.apiBase
const currentAccount = ref('')
const accountInput = ref('')
const password = ref('')
const errorMessage = ref('')
const pending = ref(false)
const contentPending = ref(false)
const drawerOpen = ref(false)

type Column = {
  id: string
  name: string
}

type ArticleStatus = 'draft' | 'published'

type Article = {
  id: string
  title: string
  body: string
  columnId: string
  status: ArticleStatus
}

type RequestFailure = 'unauthorized' | 'network'

const columns = ref<Column[]>([])
const articles = ref<Article[]>([])
const columnMessage = ref('')
const articleMessage = ref('')
const columnFormMessage = ref('')
const articleFormMessage = ref('')
const columnName = ref('')
const editingColumnId = ref<string | null>(null)
const columnDialogVisible = ref(false)
const articleTitle = ref('')
const articleBody = ref('')
const articleColumnId = ref('')
const editingArticleId = ref<string | null>(null)
const articleDialogVisible = ref(false)
const articleFilter = ref<'' | ArticleStatus>('')
const section = ref<'columns' | 'articles'>('articles')
let articleLoadSeq = 0

const pageTitle = computed(() => (section.value === 'columns' ? '栏目' : '文章'))
const articleEmptyText = computed(() => {
  if (articleFilter.value === 'draft') {
    return '没有草稿'
  }
  if (articleFilter.value === 'published') {
    return '没有已发布的文章'
  }
  return '还没有文章'
})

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
  drawerOpen.value = false
}

function onCreate(): void {
  if (section.value === 'columns') {
    openCreateColumn()
    return
  }
  openCreateArticle()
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

function readAccount(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const account = (value as { account?: unknown }).account
  return typeof account === 'string' && account ? account : null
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
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string') {
      return null
    }
    next.push({ id: item.id, name: item.name })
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
      typeof item.body !== 'string' ||
      typeof item.columnId !== 'string' ||
      (item.status !== 'draft' && item.status !== 'published')
    ) {
      return null
    }
    next.push({
      id: item.id,
      title: item.title,
      body: item.body,
      columnId: item.columnId,
      status: item.status,
    })
  }
  return next
}

function failureText(failure: RequestFailure): string {
  return failure === 'network' ? '无法连接接口' : '登录已失效'
}

function clearSession(): void {
  localStorage.removeItem(tokenStorageKey)
  currentAccount.value = ''
  columns.value = []
  articles.value = []
  section.value = 'articles'
  articleFilter.value = ''
  drawerOpen.value = false
  columnDialogVisible.value = false
  articleDialogVisible.value = false
  columnMessage.value = ''
  articleMessage.value = ''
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
  columnMessage.value = ''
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
  articleMessage.value = ''
}

async function loadWorkspace(): Promise<void> {
  await loadColumns()
  await loadArticles()
}

function resetColumnForm(): void {
  editingColumnId.value = null
  columnName.value = ''
  columnFormMessage.value = ''
}

function resetArticleForm(): void {
  editingArticleId.value = null
  articleTitle.value = ''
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
  if (columns.value.length === 0) {
    articleFormMessage.value = '请先新建栏目'
  }
  articleDialogVisible.value = true
}

function isColumn(value: Record<PropertyKey, unknown>): value is Column {
  return typeof value.id === 'string' && typeof value.name === 'string'
}

function isArticle(value: Record<PropertyKey, unknown>): value is Article {
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.body === 'string' &&
    typeof value.columnId === 'string' &&
    (value.status === 'draft' || value.status === 'published')
  )
}

function columnLabel(columnId: string): string {
  return columns.value.find((column) => column.id === columnId)?.name ?? '未知栏目'
}

function statusLabel(status: ArticleStatus): string {
  return status === 'published' ? '已发布' : '草稿'
}

async function confirmDelete(message: string, title: string): Promise<boolean> {
  try {
    await ElMessageBox.confirm(message, title, {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
    return true
  } catch {
    return false
  }
}

async function onSaveColumn(): Promise<void> {
  if (contentPending.value) {
    return
  }
  contentPending.value = true
  columnFormMessage.value = ''
  try {
    const name = columnName.value.trim()
    if (!name) {
      columnFormMessage.value = '栏目名称不能为空'
      return
    }
    const columnId = editingColumnId.value
    const payload = { name }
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
  columnFormMessage.value = ''
  columnDialogVisible.value = true
}

async function onDeleteColumn(row: Record<PropertyKey, unknown>): Promise<void> {
  if (!isColumn(row) || contentPending.value) {
    return
  }
  const confirmed = await confirmDelete('确定删除这个栏目？', '删除栏目')
  if (!confirmed || contentPending.value) {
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
  try {
    const title = articleTitle.value.trim()
    if (!title) {
      articleFormMessage.value = '文章标题不能为空'
      return
    }
    if (columns.value.length === 0) {
      articleFormMessage.value = '请先新建栏目'
      return
    }
    if (!articleColumnId.value) {
      articleFormMessage.value = '请选择栏目'
      return
    }
    const creating = editingArticleId.value === null
    const articleId = editingArticleId.value
    const payload = {
      title,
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
  if (!isArticle(row) || contentPending.value) {
    return
  }
  const confirmed = await confirmDelete('确定删除这篇文章？', '删除文章')
  if (!confirmed || contentPending.value) {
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
    currentAccount.value = ''
    return
  }
  if (!response.ok) {
    errorMessage.value = '无法连接接口'
    return
  }
  const account = readAccount(await response.json())
  if (!account) {
    errorMessage.value = '无法连接接口'
    return
  }
  currentAccount.value = account
}

async function onLogin(): Promise<void> {
  if (pending.value) {
    return
  }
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
      body: JSON.stringify({ account: accountInput.value, password: password.value }),
    })
    if (response.status === 401 || response.status === 400) {
      errorMessage.value = '账号或密码不正确'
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
    section.value = 'articles'
    await loadCurrentAdmin(token)
    if (currentAccount.value) {
      await loadWorkspace()
    }
  } catch {
    errorMessage.value = '无法连接接口'
  } finally {
    pending.value = false
  }
}

async function onLogout(): Promise<void> {
  if (pending.value) {
    return
  }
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
    currentAccount.value = ''
    password.value = ''
    columns.value = []
    articles.value = []
    columnMessage.value = ''
    articleMessage.value = ''
    section.value = 'articles'
    articleFilter.value = ''
    drawerOpen.value = false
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

onMounted(() => {
  const stored = localStorage.getItem(tokenStorageKey)
  if (!stored || !apiBase) {
    return
  }
  void loadCurrentAdmin(stored)
    .then(async () => {
      if (currentAccount.value) {
        section.value = 'articles'
        await loadWorkspace()
      }
    })
    .catch(() => {
      errorMessage.value = '无法连接接口'
    })
})
</script>

<style scoped>
.login-screen {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #171717;
}

.login-card {
  box-sizing: border-box;
  width: 400px;
  padding: 32px 28px;
  background: #1c1c1c;
  border: 1px solid #262626;
  border-radius: 8px;
}

.login-title {
  margin: 0 0 8px;
  color: #e5e5e5;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.3;
}

.login-note {
  margin: 0 0 24px;
  color: #a1a1a1;
  font-size: 14px;
  line-height: 1.5;
}

.login-form :deep(.el-form-item__label) {
  color: #e5e5e5;
}

.login-form :deep(.el-form-item__content) {
  display: block;
}

.login-submit {
  width: 100%;
}

.form-error {
  margin: 12px 0 0;
  color: #f87171;
}

.shell {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #171717;
}

.sidebar {
  box-sizing: border-box;
  width: 220px;
  flex: 0 0 220px;
  height: 100%;
  overflow: hidden;
  background: #1b1b1b;
  border-right: 1px solid #262626;
}

.brand {
  padding: 20px 16px 12px;
  color: #e5e5e5;
  font-size: 18px;
  font-weight: 600;
}

.side-menu {
  border-right: none;
  background: #1b1b1b;
}

.side-menu :deep(.el-menu-item) {
  color: #a1a1a1;
  background: transparent;
}

.side-menu :deep(.el-menu-item.is-active) {
  color: #ffffff;
  background: #262626;
}

.side-menu :deep(.el-menu-item:hover) {
  color: #ffffff;
  background: #262626;
}

.workspace {
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: #171717;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  box-sizing: border-box;
  height: 64px;
  flex: 0 0 64px;
  background: #1b1b1b;
  border-bottom: 1px solid #262626;
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.page-title {
  margin: 0;
  color: #e5e5e5;
  font-size: 16px;
  font-weight: 600;
}

.account-label {
  max-width: 220px;
  overflow: hidden;
  color: #a1a1a1;
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu-button {
  display: none;
  align-items: center;
  height: 32px;
  padding: 0 12px;
  color: #e5e5e5;
  background: #1c1c1c;
  border: 1px solid #262626;
  border-radius: 8px;
  cursor: pointer;
}

.sidebar-backdrop {
  position: fixed;
  inset: 0;
  z-index: 30;
  padding: 0;
  background: rgb(0 0 0 / 45%);
  border: 0;
}

.content {
  min-height: 0;
  overflow: auto;
  background: #171717;
  color: #e5e5e5;
}

.panel {
  margin: 0;
}

.data-card {
  overflow: hidden;
  background: #1c1c1c;
  border: 1px solid #262626;
  border-radius: 8px;
  --el-table-bg-color: #1c1c1c;
  --el-table-tr-bg-color: #1c1c1c;
  --el-table-header-bg-color: #1c1c1c;
  --el-table-header-text-color: #a1a1a1;
  --el-table-text-color: #e5e5e5;
  --el-table-border-color: #262626;
  --el-table-row-hover-bg-color: #262626;
  --el-fill-color-blank: #1c1c1c;
}

.status-pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 20px;
}

.status-pill.is-published {
  color: #10b981;
  background: #163128;
}

.status-pill.is-draft {
  color: #a1a1a1;
  background: #262626;
}

@media (max-width: 1023px) {
  .menu-button {
    display: inline-flex;
  }

  .sidebar {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 40;
    transform: translateX(-100%);
  }

  .sidebar.is-open {
    transform: translateX(0);
  }
}

@media (min-width: 1024px) {
  .sidebar-backdrop {
    display: none;
  }
}
</style>

<style>
html:has(.admin-screen),
html:has(.admin-screen) body {
  margin: 0;
  height: 100%;
  overflow: hidden;
  background: #171717;
  color: #e5e5e5;
}

html:has(.admin-screen) {
  --el-color-primary: #10b981;
  --el-bg-color: #1c1c1c;
  --el-bg-color-overlay: #1c1c1c;
  --el-fill-color-blank: #171717;
  --el-text-color-primary: #e5e5e5;
  --el-text-color-regular: #e5e5e5;
  --el-text-color-secondary: #a1a1a1;
  --el-text-color-placeholder: #a1a1a1;
  --el-border-color: #262626;
  --el-border-color-light: #262626;
  --el-border-color-lighter: #262626;
  --el-border-color-hover: #262626;
  --el-fill-color-light: #262626;
  --el-mask-color: rgb(0 0 0 / 60%);
  --el-dialog-bg-color: #1c1c1c;
}

html:has(.admin-screen) .el-button--primary {
  --el-button-bg-color: #10b981;
  --el-button-border-color: #10b981;
  --el-button-text-color: #171717;
  --el-button-hover-bg-color: #059669;
  --el-button-hover-border-color: #059669;
  --el-button-hover-text-color: #171717;
  --el-button-active-bg-color: #059669;
  --el-button-active-border-color: #059669;
  --el-button-active-text-color: #171717;
  --el-button-disabled-bg-color: #10b981;
  --el-button-disabled-border-color: #10b981;
  --el-button-disabled-text-color: #171717;
}

html:has(.admin-screen) .admin-dialog.el-dialog {
  background: #1c1c1c;
  border: 1px solid #262626;
  border-radius: 8px;
}

html:has(.admin-screen) .admin-dialog .el-dialog__title,
html:has(.admin-screen) .el-message-box__title,
html:has(.admin-screen) .el-message-box__message {
  color: #e5e5e5;
}

html:has(.admin-screen) .el-message-box {
  background: #1c1c1c;
  border: 1px solid #262626;
  border-radius: 8px;
}

html:has(.admin-screen) .el-input__wrapper,
html:has(.admin-screen) .el-textarea__inner,
html:has(.admin-screen) .el-select__wrapper {
  background: #171717;
  box-shadow: 0 0 0 1px #262626 inset;
}

html:has(.admin-screen) .el-input__inner,
html:has(.admin-screen) .el-textarea__inner {
  color: #e5e5e5;
}

html:has(.admin-screen) .admin-dialog .el-select {
  width: 100%;
}
</style>
