<template>
  <div class="min-h-screen pt-11 dot-grid">
    <AppHeader :title="headerTitle" :backTo="`/project/${id}`">
      <template #actions>
        <!-- 上一个 / 下一个 -->
        <div class="flex items-center gap-1">
          <router-link
            v-if="prevShotId"
            :to="`/project/${id}/shot/${prevShotId}`"
            class="btn-ghost text-sm"
            title="上一个镜头"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/>
            </svg>
          </router-link>
          <router-link
            v-if="nextShotId"
            :to="`/project/${id}/shot/${nextShotId}`"
            class="btn-ghost text-sm"
            title="下一个镜头"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
            </svg>
          </router-link>
        </div>

        <div class="w-px h-5 bg-line"/>

        <!-- 确认此版本 -->
        <button
          class="btn-primary text-sm flex items-center gap-1.5"
          :disabled="!shot || shot.current_version === 0 || approving"
          @click="handleApprove"
        >
          <svg v-if="approving" class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
          </svg>
          {{ approving ? '确认中...' : '确认此版本' }}
        </button>
      </template>
    </AppHeader>

    <main class="max-w-[1800px] mx-auto px-6 py-5">
      <!-- 加载中 -->
      <div v-if="loading" class="flex justify-center py-24">
        <div class="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"/>
      </div>

      <div v-else-if="shot" class="space-y-5">
        <!-- 主编辑区 -->
        <div class="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5 items-start">
          <!-- 左：画布 -->
          <div class="card p-3">
            <FabricCanvas :shot="shot" @maskReady="handleInpaint"/>
          </div>

          <!-- 右：操作面板（可滚动） -->
          <div class="space-y-4 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto pr-0.5">
            <!-- 提示词 -->
            <div class="card p-4">
              <PromptEditor :shot="shot"/>
            </div>

            <!-- 生成控件 -->
            <div class="card p-4">
              <GenerateControls
                :shot="shot"
                :hasMask="false"
                @inpaint="handleInpaintFromControls"
              />
            </div>

            <!-- 手动上传 -->
            <div class="card p-4">
              <div class="label mb-3">手动上传图片</div>
              <UploadZone :shot="shot"/>
            </div>

            <!-- 参考图资产 -->
            <div class="card p-4">
              <ReferenceImages :projectId="id"/>
            </div>
          </div>
        </div>

        <!-- 版本历史 -->
        <div class="card p-4">
          <VersionHistory :shot="shot" @selectVersion="handleSelectVersion"/>
        </div>

        <!-- 错误提示 -->
        <div
          v-if="error"
          class="px-4 py-3 bg-danger-bg border border-danger/30 rounded-lg text-sm text-danger"
        >
          {{ error }}
          <button class="ml-2 underline opacity-70 hover:opacity-100" @click="error = ''">关闭</button>
        </div>
      </div>

      <!-- 镜头不存在 -->
      <div v-else class="flex flex-col items-center justify-center py-24 text-center">
        <p class="text-ink-secondary mb-4">镜头不存在</p>
        <router-link :to="`/project/${id}`" class="btn-primary">返回故事板</router-link>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import AppHeader from '@/components/layout/AppHeader.vue'
import FabricCanvas from '@/components/shot-edit/FabricCanvas.vue'
import PromptEditor from '@/components/shot-edit/PromptEditor.vue'
import GenerateControls from '@/components/shot-edit/GenerateControls.vue'
import UploadZone from '@/components/shot-edit/UploadZone.vue'
import VersionHistory from '@/components/shot-edit/VersionHistory.vue'
import ReferenceImages from '@/components/shot-edit/ReferenceImages.vue'
import { useProjectStore } from '@/stores/projectStore'
import { shotsApi } from '@/api/shots'
import type { Shot } from '@/types'

const props = defineProps<{ id: string; shotId: string }>()

const store    = useProjectStore()
const loading  = ref(false)
const approving = ref(false)
const error    = ref('')
const localShot = ref<Shot | null>(null)

const shot = computed(
  () => localShot.value ?? store.shots.find((s) => s.id === props.shotId) ?? null
)

const shotIndex = computed(() =>
  store.currentProject ? store.currentProject.shot_order.indexOf(props.shotId) : -1
)

const prevShotId = computed(() => {
  if (!store.currentProject || shotIndex.value <= 0) return null
  return store.currentProject.shot_order[shotIndex.value - 1]
})

const nextShotId = computed(() => {
  if (!store.currentProject || shotIndex.value < 0) return null
  const order = store.currentProject.shot_order
  return shotIndex.value < order.length - 1 ? order[shotIndex.value + 1] : null
})

const headerTitle = computed(() => {
  if (!shot.value) return '编辑分镜'
  const num = shotIndex.value >= 0 ? String(shotIndex.value + 1).padStart(3, '0') : '?'
  return `镜头 ${num}${shot.value.description ? '：' + shot.value.description : ''}`
})

async function loadShot() {
  loading.value = true
  try {
    if (!store.currentProject || store.currentProject.id !== props.id) {
      await store.fetchProject(props.id)
    }
    const found = store.shots.find((s) => s.id === props.shotId)
    if (found) {
      localShot.value = found
    } else {
      localShot.value = await shotsApi.get(props.id, props.shotId)
    }
  } catch {
    localShot.value = null
  } finally {
    loading.value = false
  }
}

watch(
  () => store.shots.find((s) => s.id === props.shotId),
  (updated) => { if (updated) localShot.value = updated }
)

watch(() => props.shotId, loadShot)

async function handleApprove() {
  if (!shot.value) return
  approving.value = true
  try {
    await store.approveVersion(props.shotId, shot.value.current_version)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '确认失败'
  } finally {
    approving.value = false
  }
}

async function handleSelectVersion(version: number) {
  if (!shot.value) return
  try {
    await store.updateShot(props.shotId, { current_version: version })
  } catch (e) {
    error.value = e instanceof Error ? e.message : '切换失败'
  }
}

async function handleInpaint(maskBlob: Blob) {
  if (!shot.value) return
  error.value = ''
  try {
    const imageUrl = store.getCurrentImageUrl(shot.value)
    if (!imageUrl) { error.value = '请先生成或上传图片'; return }
    const imgRes = await fetch(imageUrl)
    const imageBlob = await imgRes.blob()
    await store.inpaintShot(
      props.shotId,
      imageBlob,
      maskBlob,
      shot.value.prompt,
      shot.value.negative_prompt
    )
  } catch (e) {
    error.value = e instanceof Error ? e.message : '局部重绘失败'
  }
}

function handleInpaintFromControls() {
  error.value = '请先切换到「遮罩重绘」模式，涂抹需要重绘的区域后再点击「应用遮罩」'
}

onMounted(loadShot)
</script>
