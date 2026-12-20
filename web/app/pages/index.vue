<template>
  <main :data-api-base="apiBase">
    <h1>文枢</h1>
  </main>
</template>

<script setup lang="ts">
import { useRuntimeConfig } from '#imports'

const apiBase = useRuntimeConfig().public.apiBase
</script>
