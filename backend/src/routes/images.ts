import type { FastifyInstance } from 'fastify'
import * as fsService from '../services/fileSystem.js'
import { generateImage, inpaintImage } from '../services/imageGenerator.js'
import { broadcast } from '../services/sse.js'
import type { GenerateImageBody } from '../types/index.js'
import { config } from '../config.js'

export async function imagesRoutes(fastify: FastifyInstance) {
  // 生成图像
  fastify.post<{ Params: { id: string; shotId: string }; Body: GenerateImageBody }>(
    '/projects/:id/shots/:shotId/generate',
    async (request, reply) => {
      try {
        const shot = await fsService.readShot(request.params.id, request.params.shotId)
        const project = await fsService.readProject(request.params.id)

        const result = await generateImage(
          {
            prompt: request.body.prompt ?? shot.prompt,
            negative_prompt: request.body.negative_prompt ?? shot.negative_prompt,
            width: request.body.width ?? project.settings.image_width,
            height: request.body.height ?? project.settings.image_height,
            seed: request.body.seed,
            steps: request.body.steps,
            cfg_scale: request.body.cfg_scale,
            model: request.body.model,
            imageSize: request.body.imageSize,
          },
          `镜头 ${request.params.shotId}`
        )

        const version = await fsService.saveImageVersion(
          request.params.id,
          request.params.shotId,
          result.buffer,
          {
            model: result.model as any,
            seed: result.seed,
            source: 'generated',
            width: result.width,
            height: result.height,
            steps: result.steps,
          }
        )

        const updatedShot = await fsService.readShot(request.params.id, request.params.shotId)
        broadcast('shot:updated', { project_id: request.params.id, shot_id: request.params.shotId })
        return { version, shot: updatedShot }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '生成失败'
        return reply.code(500).send({ error: 'GENERATE_FAILED', message: msg })
      }
    }
  )

  // 上传图像
  fastify.post<{ Params: { id: string; shotId: string } }>(
    '/projects/:id/shots/:shotId/upload',
    async (request, reply) => {
      try {
        const data = await request.file()
        if (!data) {
          return reply.code(400).send({ error: 'NO_FILE', message: '未找到上传文件' })
        }

        const chunks: Buffer[] = []
        for await (const chunk of data.file) {
          chunks.push(chunk)
        }
        const buffer = Buffer.concat(chunks)

        const version = await fsService.saveImageVersion(
          request.params.id,
          request.params.shotId,
          buffer,
          { model: 'uploaded', source: 'uploaded' }
        )

        const updatedShot = await fsService.readShot(request.params.id, request.params.shotId)
        return { version, shot: updatedShot }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '上传失败'
        return reply.code(500).send({ error: 'UPLOAD_FAILED', message: msg })
      }
    }
  )

  // 局部重绘
  fastify.post<{ Params: { id: string; shotId: string } }>(
    '/projects/:id/shots/:shotId/inpaint',
    async (request, reply) => {
      try {
        const parts = request.parts()
        let imageBuffer: Buffer | null = null
        let maskBuffer: Buffer | null = null
        let prompt = ''
        let negativePrompt = ''

        for await (const part of parts) {
          if (part.type === 'file') {
            const chunks: Buffer[] = []
            for await (const chunk of part.file) {
              chunks.push(chunk)
            }
            if (part.fieldname === 'image') imageBuffer = Buffer.concat(chunks)
            if (part.fieldname === 'mask') maskBuffer = Buffer.concat(chunks)
          } else {
            if (part.fieldname === 'prompt') prompt = part.value as string
            if (part.fieldname === 'negative_prompt') negativePrompt = part.value as string
          }
        }

        if (!imageBuffer || !maskBuffer) {
          return reply.code(400).send({ error: 'MISSING_FILES', message: '需要同时上传 image 和 mask' })
        }

        const shot = await fsService.readShot(request.params.id, request.params.shotId)
        const result = await inpaintImage(imageBuffer, maskBuffer, {
          prompt: prompt || shot.prompt,
          negative_prompt: negativePrompt || shot.negative_prompt,
        })

        const version = await fsService.saveImageVersion(
          request.params.id,
          request.params.shotId,
          result.buffer,
          { model: result.model as any, seed: result.seed, source: 'generated' }
        )

        const updatedShot = await fsService.readShot(request.params.id, request.params.shotId)
        return { version, shot: updatedShot }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '局部重绘失败'
        return reply.code(500).send({ error: 'INPAINT_FAILED', message: msg })
      }
    }
  )

  // 保存草图为版本
  fastify.post<{ Params: { id: string; shotId: string } }>(
    '/projects/:id/shots/:shotId/sketch',
    async (request, reply) => {
      try {
        const data = await request.file()
        if (!data) {
          return reply.code(400).send({ error: 'NO_FILE', message: '未找到草图文件' })
        }

        const chunks: Buffer[] = []
        for await (const chunk of data.file) {
          chunks.push(chunk)
        }
        const buffer = Buffer.concat(chunks)

        const version = await fsService.saveImageVersion(
          request.params.id,
          request.params.shotId,
          buffer,
          { model: 'sketch', source: 'sketch' }
        )

        const updatedShot = await fsService.readShot(request.params.id, request.params.shotId)
        return { version, shot: updatedShot }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '草图保存失败'
        return reply.code(500).send({ error: 'SKETCH_FAILED', message: msg })
      }
    }
  )

  // 设置确认版本
  fastify.patch<{ Params: { id: string; shotId: string; version: string } }>(
    '/projects/:id/shots/:shotId/approve/:version',
    async (request, reply) => {
      try {
        const version = parseInt(request.params.version, 10)
        const shot = await fsService.updateShot(request.params.id, request.params.shotId, {
          approved_version: version,
          current_version: version,
        })
        return shot
      } catch {
        return reply.code(404).send({ error: 'NOT_FOUND', message: '镜头不存在' })
      }
    }
  )
}
