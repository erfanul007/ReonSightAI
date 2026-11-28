const STORE = 'files'
const urls = new Map<string, string>()

function openUploads(): Promise<IDBDatabase | undefined> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(undefined)
    const request = indexedDB.open('reonsight-mock-uploads', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(undefined)
    request.onblocked = () => resolve(undefined)
  })
}

export async function prepareUpload(file: File) {
  const url = URL.createObjectURL(file)
  const database = await openUploads().catch(() => undefined)
  if (database) {
    await new Promise<void>((resolve) => {
      const transaction = database.transaction(STORE, 'readwrite')
      transaction.objectStore(STORE).put(file, url)
      transaction.oncomplete = transaction.onabort = transaction.onerror = () => resolve()
    }).catch(() => undefined)
    database.close()
  }
  urls.set(url, url)
  return url
}

export async function restoreUpload(url: string | undefined): Promise<string | undefined> {
  if (!url?.startsWith('blob:')) return url
  if (urls.has(url)) return urls.get(url)
  const database = await openUploads().catch(() => undefined)
  if (!database) return url
  const file = await new Promise<Blob | undefined>((resolve) => {
    const request = database.transaction(STORE, 'readonly').objectStore(STORE).get(url)
    request.onsuccess = () => resolve(request.result as Blob | undefined)
    request.onerror = () => resolve(undefined)
  }).catch(() => undefined)
  database.close()
  const cached = urls.get(url)
  if (cached) return cached
  const localUrl = file ? URL.createObjectURL(file) : url
  urls.set(url, localUrl)
  return localUrl
}
