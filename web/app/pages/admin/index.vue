<template>
  <main>
    <h1>文枢后台</h1>
    <el-form
      v-if="!currentEmail"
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
          type="primary"
          native-type="submit"
          :disabled="pending"
          :loading="pending"
        >
          登录
        </el-button>
      </el-form-item>
    </el-form>
    <section v-else>
      <el-text tag="p">
        {{ currentEmail }}
      </el-text>
      <el-button
        :disabled="pending"
        @click="onLogout"
      >
        退出
      </el-button>
    </section>
    <p v-if="errorMessage">
      {{ errorMessage }}
    </p>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref, useRuntimeConfig } from '#imports'

const tokenStorageKey = 'wenshu.admin.token'
const apiBase = useRuntimeConfig().public.apiBase
const currentEmail = ref('')
const emailInput = ref('')
const password = ref('')
const errorMessage = ref('')
const pending = ref(false)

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
  void loadCurrentAdmin(stored).catch(() => {
    errorMessage.value = '无法连接接口'
  })
})
</script>
