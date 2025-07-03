import type { IWeighDevice } from "../../types/Device"

export class DeviceDataManager {
  private discoveredDevices: Map<string, IWeighDevice> = new Map()
  private deviceLastSeen: Map<string, number> = new Map()
  private deviceStableData: Map<string, IWeighDevice> = new Map()
  private deviceUpdateCallbacks: Map<string, (device: IWeighDevice) => void> = new Map()
  private globalUpdateCallbacks: Set<(devices: IWeighDevice[]) => void> = new Set()
  private lastUIUpdate: Map<string, number> = new Map()
  private pendingUpdates: Map<string, IWeighDevice> = new Map()
  private updateThrottleTimer: NodeJS.Timeout | null = null

  private readonly DEVICE_CLEANUP_INTERVAL = 120000 // Remove devices not seen for 2 minutes (reduced from 5)
  private readonly DEVICE_OFFLINE_THRESHOLD = 15000 // Mark device offline after 15 seconds (reduced from 30)
  private readonly UI_UPDATE_THROTTLE = 500 // Update UI every 500ms max (reduced from 1000ms)

  getDiscoveredDevices(): IWeighDevice[] {
    return Array.from(this.discoveredDevices.values())
  }

  getDevice(deviceId: string): IWeighDevice | undefined {
    return this.discoveredDevices.get(deviceId)
  }

  getStableDevice(deviceId: string): IWeighDevice | undefined {
    return this.deviceStableData.get(deviceId)
  }

  updateDevice(deviceId: string, device: IWeighDevice, timestamp: number): void {
    const stableDevice = this.updateDeviceWithStability(deviceId, device, timestamp)
    // The updateDeviceWithStability method already handles all the cache updates
  }

  addPendingUpdate(deviceId: string, device: IWeighDevice): void {
    this.pendingUpdates.set(deviceId, device)
  }

  shouldUpdateUI(deviceId: string): boolean {
    const now = Date.now()
    const lastUpdate = this.lastUIUpdate.get(deviceId) || 0
    return now - lastUpdate > this.UI_UPDATE_THROTTLE
  }

  flushPendingUpdates(): void {
    if (this.updateThrottleTimer) {
      clearTimeout(this.updateThrottleTimer)
      this.updateThrottleTimer = null
    }

    if (this.pendingUpdates.size === 0) {
      return
    }

    const now = Date.now()

    // Update last UI update timestamps
    for (const deviceId of this.pendingUpdates.keys()) {
      this.lastUIUpdate.set(deviceId, now)
    }

    // Get all current devices
    const allDevices = Array.from(this.discoveredDevices.values())

    console.log(`Flushing ${this.pendingUpdates.size} pending updates, total devices: ${allDevices.length}`)

    // Notify all global update callbacks
    for (const callback of this.globalUpdateCallbacks) {
      try {
        callback(allDevices)
      } catch (error) {
        console.error("Error in global update callback:", error)
      }
    }

    this.pendingUpdates.clear()
  }

  scheduleThrottledUpdate(): void {
    if (!this.updateThrottleTimer) {
      this.updateThrottleTimer = setTimeout(() => {
        this.flushPendingUpdates()
      }, this.UI_UPDATE_THROTTLE)
    }
  }

  clearPendingUpdates(): void {
    if (this.updateThrottleTimer) {
      clearTimeout(this.updateThrottleTimer)
      this.updateThrottleTimer = null
    }
    this.pendingUpdates.clear()
  }

  updateDeviceOnlineStatus(): void {
    const now = Date.now()
    let statusChanged = false

    for (const [deviceId, device] of this.discoveredDevices.entries()) {
      const lastSeen = this.deviceLastSeen.get(deviceId) || 0
      const timeSinceLastSeen = now - lastSeen
      const wasOnline = device.isOnline !== false
      const isOnline = timeSinceLastSeen < this.DEVICE_OFFLINE_THRESHOLD

      if (wasOnline !== isOnline) {
        console.log(
          `Device ${device.name} status changed: ${isOnline ? "online" : "offline"} (last seen ${Math.round(timeSinceLastSeen / 1000)}s ago)`,
        )

        const updatedDevice: IWeighDevice = {
          ...device,
          isOnline,
          lastSeen: lastSeen,
        }

        this.discoveredDevices.set(deviceId, updatedDevice)
        this.deviceStableData.set(deviceId, updatedDevice)
        this.addPendingUpdate(deviceId, updatedDevice)
        statusChanged = true
      }
    }

    if (statusChanged) {
      this.flushPendingUpdates()
    }
  }

  cleanupOldDevices(): void {
    const now = Date.now()
    let removedCount = 0
    const devicesToRemove: string[] = []

    for (const [deviceId, lastSeen] of this.deviceLastSeen.entries()) {
      if (now - lastSeen > this.DEVICE_CLEANUP_INTERVAL) {
        const device = this.discoveredDevices.get(deviceId)
        console.log(
          `Removing old device: ${device?.name || deviceId} (last seen ${Math.round((now - lastSeen) / 60000)} minutes ago)`,
        )
        devicesToRemove.push(deviceId)
        removedCount++
      }
    }

    // Remove devices from all caches
    for (const deviceId of devicesToRemove) {
      this.discoveredDevices.delete(deviceId)
      this.deviceLastSeen.delete(deviceId)
      this.deviceStableData.delete(deviceId)
      this.deviceStabilityCache.delete(deviceId)
    }

    if (removedCount > 0) {
      console.log(`Cleaned up ${removedCount} old devices`)
      this.flushPendingUpdates()
    }

    // Also clean up expired stability cache
    this.cleanupStabilityCache()
  }

  clearDevices(): void {
    console.log("Clearing all discovered devices")
    this.discoveredDevices.clear()
    this.deviceLastSeen.clear()
    this.deviceStableData.clear()
    this.lastUIUpdate.clear()
    this.pendingUpdates.clear()
  }

  // Callback management
  registerGlobalUpdateCallback(callback: (devices: IWeighDevice[]) => void): void {
    this.globalUpdateCallbacks.add(callback)
    console.log(`Registered global update callback, total: ${this.globalUpdateCallbacks.size}`)
  }

  unregisterGlobalUpdateCallback(callback: (devices: IWeighDevice[]) => void): void {
    this.globalUpdateCallbacks.delete(callback)
    console.log(`Unregistered global update callback, remaining: ${this.globalUpdateCallbacks.size}`)
  }

  registerDeviceUpdateCallback(deviceId: string, callback: (device: IWeighDevice) => void): void {
    this.deviceUpdateCallbacks.set(deviceId, callback)
    console.log(`Registered device update callback for ${deviceId}`)
  }

  unregisterDeviceUpdateCallback(deviceId: string): void {
    this.deviceUpdateCallbacks.delete(deviceId)
    console.log(`Unregistered device update callback for ${deviceId}`)
  }

  notifyDeviceCallback(deviceId: string, device: IWeighDevice): void {
    const deviceCallback = this.deviceUpdateCallbacks.get(deviceId)
    if (deviceCallback) {
      try {
        deviceCallback(device)
      } catch (error) {
        console.error(`Error in device callback for ${deviceId}:`, error)
      }
    }
  }

  async updateDeviceInCache(deviceId: string, updatedDevice: IWeighDevice): Promise<void> {
    console.log(`Updating device ${deviceId} in cache`)

    this.discoveredDevices.set(deviceId, updatedDevice)
    this.deviceStableData.set(deviceId, updatedDevice)
    this.deviceLastSeen.set(deviceId, Date.now())

    // Force immediate UI update
    this.pendingUpdates.set(deviceId, updatedDevice)
    this.flushPendingUpdates()

    // Notify device-specific callbacks
    this.notifyDeviceCallback(deviceId, updatedDevice)
  }

  // Add device stability tracking
  private deviceStabilityCache: Map<string, IWeighDevice> = new Map()
  private readonly STABILITY_CACHE_DURATION = 30000 // 30 seconds

  // Enhanced device update with stability caching
  updateDeviceWithStability(deviceId: string, device: IWeighDevice, timestamp: number): IWeighDevice {
    // Get existing stable device data
    const existingStable = this.deviceStabilityCache.get(deviceId)
    const existingDevice = this.discoveredDevices.get(deviceId)

    // Validate that we have minimum required data
    if (
      !device.id ||
      !device.name ||
      device.name.trim() === "" ||
      !device.serialNumber ||
      device.serialNumber === "Unknown" ||
      device.serialNumber.trim() === ""
    ) {
      console.warn("Rejecting device with insufficient data:", deviceId, device)

      // If we have existing stable data, return that instead
      if (existingStable) {
        const updatedStableDevice = {
          ...existingStable,
          rssi: device.rssi || existingStable.rssi || -100,
          lastSeen: timestamp,
          isOnline: device.isOnline !== false,
        }
        this.discoveredDevices.set(deviceId, updatedStableDevice)
        this.deviceLastSeen.set(deviceId, timestamp)
        return updatedStableDevice
      }

      // Otherwise create a minimal valid device
      const minimalDevice: IWeighDevice = {
        id: deviceId,
        name: `Device ${deviceId.slice(-6)}`,
        serialNumber: deviceId.slice(-8).toUpperCase(),
        scaleType: "iWeigh",
        rssi: device.rssi || -100,
        gvw: 0,
        gcw: undefined,
        isConfigured: false,
        isOnline: device.isOnline !== false,
        friendlyName: undefined,
        vin: undefined,
        axleGroups: [],
        weightBroadcastEnabled: undefined,
        isFskEnabled: undefined,
        fskCurrentlyConnected: undefined,
        trailerConnected: undefined,
        linkedDevices: [],
        supportsFsk: false,
        lastSeen: timestamp,
      }

      this.discoveredDevices.set(deviceId, minimalDevice)
      this.deviceStableData.set(deviceId, minimalDevice)
      this.deviceStabilityCache.set(deviceId, minimalDevice)
      this.deviceLastSeen.set(deviceId, timestamp)

      return minimalDevice
    }

    // Create a stable device by merging with existing data
    let stableDevice: IWeighDevice

    if (existingStable && existingDevice) {
      // Merge new data with stable cache, prioritizing non-empty values
      stableDevice = {
        ...existingStable,
        ...device,
        // Preserve essential fields that shouldn't be lost
        id: device.id || existingStable.id,
        name: device.name?.trim() || existingStable.name || `Device ${device.serialNumber || deviceId.slice(-6)}`,
        serialNumber: device.serialNumber?.trim() || existingStable.serialNumber || deviceId.slice(-8).toUpperCase(),
        scaleType: device.scaleType?.trim() || existingStable.scaleType || "iWeigh",
        rssi: typeof device.rssi === "number" && !isNaN(device.rssi) ? device.rssi : existingStable.rssi || -100,
        isOnline: device.isOnline !== false,
        lastSeen: timestamp,
        // Preserve supportsFsk if already determined
        supportsFsk:
          device.supportsFsk ?? existingStable.supportsFsk ?? device.serialNumber?.startsWith("004") ?? false,
      }
    } else {
      // First time seeing this device or no stable cache
      stableDevice = {
        ...device,
        id: device.id || deviceId,
        name: device.name?.trim() || `Device ${device.serialNumber || deviceId.slice(-6)}`,
        serialNumber: device.serialNumber?.trim() || deviceId.slice(-8).toUpperCase(),
        scaleType: device.scaleType?.trim() || "iWeigh",
        rssi: typeof device.rssi === "number" && !isNaN(device.rssi) ? device.rssi : -100,
        isOnline: device.isOnline !== false,
        lastSeen: timestamp,
        supportsFsk: device.supportsFsk ?? device.serialNumber?.startsWith("004") ?? false,
      }
    }

    // Update all caches
    this.discoveredDevices.set(deviceId, stableDevice)
    this.deviceStableData.set(deviceId, stableDevice)
    this.deviceStabilityCache.set(deviceId, stableDevice)
    this.deviceLastSeen.set(deviceId, timestamp)

    return stableDevice
  }

  // Clean up expired stability cache entries
  cleanupStabilityCache(): void {
    const now = Date.now()
    const expiredDevices: string[] = []

    for (const [deviceId, device] of this.deviceStabilityCache.entries()) {
      const lastSeen = this.deviceLastSeen.get(deviceId) || 0
      if (now - lastSeen > this.STABILITY_CACHE_DURATION) {
        expiredDevices.push(deviceId)
      }
    }

    for (const deviceId of expiredDevices) {
      this.deviceStabilityCache.delete(deviceId)
    }
  }
}
