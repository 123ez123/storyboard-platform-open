import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { projectsApi } from '@/api/projects'
import { shotsApi } from '@/api/shots'
import { aiApi } from '@/api/ai'
import type { Project, Shot, ProjectSummary, ShotType } from '@/types'

export const useProjectStore = defineStore('project', () => {
  const projects = ref<ProjectSummary[]>([])
  const currentProject = ref<Project | null>(null)
  const shots = ref<Shot[]>([])

  const loadingProject = ref(false)
  const savingShot = ref<string | null>(null)
  const parsingScript = ref(false)
  const generatingShot = ref<string | null>(null)
  const batchGenerating = ref(false)
  const batchProgress = ref(0)
  const batchTotal = ref(0)

  const orderedShots = computed(() => {
    if (!currentProject.value) return []
    return currentProject.value.shot_order
      .map((id) => shots.value.find((s) => s.id === id))
      .filter((s): s is Shot => !!s)
  })

  async function fetchProjects() {
    projects.value = await projectsApi.list()
  }

  async function fetchProject(id: string) {
    loadingProject.value = true
    try {
      const project = await projectsApi.get(id)
      currentProject.value = project
      shots.value = project.shots ?? []
    } finally {
      loadingProject.value = false
    }
  }

  async function createProject(title: string, description = '') {
    const project = await projectsApi.create(title, description)
    projects.value.unshift({
      id: project.id,
      title: project.title,
      description: project.description,
      shot_count: 0,
      updated_at: project.updated_at,
      created_at: project.created_at,
    })
    return project
  }

  async function deleteProject(id: string) {
    await projectsApi.delete(id)
    projects.value = projects.value.filter((p) => p.id !== id)
    if (currentProject.value?.id === id) {
      currentProject.value = null
      shots.value = []
    }
  }

  async function parseScript(script: string) {
    if (!currentProject.value) return
    parsingScript.value = true
    try {
      const { shots: newShots } = await aiApi.parseScript(
        currentProject.value.id,
        script,
        currentProject.value.settings.style_preset
      )
      // 重新拉取项目（shot_order 已更新）
      await fetchProject(currentProject.value.id)
    } finally {
      parsingScript.value = false
    }
  }

  async function addShot(afterShotId: string | null = null) {
    if (!currentProject.value) return null
    const shot = await shotsApi.create(currentProject.value.id, {
      after_shot_id: afterShotId,
    })
    shots.value.push(shot)
    // 刷新项目以获取最新 shot_order
    await fetchProject(currentProject.value.id)
    return shot
  }

  async function deleteShot(shotId: string) {
    if (!currentProject.value) return
    await shotsApi.delete(currentProject.value.id, shotId)
    shots.value = shots.value.filter((s) => s.id !== shotId)
    if (currentProject.value) {
      currentProject.value.shot_order = currentProject.value.shot_order.filter((id) => id !== shotId)
    }
  }

  async function updateShot(
    shotId: string,
    data: Partial<{
      description: string
      shot_type: ShotType
      prompt: string
      negative_prompt: string
      notes: string
      current_version: number
      approved_version: number
    }>
  ) {
    if (!currentProject.value) return
    savingShot.value = shotId
    try {
      const updated = await shotsApi.update(currentProject.value.id, shotId, data)
      const idx = shots.value.findIndex((s) => s.id === shotId)
      if (idx >= 0) shots.value[idx] = updated
      return updated
    } finally {
      savingShot.value = null
    }
  }

  async function refreshShot(projectId: string, shotId: string) {
    try {
      const updated = await shotsApi.get(projectId, shotId)
      const idx = shots.value.findIndex((s) => s.id === shotId)
      if (idx >= 0) shots.value[idx] = updated
      else shots.value.push(updated)
    } catch { /* 忽略：可能已被删除 */ }
  }

  function removeShotLocally(shotId: string) {
    shots.value = shots.value.filter((s) => s.id !== shotId)
    if (currentProject.value) {
      currentProject.value.shot_order = currentProject.value.shot_order.filter((id) => id !== shotId)
    }
  }

  async function batchGenerateImages() {
    if (!currentProject.value || batchGenerating.value) return
    const pending = orderedShots.value.filter((s) => s.current_version === 0)
    if (pending.length === 0) return

    batchGenerating.value = true
    batchProgress.value = 0
    batchTotal.value = pending.length
    try {
      for (const shot of pending) {
        generatingShot.value = shot.id
        try {
          const { shot: updated } = await shotsApi.generate(currentProject.value.id, shot.id, {})
          const idx = shots.value.findIndex((s) => s.id === shot.id)
          if (idx >= 0) shots.value[idx] = updated
        } catch {
          // 单张失败继续处理下一张
        } finally {
          batchProgress.value++
          generatingShot.value = null
        }
      }
    } finally {
      batchGenerating.value = false
      generatingShot.value = null
    }
  }

  async function generateShotImage(shotId: string, options: { prompt?: string; negative_prompt?: string; seed?: number; steps?: number; model?: string; width?: number; height?: number; imageSize?: string } = {}) {
    if (!currentProject.value) return
    generatingShot.value = shotId
    try {
      const { shot } = await shotsApi.generate(currentProject.value.id, shotId, options)
      const idx = shots.value.findIndex((s) => s.id === shotId)
      if (idx >= 0) shots.value[idx] = shot
      return shot
    } finally {
      generatingShot.value = null
    }
  }

  async function uploadShotImage(shotId: string, file: File) {
    if (!currentProject.value) return
    const { shot } = await shotsApi.upload(currentProject.value.id, shotId, file)
    const idx = shots.value.findIndex((s) => s.id === shotId)
    if (idx >= 0) shots.value[idx] = shot
    return shot
  }

  async function saveShotSketch(shotId: string, blob: Blob) {
    if (!currentProject.value) return
    const { shot } = await shotsApi.saveSketch(currentProject.value.id, shotId, blob)
    const idx = shots.value.findIndex((s) => s.id === shotId)
    if (idx >= 0) shots.value[idx] = shot
    return shot
  }

  async function inpaintShot(shotId: string, imageBlob: Blob, maskBlob: Blob, prompt: string, negativePrompt: string) {
    if (!currentProject.value) return
    generatingShot.value = shotId
    try {
      const { shot } = await shotsApi.inpaint(
        currentProject.value.id,
        shotId,
        imageBlob,
        maskBlob,
        prompt,
        negativePrompt
      )
      const idx = shots.value.findIndex((s) => s.id === shotId)
      if (idx >= 0) shots.value[idx] = shot
      return shot
    } finally {
      generatingShot.value = null
    }
  }

  async function approveVersion(shotId: string, version: number) {
    if (!currentProject.value) return
    const shot = await shotsApi.approve(currentProject.value.id, shotId, version)
    const idx = shots.value.findIndex((s) => s.id === shotId)
    if (idx >= 0) shots.value[idx] = shot
    return shot
  }

  async function reorderShots(newOrder: string[]) {
    if (!currentProject.value) return
    await projectsApi.reorder(currentProject.value.id, newOrder)
    currentProject.value.shot_order = newOrder
  }

  function getShotImageUrl(projectId: string, shotId: string, version: number) {
    if (version === 0) return null
    return `/images/${projectId}/${shotId}/v${version}.png`
  }

  function getCurrentImageUrl(shot: Shot) {
    const ver = shot.approved_version || shot.current_version
    return getShotImageUrl(shot.project_id, shot.id, ver)
  }

  return {
    projects,
    currentProject,
    shots,
    orderedShots,
    loadingProject,
    savingShot,
    parsingScript,
    generatingShot,
    batchGenerating,
    batchProgress,
    batchTotal,
    fetchProjects,
    fetchProject,
    createProject,
    deleteProject,
    parseScript,
    addShot,
    deleteShot,
    updateShot,
    generateShotImage,
    batchGenerateImages,
    uploadShotImage,
    saveShotSketch,
    inpaintShot,
    approveVersion,
    reorderShots,
    getShotImageUrl,
    getCurrentImageUrl,
    refreshShot,
    removeShotLocally,
  }
})
