import fs from 'fs/promises'
import path from 'path'
import { config } from '../config.js'
import type { Project, Shot, ProjectSummary, ProjectSettings } from '../types/index.js'

const PROJECTS_DIR = config.projectsDir

async function ensureDir(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true })
}

function projectDir(projectId: string) {
  return path.join(PROJECTS_DIR, projectId)
}

function shotDir(projectId: string, shotId: string) {
  return path.join(PROJECTS_DIR, projectId, shotId)
}

function projectJsonPath(projectId: string) {
  return path.join(projectDir(projectId), 'project.json')
}

function shotJsonPath(projectId: string, shotId: string) {
  return path.join(shotDir(projectId, shotId), 'shot.json')
}

// 生成唯一镜头 ID（毫秒时间戳 + 随机后缀，防止批量创建时 ID 碰撞）
export function generateShotId(): string {
  return `shot_${Date.now()}${Math.floor(Math.random() * 900 + 100)}`
}

// 生成唯一项目 ID
export function generateProjectId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9一-鿿]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  const ts = Date.now()
  return `${slug}-${ts}`
}

const defaultSettings: ProjectSettings = {
  aspect_ratio: '16:9',
  style_preset: '3d_animation',
  default_image_model: 'placeholder',
  image_width: 1024,
  image_height: 576,
}

export async function listProjects(): Promise<ProjectSummary[]> {
  await ensureDir(PROJECTS_DIR)
  const entries = await fs.readdir(PROJECTS_DIR, { withFileTypes: true })
  const summaries: ProjectSummary[] = []

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    try {
      const proj = await readProject(entry.name)
      summaries.push({
        id: proj.id,
        title: proj.title,
        description: proj.description,
        shot_count: proj.shot_order.length,
        updated_at: proj.updated_at,
        created_at: proj.created_at,
      })
    } catch {
      // 忽略损坏的项目目录
    }
  }

  return summaries.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

export async function readProject(projectId: string): Promise<Project> {
  const raw = await fs.readFile(projectJsonPath(projectId), 'utf-8')
  return JSON.parse(raw) as Project
}

export async function writeProject(project: Project): Promise<void> {
  await ensureDir(projectDir(project.id))
  await fs.writeFile(projectJsonPath(project.id), JSON.stringify(project, null, 2), 'utf-8')
}

export async function createProject(title: string, description = ''): Promise<Project> {
  const id = generateProjectId(title)
  const now = new Date().toISOString()
  const project: Project = {
    id,
    title,
    description,
    script: '',
    shot_order: [],
    settings: { ...defaultSettings },
    created_at: now,
    updated_at: now,
  }
  await writeProject(project)
  return project
}

export async function deleteProject(projectId: string): Promise<void> {
  await fs.rm(projectDir(projectId), { recursive: true, force: true })
}

export async function readShot(projectId: string, shotId: string): Promise<Shot> {
  const raw = await fs.readFile(shotJsonPath(projectId, shotId), 'utf-8')
  return JSON.parse(raw) as Shot
}

export async function writeShot(projectId: string, shot: Shot): Promise<void> {
  await ensureDir(shotDir(projectId, shot.id))
  await fs.writeFile(shotJsonPath(projectId, shot.id), JSON.stringify(shot, null, 2), 'utf-8')
}

export async function readAllShots(projectId: string): Promise<Shot[]> {
  const project = await readProject(projectId)
  const shots: Shot[] = []
  for (const shotId of project.shot_order) {
    try {
      shots.push(await readShot(projectId, shotId))
    } catch {
      // 镜头文件缺失时跳过
    }
  }
  return shots
}

export async function createShot(
  projectId: string,
  afterShotId: string | null | undefined,
  overrides: Partial<Shot> = {}
): Promise<Shot> {
  const id = generateShotId()
  const now = new Date().toISOString()
  const shot: Shot = {
    id,
    project_id: projectId,
    description: overrides.description ?? '',
    shot_type: overrides.shot_type ?? 'wide',
    prompt: overrides.prompt ?? '',
    negative_prompt: overrides.negative_prompt ?? 'blurry, low quality, watermark, text',
    current_version: 0,
    approved_version: 0,
    versions: [],
    notes: '',
    created_at: now,
    updated_at: now,
  }

  await ensureDir(shotDir(projectId, id))
  await writeShot(projectId, shot)

  // 更新项目排序
  const project = await readProject(projectId)
  if (afterShotId) {
    const idx = project.shot_order.indexOf(afterShotId)
    if (idx >= 0) {
      project.shot_order.splice(idx + 1, 0, id)
    } else {
      project.shot_order.push(id)
    }
  } else {
    project.shot_order.push(id)
  }
  project.updated_at = now
  await writeProject(project)

  return shot
}

export async function deleteShot(projectId: string, shotId: string): Promise<void> {
  await fs.rm(shotDir(projectId, shotId), { recursive: true, force: true })
  const project = await readProject(projectId)
  project.shot_order = project.shot_order.filter((id) => id !== shotId)
  project.updated_at = new Date().toISOString()
  await writeProject(project)
}

export async function updateShot(
  projectId: string,
  shotId: string,
  updates: Partial<Shot>
): Promise<Shot> {
  const shot = await readShot(projectId, shotId)
  const updated: Shot = {
    ...shot,
    ...updates,
    id: shot.id,
    project_id: shot.project_id,
    created_at: shot.created_at,
    updated_at: new Date().toISOString(),
  }
  await writeShot(projectId, updated)
  return updated
}

// 保存图片字节并追加到版本历史，返回新版本号
export async function saveImageVersion(
  projectId: string,
  shotId: string,
  imageBuffer: Buffer,
  meta: {
    model: Shot['versions'][0]['model']
    seed?: number | null
    source?: Shot['versions'][0]['source']
    steps?: number
    width?: number
    height?: number
  }
): Promise<number> {
  const shot = await readShot(projectId, shotId)
  const nextVersion = shot.versions.length > 0 ? Math.max(...shot.versions.map((v) => v.version)) + 1 : 1
  const filename = `v${nextVersion}.png`
  const filePath = path.join(shotDir(projectId, shotId), filename)

  await fs.writeFile(filePath, imageBuffer)

  const versionEntry: Shot['versions'][0] = {
    version: nextVersion,
    filename,
    generated_at: new Date().toISOString(),
    model: meta.model,
    seed: meta.seed ?? null,
    source: meta.source ?? 'generated',
    width: meta.width,
    height: meta.height,
    steps: meta.steps,
  }

  shot.versions.push(versionEntry)
  shot.current_version = nextVersion
  shot.updated_at = new Date().toISOString()
  await writeShot(projectId, shot)

  return nextVersion
}

export function getImagePath(projectId: string, shotId: string, filename: string): string {
  return path.join(PROJECTS_DIR, projectId, shotId, filename)
}
