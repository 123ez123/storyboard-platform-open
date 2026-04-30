<template>
  <div class="space-y-2">
    <!-- 模式切换 -->
    <div class="flex items-center gap-1 p-1 bg-bg-elevated rounded-lg w-fit border border-line">
      <button
        v-for="m in MODES"
        :key="m.value"
        class="px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150"
        :class="mode === m.value
          ? 'bg-bg-overlay text-ink-primary shadow-sm'
          : 'text-ink-secondary hover:text-ink-primary'"
        @click="setMode(m.value)"
      >
        {{ m.label }}
      </button>
    </div>

    <!-- 画笔设置（手绘/遮罩模式显示） -->
    <div v-if="mode !== 'view'" class="flex items-center gap-3 flex-wrap">
      <div class="flex items-center gap-1.5">
        <span class="text-xs text-ink-muted">粗细</span>
        <input
          v-model.number="brushSize"
          type="range" min="2" max="40"
          class="w-20 h-1.5 accent-brand-500"
          @input="updateBrush"
        />
        <span class="text-xs text-ink-muted font-mono w-6">{{ brushSize }}</span>
      </div>

      <div v-if="mode === 'draw'" class="flex items-center gap-1.5">
        <span class="text-xs text-ink-muted">颜色</span>
        <div class="flex gap-1">
          <button
            v-for="c in SKETCH_COLORS"
            :key="c"
            class="w-5 h-5 rounded-full border-2 transition-transform hover:scale-110"
            :class="brushColor === c ? 'border-brand-500 scale-110' : 'border-transparent'"
            :style="{ background: c }"
            @click="brushColor = c; updateBrush()"
          />
        </div>
      </div>

      <button class="text-xs text-ink-muted hover:text-red-500 transition-colors" @click="clearCanvas">
        清除画布
      </button>
    </div>

    <!-- 画布容器 -->
    <div
      ref="canvasContainer"
      class="relative rounded-lg overflow-hidden bg-black"
      :style="containerStyle"
    >
      <canvas ref="canvasEl" />
    </div>

    <!-- 操作按钮 -->
    <div class="flex gap-2 flex-wrap" v-if="mode !== 'view'">
      <button
        v-if="mode === 'draw'"
        class="btn-secondary text-sm flex items-center gap-1.5"
        :disabled="savingSketch"
        @click="saveSketch"
      >
        <svg v-if="savingSketch" class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
        </svg>
        {{ savingSketch ? '保存中...' : '保存草图' }}
      </button>

      <div v-if="mode === 'mask'" class="flex items-center gap-2">
        <span class="text-xs text-ink-muted">绘制白色区域 = 需要重绘的范围</span>
        <button
          class="btn-primary text-sm"
          :disabled="!hasMaskContent"
          @click="$emit('maskReady', exportMask())"
        >
          应用遮罩
        </button>
      </div>
    </div>

    <div v-if="error" class="text-xs text-danger">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useProjectStore } from '@/stores/projectStore'
import type { Shot } from '@/types'

type CanvasMode = 'view' | 'draw' | 'mask'

const MODES = [
  { value: 'view' as CanvasMode, label: '查看' },
  { value: 'draw' as CanvasMode, label: '手绘草图' },
  { value: 'mask' as CanvasMode, label: '遮罩重绘' },
]

const SKETCH_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ffffff', '#000000']

const props = defineProps<{ shot: Shot }>()
const emit = defineEmits<{
  maskReady: [maskBlob: Blob]
}>()

const store = useProjectStore()
const canvasEl = ref<HTMLCanvasElement | null>(null)
const canvasContainer = ref<HTMLDivElement | null>(null)
const mode = ref<CanvasMode>('view')
const brushSize = ref(10)
const brushColor = ref('#ef4444')
const savingSketch = ref(false)
const hasMaskContent = ref(false)
const error = ref('')

let fabricCanvas: any = null
let Fabric: any = null

// 固定 16:9 比例，宽度自适应容器
const containerStyle = computed(() => ({
  aspectRatio: '16/9',
  width: '100%',
}))

const imageUrl = computed(() => store.getCurrentImageUrl(props.shot))

async function initFabric() {
  try {
    // 动态导入 fabric
    Fabric = await import('fabric')
    const { Canvas, FabricImage, PencilBrush } = Fabric

    if (!canvasEl.value || !canvasContainer.value) return

    const w = canvasContainer.value.clientWidth
    const h = Math.round(w * 9 / 16)

    fabricCanvas = new Canvas(canvasEl.value, {
      width: w,
      height: h,
      isDrawingMode: false,
      selection: false,
    })

    // 加载背景图
    if (imageUrl.value) {
      const img = await FabricImage.fromURL(imageUrl.value, { crossOrigin: 'anonymous' })
      img.scaleToWidth(w)
      img.scaleToHeight(h)
      img.set({ left: 0, top: 0, selectable: false, evented: false })
      fabricCanvas.add(img)
      fabricCanvas.sendObjectToBack(img)
    }

    // 设置画笔
    fabricCanvas.freeDrawingBrush = new PencilBrush(fabricCanvas)
    updateBrush()

    // 监听路径添加事件（用于遮罩内容检测）
    fabricCanvas.on('path:created', () => {
      hasMaskContent.value = true
    })

    applyMode()
  } catch (e) {
    error.value = 'Fabric.js 加载失败：' + (e instanceof Error ? e.message : String(e))
  }
}

function applyMode() {
  if (!fabricCanvas) return
  if (mode.value === 'view') {
    fabricCanvas.isDrawingMode = false
  } else if (mode.value === 'draw') {
    fabricCanvas.isDrawingMode = true
    updateBrush()
  } else if (mode.value === 'mask') {
    fabricCanvas.isDrawingMode = true
    // 遮罩模式：强制白色，半透明
    if (fabricCanvas.freeDrawingBrush) {
      fabricCanvas.freeDrawingBrush.color = 'rgba(255,255,255,0.8)'
      fabricCanvas.freeDrawingBrush.width = brushSize.value
    }
  }
}

function setMode(m: CanvasMode) {
  mode.value = m
  applyMode()
}

function updateBrush() {
  if (!fabricCanvas?.freeDrawingBrush) return
  if (mode.value === 'mask') {
    fabricCanvas.freeDrawingBrush.color = 'rgba(255,255,255,0.8)'
  } else {
    fabricCanvas.freeDrawingBrush.color = brushColor.value
  }
  fabricCanvas.freeDrawingBrush.width = brushSize.value
}

function clearCanvas() {
  if (!fabricCanvas) return
  // 只清除绘制内容，保留背景图
  const objects = fabricCanvas.getObjects()
  const bgObjs = objects.filter((o: any) => !o.selectable && !o.evented)
  fabricCanvas.clear()
  bgObjs.forEach((o: any) => fabricCanvas.add(o))
  fabricCanvas.renderAll()
  hasMaskContent.value = false
}

function exportMask(): Blob {
  if (!fabricCanvas) return new Blob()
  // 创建临时 canvas 只含遮罩层
  const w = fabricCanvas.width
  const h = fabricCanvas.height
  const tempCanvas = document.createElement('canvas')
  tempCanvas.width = w
  tempCanvas.height = h
  const ctx = tempCanvas.getContext('2d')!
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, w, h)

  // 渲染白色路径到临时 canvas
  const paths = fabricCanvas.getObjects('path')
  paths.forEach((path: any) => {
    path.clone((cloned: any) => {
      cloned.set({ stroke: 'white', fill: 'white' })
      const tmpFab = new Fabric.Canvas(document.createElement('canvas'))
      tmpFab.setDimensions({ width: w, height: h })
      tmpFab.add(cloned)
      ctx.drawImage(tmpFab.getElement(), 0, 0)
    })
  })

  let blob!: Blob
  tempCanvas.toBlob((b) => { if (b) blob = b }, 'image/png')
  return blob
}

async function saveSketch() {
  if (!fabricCanvas) return
  savingSketch.value = true
  error.value = ''
  try {
    const dataUrl = fabricCanvas.toDataURL({ format: 'png', quality: 1 })
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    await store.saveShotSketch(props.shot.id, blob)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败'
  } finally {
    savingSketch.value = false
  }
}

// 监听当前图片变化，重新加载背景
watch(imageUrl, async () => {
  if (!fabricCanvas || !Fabric) return
  const objects = fabricCanvas.getObjects()
  const drawPaths = objects.filter((o: any) => o.selectable || o.evented || o.type === 'path')
  fabricCanvas.clear()
  if (imageUrl.value) {
    const img = await Fabric.FabricImage.fromURL(imageUrl.value, { crossOrigin: 'anonymous' })
    const w = fabricCanvas.width
    const h = fabricCanvas.height
    img.scaleToWidth(w)
    img.scaleToHeight(h)
    img.set({ left: 0, top: 0, selectable: false, evented: false })
    fabricCanvas.add(img)
    fabricCanvas.sendObjectToBack(img)
  }
  drawPaths.forEach((p: any) => fabricCanvas.add(p))
  fabricCanvas.renderAll()
})

onMounted(() => {
  nextTick(initFabric)
})

onBeforeUnmount(() => {
  fabricCanvas?.dispose()
})
</script>
