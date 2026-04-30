import { config } from '../config.js'

export interface GenerateOptions {
  prompt: string
  negative_prompt?: string
  width?: number
  height?: number
  seed?: number
  steps?: number
  cfg_scale?: number
  model?: string
  imageSize?: string  // nano-banana 专用：'1K' | '2K' | '4K'
}

export interface GenerateResult {
  buffer: Buffer
  seed: number
  model: string
  width: number
  height: number
  steps: number
}

export async function generateImage(
  options: GenerateOptions,
  _shotLabel = ''
): Promise<GenerateResult> {
  const model = options.model ?? config.image.model

  if (model === 'sd_webui') return generateWithSDWebUI(options)
  if (model === 'comfyui') return generateWithComfyUI(options)

  // 柏拉图AI：plato_ai（用 .env 里配置的默认模型）或直接传模型名
  if (model === 'plato_ai' || model === 'nano-banana' || model === 'nano-banana-pro' || model === 'gpt-image-2') {
    const modelName = model === 'plato_ai' ? config.platoAI.model : model
    return generateWithPlatoAI(options, modelName)
  }

  throw new Error('placeholder')
}

async function generateWithPlatoAI(options: GenerateOptions, modelName = config.platoAI.model): Promise<GenerateResult> {
  const width = options.width ?? 1024
  const height = options.height ?? 576
  const size = `${width}x${height}`

  // nano-banana 用 image_size 控制输出质量（1K/2K/4K），gpt-image-2 不需要
  const imageSize = options.imageSize ?? null

  const body: Record<string, unknown> = {
    model: modelName,
    prompt: options.prompt,
    size,
    n: 1,
  }
  if (imageSize) body['image_size'] = imageSize

  const res = await fetch(`${config.platoAI.baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.platoAI.apiKey}`,
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`柏拉图AI 请求失败: ${res.status} ${errText}`)
  }

  const data = await res.json() as { data: Array<{ url?: string; b64_json?: string }> }
  const item = data.data?.[0]
  if (!item) throw new Error('柏拉图AI 未返回图片数据')

  let buffer: Buffer
  if (item.b64_json) {
    buffer = Buffer.from(item.b64_json, 'base64')
  } else if (item.url) {
    const imgRes = await fetch(item.url)
    if (!imgRes.ok) throw new Error(`下载生成图片失败: ${imgRes.status}`)
    buffer = Buffer.from(await imgRes.arrayBuffer())
  } else {
    throw new Error('柏拉图AI 返回格式异常')
  }

  return { buffer, seed: 0, model: 'plato_ai', width, height, steps: 0 }
}

async function generateWithSDWebUI(options: GenerateOptions): Promise<GenerateResult> {
  const width = options.width ?? 1024
  const height = options.height ?? 576
  const steps = options.steps ?? 20
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 32)

  const payload = {
    prompt: options.prompt,
    negative_prompt: options.negative_prompt ?? '',
    width,
    height,
    steps,
    cfg_scale: options.cfg_scale ?? 7,
    seed,
    sampler_name: 'DPM++ 2M Karras',
  }

  const res = await fetch(`${config.image.sdWebUIUrl}/sdapi/v1/txt2img`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!res.ok) {
    throw new Error(`SD WebUI 请求失败: ${res.status} ${res.statusText}`)
  }

  const data = (await res.json()) as { images: string[]; info: string }
  const buffer = Buffer.from(data.images[0], 'base64')

  let actualSeed = seed
  try {
    const info = JSON.parse(data.info) as { seed: number }
    actualSeed = info.seed
  } catch {}

  return { buffer, seed: actualSeed, model: 'sd_webui', width, height, steps }
}

async function generateWithComfyUI(options: GenerateOptions): Promise<GenerateResult> {
  console.warn('ComfyUI 集成暂未实现')
  throw new Error('ComfyUI 接口暂未实现')
}

export async function inpaintImage(
  _imageBuffer: Buffer,
  _maskBuffer: Buffer,
  _options: GenerateOptions
): Promise<GenerateResult> {
  if (config.image.model !== 'sd_webui') {
    throw new Error('局部重绘需要配置 SD WebUI，请在 .env 中设置 IMAGE_MODEL=sd_webui 和 SD_WEBUI_URL')
  }
  throw new Error('局部重绘接口开发中，请配置 SD WebUI 后使用')
}
