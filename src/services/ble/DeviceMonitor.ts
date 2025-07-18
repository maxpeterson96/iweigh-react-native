import { Platform } from "react-native"
import type { Device } from "react-native-ble-plx"
import type { BleConnectionManager } from "./BleConnectionManager"
import type { DeviceParser } from "./DeviceParser"
import type { DeviceDataManager } from "./DeviceDataManager"

export class DeviceMonitor {
  private connectionManager: BleConnectionManager
  private deviceParser: DeviceParser
  private dataManager: DeviceDataManager
  private monitoringSubscription: any = null
  private extendedAdvertisingSupported = false
  private lastDeviceUpdateTime = 0
  private lastSuccessfulScan = 0

  // Health monitoring
  private monitoringHealthInterval: NodeJS.Timeout | null = null
  private lastHealthCheck = 0
  private consecutiveHealthFailures = 0
  private isRestarting = false
  private restartAttempts = 0
  private maxRestartAttempts = 10
  private baseRestartDelay = 2000
  private scanTimeoutTimer: NodeJS.Timeout | null = null
  private forceRestartTimer: NodeJS.Timeout | null = null
  private cleanupInterval: NodeJS.Timeout | null = null
  private statusUpdateInterval: NodeJS.Timeout | null = null

  private readonly HEALTH_CHECK_INTERVAL = 30000
  private readonly MAX_HEALTH_FAILURES = 2
  private readonly SCAN_TIMEOUT = 30000
  private readonly FORCE_RESTART_INTERVAL = 300000
  private readonly STATUS_UPDATE_INTERVAL = 10000

  constructor(connectionManager: BleConnectionManager, deviceParser: DeviceParser, dataManager: DeviceDataManager) {
    this.connectionManager = connectionManager
    this.deviceParser = deviceParser
    this.dataManager = dataManager
    this.detectExtendedAdvertisingSupported()
  }

  private async detectExtendedAdvertisingSupported(): Promise<void> {
    try {
      if (Platform.OS === "android") {
        this.extendedAdvertisingSupported = Platform.Version >= 26
      } else if (Platform.OS === "ios") {
        const iosVersion = Number.parseFloat(Platform.Version as string)
        this.extendedAdvertisingSupported = iosVersion >= 13.0
        console.log(`iOS version: ${iosVersion}, Extended advertising supported: ${this.extendedAdvertisingSupported}`)
      } else {
        this.extendedAdvertisingSupported = false
      }
      console.log("Extended advertising support detected:", this.extendedAdvertisingSupported)
    } catch (error) {
      console.warn("Failed to detect extended advertising support:", error)
      this.extendedAdvertisingSupported = false
    }
  }

  async startMonitoring(): Promise<void> {
    try {
      const hasPermissions = await this.connectionManager.requestPermissions()
      if (!hasPermissions) {
        throw new Error("Required permissions not granted")
      }

      await this.connectionManager.waitForBluetoothReady()

      console.log("Starting unified device monitoring...")

      await this.startMonitoringInternal()
      this.startPeriodicTasks()
      this.startHealthMonitoring()

      console.log("Unified device monitoring started successfully")
    } catch (error) {
      console.error("Monitoring error:", error)
      throw error
    }
  }

  async restartMonitoring(): Promise<void> {
    console.log("Restarting device monitoring...")

    try {
      this.stopMonitoring()
      await new Promise((resolve) => setTimeout(resolve, 1000))
      await this.startMonitoring()
      console.log("Device monitoring restarted successfully")
    } catch (error) {
      console.error("Failed to restart monitoring:", error)
      setTimeout(async () => {
        try {
          await this.startMonitoring()
        } catch (retryError) {
          console.error("Retry start monitoring failed:", retryError)
        }
      }, 2000)
      throw error
    }
  }

  stopMonitoring(): void {
    console.log("Stopping device monitoring")

    if (this.monitoringSubscription) {
      this.connectionManager.getBleManager().stopDeviceScan()
      this.monitoringSubscription = null
    }

    this.stopPeriodicTasks()
    this.stopHealthMonitoring()
    this.dataManager.clearPendingUpdates()
    this.isRestarting = false
    this.restartAttempts = 0
  }

  getMonitoringStatus(): boolean {
    return this.monitoringSubscription !== null && !this.isRestarting
  }

  getMonitoringHealth(): { isHealthy: boolean; lastUpdate: number } {
    const now = Date.now()
    const timeSinceLastScan = now - this.lastSuccessfulScan
    const isMonitoringActive = this.monitoringSubscription !== null

    return {
      isHealthy:
        isMonitoringActive &&
        timeSinceLastScan < this.SCAN_TIMEOUT &&
        !this.isRestarting &&
        this.consecutiveHealthFailures < this.MAX_HEALTH_FAILURES,
      lastUpdate: this.lastDeviceUpdateTime,
    }
  }

  private async startMonitoringInternal(): Promise<void> {
    try {
      if (this.monitoringSubscription) {
        this.connectionManager.getBleManager().stopDeviceScan()
        this.monitoringSubscription = null
        await new Promise((resolve) => setTimeout(resolve, 500))
      }

      const scanOptions = {
        allowDuplicates: true,
        scanMode:
          Platform.OS === "android" || Platform.OS === "ios" ? (this.extendedAdvertisingSupported ? 2 : 1) : undefined,
        legacyScan: !this.extendedAdvertisingSupported,
      }

      console.log("Starting continuous device monitoring with options:", scanOptions)

      this.monitoringSubscription = this.connectionManager
        .getBleManager()
        .startDeviceScan(null, scanOptions, (error: any, device: Device | null) => {
          if (error) {
            console.error("Monitoring error:", error)
            this.handleMonitoringError(error)
            return
          }

          if (device && this.deviceParser.isIWeighDevice(device)) {
            this.lastDeviceUpdateTime = Date.now()
            this.lastSuccessfulScan = Date.now()
            this.handleDeviceUpdate(device)
          }
        })

      this.restartAttempts = 0
      this.consecutiveHealthFailures = 0
      this.lastSuccessfulScan = Date.now()
      this.isRestarting = false

      console.log("Continuous monitoring started successfully")
    } catch (error) {
      console.error("Failed to start monitoring:", error)
      this.handleMonitoringError(error)
      throw error
    }
  }

  private handleMonitoringError(error: any): void {
    console.error("Monitoring error occurred:", error)

    if (this.isRestarting) {
      console.log("Already restarting, ignoring error")
      return
    }

    const delay = Math.min(this.baseRestartDelay * Math.pow(2, this.restartAttempts), 15000)
    console.log(`Scheduling monitoring restart in ${delay}ms (attempt ${this.restartAttempts + 1})`)

    setTimeout(() => {
      this.restartMonitoringInternal()
    }, delay)
  }

  private async restartMonitoringInternal(): Promise<void> {
    if (this.isRestarting) {
      console.log("Restart already in progress")
      return
    }

    // For scan screen, never give up - just limit the exponential backoff
    if (this.restartAttempts >= this.maxRestartAttempts) {
      console.warn("Max restart attempts reached, resetting counter and continuing")
      this.restartAttempts = 0 // Reset to continue trying
    }

    this.isRestarting = true
    this.restartAttempts++

    try {
      console.log(`Restarting monitoring internally (attempt ${this.restartAttempts})...`)

      if (this.monitoringSubscription) {
        this.connectionManager.getBleManager().stopDeviceScan()
        this.monitoringSubscription = null
      }

      await new Promise((resolve) => setTimeout(resolve, 1000))

      const state = await this.connectionManager.getBleManager().state()
      if (state !== "PoweredOn") {
        console.log(`Bluetooth not ready (${state}), waiting...`)
        await this.connectionManager.waitForBluetoothReady()
      }

      await this.startMonitoringInternal()

      console.log("Monitoring restarted successfully")
      this.restartAttempts = 0 // Reset on success
    } catch (error) {
      console.error("Failed to restart monitoring:", error)
      this.isRestarting = false

      // For scan screen, use shorter delays and always retry
      const delay = Math.min(this.baseRestartDelay * Math.pow(1.5, Math.min(this.restartAttempts, 5)), 5000)
      console.log(`Will retry restart in ${delay}ms`)
      setTimeout(() => {
        this.restartMonitoringInternal()
      }, delay)
    }
  }

  private handleDeviceUpdate(device: Device): void {
    const now = Date.now()
    const deviceId = device.id

    this.resetScanTimeout()

    const iweighDevice = this.deviceParser.parseIWeighDevice(device)
    if (!iweighDevice) {
      console.warn("Failed to parse device:", device.id, device.name)
      return
    }

    const stableDevice = this.dataManager.getStableDevice(deviceId)

    const mergedDevice = this.deviceParser.createStableDeviceData(stableDevice, iweighDevice, device, now)
    this.dataManager.updateDevice(deviceId, mergedDevice, now)

    // Always update UI for any device changes to ensure real-time updates
    const shouldUpdateUI = !stableDevice || this.deviceParser.isSignificantChange(stableDevice, iweighDevice) || 
                          (stableDevice && (stableDevice.isOnline !== iweighDevice.isOnline))

    console.log(
      `Update for ${mergedDevice.name}: GVW=${mergedDevice.gvw}kg, broadcast=${mergedDevice.weightBroadcastEnabled}, configured=${mergedDevice.isConfigured}, FSK=${mergedDevice.isFskEnabled}, shouldUpdate=${shouldUpdateUI}`,
    )

    this.dataManager.addPendingUpdate(deviceId, mergedDevice)

    // For real-time weight monitoring, always flush updates immediately
    this.dataManager.flushPendingUpdates()

    this.dataManager.notifyDeviceCallback(deviceId, mergedDevice)
  }

  private startPeriodicTasks(): void {
    this.cleanupInterval = setInterval(() => {
      this.dataManager.cleanupOldDevices()
    }, 300000)

    this.statusUpdateInterval = setInterval(() => {
      this.dataManager.updateDeviceOnlineStatus()
    }, this.STATUS_UPDATE_INTERVAL)

    this.resetScanTimeout()

    this.forceRestartTimer = setInterval(() => {
      console.log("Force restart timer triggered - restarting monitoring as safety measure")
      this.restartMonitoringInternal()
    }, this.FORCE_RESTART_INTERVAL)
  }

  private stopPeriodicTasks(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
      this.cleanupInterval = null
    }

    if (this.statusUpdateInterval) {
      clearInterval(this.statusUpdateInterval)
      this.statusUpdateInterval = null
    }

    if (this.scanTimeoutTimer) {
      clearTimeout(this.scanTimeoutTimer)
      this.scanTimeoutTimer = null
    }

    if (this.forceRestartTimer) {
      clearInterval(this.forceRestartTimer)
      this.forceRestartTimer = null
    }
  }

  private resetScanTimeout(): void {
    if (this.scanTimeoutTimer) {
      clearTimeout(this.scanTimeoutTimer)
    }

    this.scanTimeoutTimer = setTimeout(() => {
      console.warn("Scan timeout reached - no devices detected recently")
      if (!this.isRestarting) {
        this.restartMonitoringInternal()
      }
    }, this.SCAN_TIMEOUT)
  }

  private startHealthMonitoring(): void {
    this.lastHealthCheck = Date.now()
    this.consecutiveHealthFailures = 0

    this.monitoringHealthInterval = setInterval(() => {
      this.performHealthCheck()
    }, this.HEALTH_CHECK_INTERVAL)
  }

  private stopHealthMonitoring(): void {
    if (this.monitoringHealthInterval) {
      clearInterval(this.monitoringHealthInterval)
      this.monitoringHealthInterval = null
    }
  }

  private performHealthCheck(): void {
    const now = Date.now()
    const timeSinceLastUpdate = now - this.lastDeviceUpdateTime
    const timeSinceLastScan = now - this.lastSuccessfulScan
    const isMonitoringActive = this.monitoringSubscription !== null

    const isHealthy = isMonitoringActive && timeSinceLastScan < this.SCAN_TIMEOUT && !this.isRestarting

    if (!isHealthy) {
      this.consecutiveHealthFailures++
      console.warn(
        `Health check failed (${this.consecutiveHealthFailures}/${this.MAX_HEALTH_FAILURES}): ` +
          `monitoring=${isMonitoringActive}, lastScan=${Math.round(timeSinceLastScan / 1000)}s ago, ` +
          `restarting=${this.isRestarting}`,
      )

      // For scan screen, be more aggressive about restarting
      if (this.consecutiveHealthFailures >= this.MAX_HEALTH_FAILURES) {
        console.error("Multiple consecutive health failures, forcing restart")
        this.consecutiveHealthFailures = 0
        this.restartMonitoringInternal()
      }
    } else {
      if (this.consecutiveHealthFailures > 0) {
        console.log("Health check recovered")
        this.consecutiveHealthFailures = 0
      }
    }

    // Additional check: if monitoring is not active at all, restart immediately
    if (!isMonitoringActive && !this.isRestarting) {
      console.warn("Monitoring is not active, forcing immediate restart")
      this.restartMonitoringInternal()
    }

    this.lastHealthCheck = now
  }
}