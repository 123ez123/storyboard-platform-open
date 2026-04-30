import 'dotenv/config'
import path from 'path'

const rawProjectsDir = process.env.PROJECTS_DIR ?? 'f:/claude/0430/projects'

export const config = {
  port: parseInt(process.env.PORT ?? '3001', 10),
  projectsDir: rawProjectsDir.replace(/\\/g, '/'),

  llm: {
    baseUrl: process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
    apiKey: process.env.LLM_API_KEY ?? '',
    model: process.env.LLM_MODEL ?? 'gpt-4o',
  },

  image: {
    model: (process.env.IMAGE_MODEL ?? 'placeholder') as 'sd_webui' | 'comfyui' | 'placeholder' | 'plato_ai',
    sdWebUIUrl: process.env.SD_WEBUI_URL ?? 'http://127.0.0.1:7860',
    comfyUIUrl: process.env.COMFYUI_URL ?? 'http://127.0.0.1:8188',
  },

  platoAI: {
    apiKey: process.env.PLATO_AI_API_KEY ?? '',
    model: process.env.PLATO_AI_MODEL ?? 'nano-banana-pro',
    baseUrl: 'https://api.bltcy.ai/v1',
  },
}
