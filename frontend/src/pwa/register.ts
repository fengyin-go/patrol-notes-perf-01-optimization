// ── Service Worker 注册 ──
let swRegistration: ServiceWorkerRegistration | null = null

export async function registerSW(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    console.warn('Service Worker 不受当前浏览器支持')
    return false
  }

  try {
    swRegistration = await navigator.serviceWorker.register('/desk/sw.js', {
      scope: '/',
    })
    console.log('Service Worker 已注册:', swRegistration.scope)

    // 监听更新
    swRegistration.addEventListener('updatefound', () => {
      const newWorker = swRegistration?.installing
      if (!newWorker) return
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          console.log('新版本已就绪，刷新后生效')
          // 可以在这里提示用户刷新
        }
      })
    })

    // 定期检查更新
    setInterval(() => {
      void swRegistration?.update()
    }, 60 * 60 * 1000) // 每小时

    return true
  } catch (err) {
    console.error('Service Worker 注册失败:', err)
    return false
  }
}

export async function unregisterSW(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (registration) {
      await registration.unregister()
      console.log('Service Worker 已注销')
      return true
    }
    return false
  } catch {
    return false
  }
}

export function getSWRegistration(): ServiceWorkerRegistration | null {
  return swRegistration
}

// ── 缓存管理 ──
export async function precacheUrls(urls: string[]): Promise<void> {
  if (!('caches' in window)) return
  try {
    const cache = await caches.open('patrol-notes-v1')
    for (const url of urls) {
      try {
        await cache.add(url)
      } catch {
        console.warn('预缓存失败:', url)
      }
    }
    console.log(`预缓存完成: ${urls.length} 个资源`)
  } catch (err) {
    console.error('预缓存失败:', err)
  }
}

export async function getCachedResponse(url: string): Promise<Response | null> {
  if (!('caches' in window)) return null
  try {
    const cache = await caches.open('patrol-notes-v1')
    const response = await cache.match(url)
    return response ?? null
  } catch {
    return null
  }
}

export async function clearAllCaches(): Promise<void> {
  if (!('caches' in window)) return
  try {
    const keys = await caches.keys()
    await Promise.all(keys.map(key => caches.delete(key)))
    console.log('所有缓存已清理')
  } catch (err) {
    console.error('清理缓存失败:', err)
  }
}