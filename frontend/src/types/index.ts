export interface ShotVersion {
  version: number
  filename: string
  generated_at: string
  model: 'sd_webui' | 'comfyui' | 'placeholder' | 'uploaded' | 'sketch' | 'plato_ai'
  seed?: number | null
  source?: 'generated' | 'uploaded' | 'sketch'
  width?: number
  height?: number
  steps?: number
}

export type ShotType =
  | 'wide'
  | 'medium'
  | 'close'
  | 'extreme-close'
  | 'over-shoulder'
  | 'pov'
  | 'aerial'
  | 'tracking'
  | 'establishing'
  | 'dutch-angle'

export interface Shot {
  id: string
  project_id: string
  description: string
  shot_type: ShotType
  prompt: string
  negative_prompt: string
  current_version: number
  approved_version: number
  versions: ShotVersion[]
  notes: string
  created_at: string
  updated_at: string
}

export interface ProjectSettings {
  aspect_ratio: '16:9' | '1:1' | '4:3' | '9:16'
  style_preset: string
  default_image_model: string
  image_width: number
  image_height: number
}

export interface Project {
  id: string
  title: string
  description: string
  script: string
  shot_order: string[]
  settings: ProjectSettings
  shots?: Shot[]
  created_at: string
  updated_at: string
}

export interface ProjectSummary {
  id: string
  title: string
  description: string
  shot_count: number
  updated_at: string
  created_at: string
}

export const SHOT_TYPE_LABELS: Record<ShotType, string> = {
  wide: '远景',
  medium: '中景',
  close: '近景',
  'extreme-close': '特写',
  'over-shoulder': '过肩',
  pov: '主观视角',
  aerial: '航拍',
  tracking: '跟拍',
  establishing: '建立镜',
  'dutch-angle': '斜角',
}

export const MODEL_LABELS: Record<string, string> = {
  placeholder: '占位图',
  uploaded: '手动上传',
  sketch: '手绘草图',
  plato_ai: '柏拉图AI',
  sd_webui: 'SD WebUI',
  comfyui: 'ComfyUI',
}
