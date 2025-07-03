import AsyncStorage from "@react-native-async-storage/async-storage"

const DEVICE_CONFIG_CACHE_KEY = "iweigh_device_configs"
const CACHE_EXPIRY_TIME = 1 * 60 * 60 * 1000 // 1 hours in milliseconds

export interface CachedDeviceConfig {
  deviceId: string
  serialNumber: string
  vin: string
  friendlyName?: string
  scaleType: string
  axleGroups: Array<{
    groupNumber: number
    name: string
    sensors: string[]
    sensorBitfield: number
  }>
  timestamp: number
}

export class DeviceConfigCache {
  private static cache: Map<string, CachedDeviceConfig> = new Map()
  private static initialized = false

  static async initialize(): Promise<void> {
    if (this.initialized) return

    try {
      const cachedData = await AsyncStorage.getItem(DEVICE_CONFIG_CACHE_KEY)
      if (cachedData) {
        const configs: CachedDeviceConfig[] = JSON.parse(cachedData)
        const now = Date.now()

        // Filter out expired configs
        const validConfigs = configs.filter((config) => now - config.timestamp < CACHE_EXPIRY_TIME)

        // Load valid configs into memory cache
        validConfigs.forEach((config) => {
          this.cache.set(config.deviceId, config)
        })

        console.log(`Loaded ${validConfigs.length} cached device configurations`)

        // If we filtered out expired configs, save the cleaned cache
        if (validConfigs.length !== configs.length) {
          await this.saveCache()
        }
      }
    } catch (error) {
      console.error("Failed to load device config cache:", error)
    }

    this.initialized = true
  }

  static async cacheDeviceConfig(config: CachedDeviceConfig): Promise<void> {
    config.timestamp = Date.now()
    this.cache.set(config.deviceId, config)
    await this.saveCache()
    console.log(`Cached configuration for device ${config.deviceId}`)
  }

  static getCachedConfig(deviceId: string): CachedDeviceConfig | null {
    const config = this.cache.get(deviceId)
    if (!config) return null

    // Check if cache is expired
    const now = Date.now()
    if (now - config.timestamp > CACHE_EXPIRY_TIME) {
      this.cache.delete(deviceId)
      this.saveCache()
      return null
    }

    return config
  }

  static isCacheValid(deviceId: string): boolean {
    const config = this.cache.get(deviceId)
    if (!config) return false

    const now = Date.now()
    return now - config.timestamp < CACHE_EXPIRY_TIME
  }

  static async clearCache(deviceId?: string): Promise<void> {
    if (deviceId) {
      this.cache.delete(deviceId)
      console.log(`Cleared cache for device ${deviceId}`)
    } else {
      this.cache.clear()
      console.log("Cleared all device config cache")
    }
    await this.saveCache()
  }

  static async clearExpiredCache(): Promise<void> {
    const now = Date.now()
    let removedCount = 0

    for (const [deviceId, config] of this.cache.entries()) {
      if (now - config.timestamp > CACHE_EXPIRY_TIME) {
        this.cache.delete(deviceId)
        removedCount++
      }
    }

    if (removedCount > 0) {
      await this.saveCache()
      console.log(`Cleared ${removedCount} expired device configs from cache`)
    }
  }

  private static async saveCache(): Promise<void> {
    try {
      const configs = Array.from(this.cache.values())
      await AsyncStorage.setItem(DEVICE_CONFIG_CACHE_KEY, JSON.stringify(configs))
    } catch (error) {
      console.error("Failed to save device config cache:", error)
    }
  }

  static getCacheStats(): { totalConfigs: number; oldestTimestamp: number; newestTimestamp: number } {
    const configs = Array.from(this.cache.values())
    if (configs.length === 0) {
      return { totalConfigs: 0, oldestTimestamp: 0, newestTimestamp: 0 }
    }

    const timestamps = configs.map((c) => c.timestamp)
    return {
      totalConfigs: configs.length,
      oldestTimestamp: Math.min(...timestamps),
      newestTimestamp: Math.max(...timestamps),
    }
  }
}