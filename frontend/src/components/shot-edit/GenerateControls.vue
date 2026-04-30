<template>
  <div class="space-y-3">
    <div class="label">图像生成</div>

    <!-- 模型选择 -->
    <div>
      <label class="label">生成模型</label>
      <div class="grid grid-cols-2 gap-1.5">
        <button
          v-for="m in MODELS"
          :key="m.value"
          class="text-left px-2.5 py-2 rounded-lg border transition-all"
          :class="model === m.value
            ? 'border-brand-500/60 text-brand-400 bg-brand-50'
            : 'border-line text-ink-muted hover:border-line-hover hover:text-ink-secondary'"
          @click="selectModel(m.value)"
        >
          <div class="text-xs font-medium">{{ m.label }}</div>
          <div class="text-[10px] text-ink-muted">{{ m.desc }}</div>
        </button>
      </div>
    </div>

    <!-- 分辨率选择（随模型动态切换） -->
    <div>
      <label class="label">分辨率</label>
      <div class="grid grid-cols-2 gap-1.5">
        <button
          v-for="res in currentResolutions"
          :key="res.value + res.imageSize"
          class="text-left px-2.5 py-1.5 rounded-lg border transition-all"
          :class="selectedRes === res
            ? 'border-brand-500/60 text-brand-400 bg-brand-50'
            : 'border-line text-ink-muted hover:border-line-hover hover:text-ink-secondary'"
          @click="selectedRes = res"
        >
          <div class="text-xs font-medium">{{ res.label }}</div>
          <div class="text-[10px] text-ink-muted font-mono">{{ res.desc }}</div>
        </button>
      </div>
    </div>

    <!-- 生成按钮 -->
    <button
      class="w-full btn-primary flex items-center justify-center gap-2"
      :disabled="loading"
      @click="handleGenerate"
    >
      <svg v-if="loading" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
      </svg>
      <span>{{ loading ? '生成中...' : '重新生成' }}</span>
    </button>

    <div v-if="error" class="text-xs text-danger bg-danger-bg border border-danger/20 px-3 py-2 rounded-lg">
      {{ error }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useProjectStore } from '@/stores/projectStore'
import type { Shot } from '@/types'

interface ResOption {
  value: string   // WxH，传给后端
  imageSize: string // 1K / 2K / 空字符串（gpt-image-2 不需要）
  label: string
  desc: string
}

const MODELS = [
  { value: 'nano-banana', label: 'Nano Banana', desc: '速度快·适合分镜草图' },
  { value: 'gpt-image-2', label: 'GPT Image 2', desc: '质量高·细节丰富' },
]

// gpt-image-2 只支持这 3 种固定尺寸
const GPT_RESOLUTIONS: ResOption[] = [
  { value: '1024x1024', imageSize: '', label: '方形 1:1',  desc: '1024 × 1024' },
  { value: '1536x1024', imageSize: '', label: '横屏 3:2',  desc: '1536 × 1024' },
  { value: '1024x1536', imageSize: '', label: '竖屏 2:3',  desc: '1024 × 1536' },
]

// nano-banana 通过 image_size 控制 1K/2K，size 控制比例
const NANO_RESOLUTIONS: ResOption[] = [
  { value: '1536x1024', imageSize: '1K', label: '横屏 1K', desc: '约 1536 × 1024' },
  { value: '1024x1024', imageSize: '1K', label: '方形 1K', desc: '约 1024 × 1024' },
  { value: '1024x1536', imageSize: '1K', label: '竖屏 1K', desc: '约 1024 × 1536' },
  { value: '1536x1024', imageSize: '2K', label: '横屏 2K', desc: '约 3072 × 2048' },
  { value: '1024x1024', imageSize: '2K', label: '方形 2K', desc: '约 2048 × 2048' },
  { value: '1024x1536', imageSize: '2K', label: '竖屏 2K', desc: '约 2048 × 3072' },
]

const props = defineProps<{ shot: Shot; hasMask?: boolean }>()
defineEmits<{ inpaint: [] }>()

const store      = useProjectStore()
const model      = ref('nano-banana')
const loading    = ref(false)
const error      = ref('')

const currentResolutions = computed(() =>
  model.value === 'gpt-image-2' ? GPT_RESOLUTIONS : NANO_RESOLUTIONS
)

const selectedRes = ref<ResOption>(NANO_RESOLUTIONS[0])

function selectModel(val: string) {
  model.value = val
  selectedRes.value = currentResolutions.value[0]
}

async function handleGenerate() {
  loading.value = true
  error.value = ''
  try {
    const [width, height] = selectedRes.value.value.split('x').map(Number)
    await store.generateShotImage(props.shot.id, {
      model: model.value,
      width,
      height,
      imageSize: selectedRes.value.imageSize || undefined,
    })
  } catch (err) {
    error.value = err instanceof Error ? err.message : '生成失败'
  } finally {
    loading.value = false
  }
}
</script>
