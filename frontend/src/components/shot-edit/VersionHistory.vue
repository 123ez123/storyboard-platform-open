<template>
  <!-- 版本缩略图横向滚动条 -->
  <div class="space-y-2">
    <div class="label">版本历史（{{ shot.versions.length }} 个版本）</div>

    <div v-if="shot.versions.length === 0" class="text-sm text-ink-muted py-2">
      还没有任何版本
    </div>

    <div v-else class="flex gap-2 overflow-x-auto pb-2 scrollbar-thin">
      <button
        v-for="ver in [...shot.versions].reverse()"
        :key="ver.version"
        class="relative flex-shrink-0 rounded-lg overflow-hidden border-2 transition-all duration-150"
        :class="{
          'border-brand-500': ver.version === shot.current_version,
          'border-transparent hover:border-line-hover': ver.version !== shot.current_version,
        }"
        style="width: 96px; aspect-ratio: 16/9;"
        @click="$emit('selectVersion', ver.version)"
        :title="`版本 ${ver.version}：${MODEL_LABELS[ver.model] || ver.model}`"
      >
        <img
          :src="getVersionUrl(ver)"
          :alt="`v${ver.version}`"
          class="w-full h-full object-cover bg-surface-2"
        />

        <!-- 版本标签 -->
        <div class="absolute bottom-0 left-0 right-0 bg-black/50 px-1.5 py-0.5 flex items-center justify-between">
          <span class="text-white text-xs font-mono">v{{ ver.version }}</span>
          <!-- 已确认标记 -->
          <span v-if="ver.version === shot.approved_version" class="text-green-400 text-xs" title="已确认版本">★</span>
          <!-- 类型图标 -->
          <span class="text-white/60 text-xs">
            {{ ver.source === 'sketch' ? '✏' : ver.model === 'uploaded' ? '↑' : '⚡' }}
          </span>
        </div>

        <!-- 当前选中指示 -->
        <div
          v-if="ver.version === shot.current_version"
          class="absolute inset-0 ring-2 ring-brand-500 ring-inset rounded-lg pointer-events-none"
        />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { MODEL_LABELS } from '@/types'
import type { Shot, ShotVersion } from '@/types'

const props = defineProps<{ shot: Shot }>()
defineEmits<{ selectVersion: [version: number] }>()

function getVersionUrl(ver: ShotVersion) {
  return `/images/${props.shot.project_id}/${props.shot.id}/${ver.filename}`
}
</script>
