import { BleManager as BlePlxManager } from "react-native-ble-plx"
import { Platform } from "react-native"
import { PERMISSIONS, request, RESULTS } from "react-native-permissions"

export class BleConnectionManager {
  private bleManager: BlePlxManager
  private activeOperations: Map<string, { cancel: () => void; deviceId: string }> = new Map()
  private operationCounter = 0

  constructor() {
    this.bleManager = new BlePlxManager()
  }

  getBleManager(): BlePlxManager {
    return this.bleManager
  }

  async isDeviceConnected(deviceId: string): Promise<boolean> {
    try {
      return await this.bleManager.isDeviceConnected(deviceId)
    } catch (error) {
      console.error("Error checking device connection status:", error)
      return false
    }
  }

  async requestPermissions(): Promise<boolean> {
    try {
      if (Platform.OS === "android") {
        if (Platform.Version >= 31) {
          const permissions = [
            PERMISSIONS.ANDROID.BLUETOOTH_SCAN,
            PERMISSIONS.ANDROID.BLUETOOTH_CONNECT,
            PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION,
          ]
          const results = await Promise.all(permissions.map((permission) => request(permission)))
          return results.every((result) => result === RESULTS.GRANTED)
        } else {
          const permissions = [PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION, PERMISSIONS.ANDROID.ACCESS_COARSE_LOCATION]
          const results = await Promise.all(permissions.map((permission) => request(permission)))
          return results.every((result) => result === RESULTS.GRANTED)
        }
      } else {
        return true
      }
    } catch (error) {
      console.error("Permission request error:", error)
      return false
    }
  }

  async waitForBluetoothReady(): Promise<void> {
    return new Promise((resolve, reject) => {
      const checkState = async () => {
        try {
          const state = await this.bleManager.state()
          console.log("Bluetooth state:", state)

          if (state === "PoweredOn") {
            resolve()
          } else if (state === "PoweredOff") {
            reject(new Error("Bluetooth is turned off. Please enable Bluetooth."))
          } else if (state === "Unauthorized") {
            reject(new Error("Bluetooth permission denied. Please grant Bluetooth permissions."))
          } else {
            setTimeout(checkState, 1000)
          }
        } catch (error) {
          reject(error)
        }
      }

      checkState()
    })
  }

  async retryOperation<T>(
    operation: () => Promise<T>,
    operationName: string,
    onProgress?: (message: string, attempt: number) => void,
    deviceId?: string,
  ): Promise<T> {
    const maxRetries = 5
    const retryMessages = [
      `${operationName}...`,
      "Almost there...",
      "This is taking longer than expected...",
      "You sure you don't want to grab a coffee?",
      "Last try, I promise!",
    ]

    const operationId = `${operationName}_${++this.operationCounter}`
    let cancelled = false

    // Register cancellable operation if deviceId provided
    if (deviceId) {
      this.activeOperations.set(operationId, {
        cancel: () => {
          cancelled = true
        },
        deviceId,
      })
    }

    const retryStartTime = Date.now()
    console.log("DEVICE_FETCH", "Retry operation starting", {
      operationName,
      operationId,
      maxRetries,
      deviceId,
      timestamp: retryStartTime,
    })

    try {
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        if (cancelled) {
          throw new Error(`Operation cancelled: ${operationName}`)
        }

        const attemptStartTime = Date.now()
        try {
          if (onProgress) {
            onProgress(retryMessages[attempt - 1], attempt)
          }

          console.log("DEVICE_FETCH", "Retry operation attempt starting", {
            operationName,
            attempt,
            maxRetries,
            deviceId,
            timestamp: attemptStartTime,
          })

          const result = await operation()
          const attemptEndTime = Date.now()

          console.log("DEVICE_FETCH", "Retry operation attempt successful", {
            operationName,
            attempt,
            deviceId,
            attemptTime: attemptEndTime - attemptStartTime,
            totalTime: attemptEndTime - retryStartTime,
            timestamp: attemptEndTime,
          })

          return result
        } catch (error) {
          const attemptEndTime = Date.now()

          if (cancelled) {
            console.log("DEVICE_FETCH", "Retry operation cancelled", {
              operationName,
              attempt,
              deviceId,
              attemptTime: attemptEndTime - attemptStartTime,
            })
            throw new Error(`Operation cancelled: ${operationName}`)
          }

          console.error("DEVICE_FETCH", "Retry operation attempt failed", {
            operationName,
            attempt,
            maxRetries,
            deviceId,
            error: error instanceof Error ? error.message : String(error),
            attemptTime: attemptEndTime - attemptStartTime,
            timestamp: attemptEndTime,
          })

          if (attempt === maxRetries) {
            const finalTime = Date.now()
            console.error("DEVICE_FETCH", "All retry attempts exhausted, throwing error", {
              operationName,
              maxRetries,
              deviceId,
              finalError: error instanceof Error ? error.message : String(error),
              totalRetryTime: finalTime - retryStartTime,
              timestamp: finalTime,
            })
            throw error
          }

          const delay = 1000 * attempt
          console.log("DEVICE_FETCH", "Waiting before retry", {
            operationName,
            attempt,
            nextAttempt: attempt + 1,
            delayMs: delay,
            deviceId,
            timestamp: Date.now(),
          })

          await new Promise((resolve) => setTimeout(resolve, delay))
        }
      }

      throw new Error(`${operationName} failed after ${maxRetries} attempts`)
    } finally {
      if (deviceId) {
        this.activeOperations.delete(operationId)
      }
    }
  }

  cancelDeviceOperations(deviceId: string): void {
    for (const [operationId, operation] of this.activeOperations.entries()) {
      if (operation.deviceId === deviceId) {
        operation.cancel()
        this.activeOperations.delete(operationId)
      }
    }
    console.log(`Cancelled all active operations for device: ${deviceId}`)
  }

    async connect(deviceId: string, onProgress?: (message: string, attempt: number) => void): Promise<void> {
    return this.retryOperation(
      async () => {
        const startTime = Date.now()
        console.log("DEVICE_FETCH", "BleConnectionManager checking connection status", {
          deviceId,
          timestamp: startTime,
        })

        // Check if device is already connected
        try {
          const connectedDevices = await this.bleManager.connectedDevices([])
          const alreadyConnected = connectedDevices.find(d => d.id === deviceId)

          if (alreadyConnected) {
            console.log("DEVICE_FETCH", "Device already connected, skipping connection", {
              deviceId,
              deviceName: alreadyConnected.name,
              timestamp: Date.now(),
            })
            return
          }
        } catch (error) {
          console.log("DEVICE_FETCH", "Could not check connection status, proceeding with connection", {
            deviceId,
            error: error instanceof Error ? error.message : String(error),
          })
        }

        console.log("DEVICE_FETCH", "BleConnectionManager attempting device connection", {
          deviceId,
          timestamp: startTime,
        })

        const connectStartTime = Date.now()
        const device = await this.bleManager.connectToDevice(deviceId)
        const connectEndTime = Date.now()

        console.log("DEVICE_FETCH", "Device connected, starting service discovery", {
          deviceId,
          deviceName: device.name,
          connectTime: connectEndTime - connectStartTime,
          timestamp: connectEndTime,
        })

        const discoveryStartTime = Date.now()
        await device.discoverAllServicesAndCharacteristics()
        const discoveryEndTime = Date.now()

        console.log("DEVICE_FETCH", "Services and characteristics discovered", {
          deviceId,
          deviceName: device.name,
          discoveryTime: discoveryEndTime - discoveryStartTime,
          totalConnectionTime: discoveryEndTime - startTime,
          timestamp: discoveryEndTime,
        })
      },
      "Connecting to device",
      onProgress,
      deviceId,
    )
  }

  async disconnect(deviceId: string): Promise<void> {
    try {
      await this.bleManager.cancelDeviceConnection(deviceId)
    } catch (error) {
      console.error("Disconnect error:", error)
    }
  }
}