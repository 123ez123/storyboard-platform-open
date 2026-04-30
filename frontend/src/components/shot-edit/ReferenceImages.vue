<template>
  <div class="space-y-3">
    <!-- 标题行 -->
    <div class="flex items-center justify-between">
      <span class="label mb-0">参考图资产</span>
      <span class="text-xs text-ink-muted">{{ refs.length }} 张</span>
    </div>

    <!-- 已导入缩略图 -->
    <div v-if="refs.length > 0" class="grid grid-cols-3 gap-2">
      <div
        v-for="ref in refs"
        :key="ref.id"
        class="relative group/ref rounded-lg overflow-hidden bg-bg-base border border-line"
        style="aspect-ratio:1/1;"
      >
        <img
          :src="`/images/${projectId}/references/${ref.filename}`"
          :alt="ref.name"
          class="w-full h-full object-cover"
        />
        <div class="absolute bottom-0 left-0 right-0 bg-black/60 px-1.5 py-0.5 text-center">
          <span class="text-xs text-white/70 truncate block">{{ ref.name }}</span>
        </div>
        <div class="absolute inset-0 bg-black/50 opacity-0 group-hover/ref:opacity-100
                    transition-opacity flex items-center justify-center">
          <button
            class="w-6 h-6 rounded-full bg-white/10 hover:bg-danger/20 flex items-center justify-center
                   text-white/70 hover:text-danger transition-colors"
            @click="deleteRef(ref.id)"
            title="删除"
          >
            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>
      </div>
    </div>

    <!-- 文件夹路径浏览 -->
    <div class="space-y-2">
      <label class="label">从文件夹导入</label>
      <div class="flex gap-1.5">
        <input
          v-model="folderPath"
          type="text"
          class="input text-xs flex-1"
          placeholder="输入文件夹路径，如 C:\Users\xxx\Pictures"
          @keydown.enter="browseFolder"
        />
        <button
          class="btn-secondary text-xs px-3 flex-shrink-0"
          :disabled="!folderPath.trim() || browsing"
          @click="browseFolder"
        >
          <svg v-if="browsing" class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
          </svg>
          <span v-else>浏览</span>
        </button>
      </div>
      <p v-if="browseError" class="text-xs text-danger">{{ browseError }}</p>
    </div>

    <!-- 文件夹内容预览 -->
    <div v-if="browseFiles.length > 0" class="space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-xs text-ink-muted">找到 {{ browseFiles.length }} 张图片</span>
        <div class="flex gap-1.5">
          <button class="text-xs text-ink-muted hover:text-ink-secondary" @click="selectAll">全选</button>
          <span class="text-ink-disabled">·</span>
          <button class="text-xs text-ink-muted hover:text-ink-secondary" @click="selectNone">清空</button>
        </div>
      </div>

      <!-- 图片网格 -->
      <div class="grid grid-cols-3 gap-1.5 max-h-48 overflow-y-auto">
        <div
          v-for="file in browseFiles"
          :key="file.path"
          class="relative rounded-lg overflow-hidden cursor-pointer border-2 transition-all"
          :class="pendingSelection.includes(file.path)
            ? 'border-brand-500'
            : 'border-transparent hover:border-line-hover'"
          style="aspect-ratio:1/1;"
          @click="togglePending(file.path)"
        >
          <img
            :src="refsApi.imageSrc(file.path)"
            :alt="file.name"
            class="w-full h-full object-cover"
          />
          <div
            v-if="pendingSelection.includes(file.path)"
            class="absolute top-1 right-1 w-4 h-4 rounded-full bg-brand-500 flex items-center justify-center"
          >
            <svg class="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"/>
            </svg>
          </div>
          <div class="absolute bottom-0 left-0 right-0 bg-black/60 px-1 py-0.5">
            <span class="text-[9px] text-white/70 truncate block">{{ file.name }}</span>
          </div>
        </div>
      </div>

      <!-- 导入按钮 -->
      <button
        class="w-full btn-primary text-xs flex items-center justify-center gap-1.5"
        :disabled="pendingSelection.length === 0 || importing"
        @click="importSelected"
      >
        <svg v-if="importing" class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
        </svg>
        <span>{{ importing ? '导入中...' : `导入选中 (${pendingSelection.length})` }}</span>
      </button>
    </div>

    <!-- 分隔线 + 拖拽上传 -->
    <div class="flex items-center gap-2">
      <div class="flex-1 border-t border-line"/>
      <span class="text-xs text-ink-disabled">或直接拖拽上传</span>
      <div class="flex-1 border-t border-line"/>
    </div>

    <div
      class="relative rounded-xl border border-dashed transition-all duration-150 p-3"
      :class="dragOver ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-line-hover bg-bg-elevated'"
      @dragover.prevent="dragOver = true"
      @dragleave="dragOver = false"
      @drop.prevent="handleDrop"
    >
      <input ref="fileInput" type="file" accept="image/*" multiple class="hidden" @change="handleFileSelect"/>
      <div class="flex items-center justify-between">
        <p class="text-xs text-ink-muted">拖拽图片到这里，或</p>
        <button
          class="w-7 h-7 rounded-full flex items-center justify-center text-white"
          :class="uploading ? 'opacity-50' : 'hover:shadow-glow-brand'"
          style="background: linear-gradient(135deg, #b44fff, #7b2fff);"
          :disabled="uploading"
          @click="fileInput?.click()"
        >
          <svg v-if="uploading" class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
          </svg>
          <svg v-else class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/>
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { refsApi, type RefMeta } from '@/api/references'

const props = defineProps<{ projectId: string }>()

const refs            = ref<RefMeta[]>([])
const folderPath      = ref('')
const browseFiles     = ref<{ name: string; path: string }[]>([])
const pendingSelection = ref<string[]>([])
const browsing        = ref(false)
const importing       = ref(false)
const browseError     = ref('')
const uploading       = ref(false)
const dragOver        = ref(false)
const fileInput       = ref<HTMLInputElement | null>(null)

onMounted(async () => {
  refs.value = await refsApi.list(props.projectId)
})

async function browseFolder() {
  if (!folderPath.value.trim()) return
  browsing.value = true
  browseError.value = ''
  browseFiles.value = []
  pendingSelection.value = []
  try {
    browseFiles.value = await refsApi.browseFolder(folderPath.value.trim())
    if (browseFiles.value.length === 0) browseError.value = '该文件夹下没有图片'
  } catch {
    browseError.value = '路径无法访问，请检查路径是否正确'
  } finally {
    browsing.value = false
  }
}

function togglePending(filePath: string) {
  const idx = pendingSelection.value.indexOf(filePath)
  if (idx >= 0) pendingSelection.value.splice(idx, 1)
  else pendingSelection.value.push(filePath)
}

function selectAll() {
  pendingSelection.value = browseFiles.value.map(f => f.path)
}

function selectNone() {
  pendingSelection.value = []
}

async function importSelected() {
  if (!pendingSelection.value.length) return
  importing.value = true
  try {
    const imported = await refsApi.importPaths(props.projectId, pendingSelection.value)
    refs.value.push(...imported)
    pendingSelection.value = []
    browseFiles.value = []
    browseError.value = ''
  } catch {
    browseError.value = '导入失败，请重试'
  } finally {
    importing.value = false
  }
}

async function uploadFiles(files: FileList | File[]) {
  uploading.value = true
  try {
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue
      const meta = await refsApi.upload(props.projectId, file, 'other')
      refs.value.push(meta)
    }
  } finally {
    uploading.value = false
    dragOver.value = false
  }
}

function handleDrop(e: DragEvent) {
  const files = e.dataTransfer?.files
  if (files?.length) uploadFiles(files)
}

function handleFileSelect(e: Event) {
  const files = (e.target as HTMLInputElement).files
  if (files?.length) uploadFiles(files)
}

async function deleteRef(id: string) {
  await refsApi.delete(props.projectId, id)
  refs.value = refs.value.filter(r => r.id !== id)
}

function onPaste(e: ClipboardEvent) {
  const items = e.clipboardData?.items
  if (!items) return
  for (const item of Array.from(items)) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) uploadFiles([file])
    }
  }
}

onMounted(() => window.addEventListener('paste', onPaste))
onBeforeUnmount(() => window.removeEventListener('paste', onPaste))
</script>
