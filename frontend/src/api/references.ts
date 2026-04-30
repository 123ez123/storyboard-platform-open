import client from './client'

export interface RefMeta {
  id: string
  filename: string
  name: string
  type: 'character' | 'scene' | 'style' | 'other'
  uploaded_at: string
}

export interface BrowseFile {
  name: string
  path: string
}

export const refsApi = {
  list: (projectId: string) =>
    client.get<RefMeta[]>(`/projects/${projectId}/references`).then(r => r.data),

  upload: (projectId: string, file: File, type: RefMeta['type'], name?: string) => {
    const form = new FormData()
    form.append('file', file)
    form.append('type', type)
    form.append('name', name || file.name)
    return client.post<RefMeta>(`/projects/${projectId}/references`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data)
  },

  importPaths: (projectId: string, paths: string[], type: RefMeta['type'] = 'other') =>
    client.post<RefMeta[]>(`/projects/${projectId}/references/import`, { paths, type }).then(r => r.data),

  delete: (projectId: string, refId: string) =>
    client.delete(`/projects/${projectId}/references/${refId}`),

  browseFolder: (folderPath: string) =>
    client.get<BrowseFile[]>('/files/browse', { params: { path: folderPath } }).then(r => r.data),

  imageSrc: (filePath: string) =>
    `/api/files/image?path=${encodeURIComponent(filePath)}`,
}
