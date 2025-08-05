import type { IWeighDevice, DeviceDetails, AxleGroup } from "../types/Device"
import { BleConnectionManager } from "./ble/BleConnectionManager"
import { DeviceParser } from "./ble/DeviceParser"
import { DeviceDataManager } from "./ble/DeviceDataManager"
import { DeviceMonitor } from "./ble/DeviceMonitor"
import { CharacteristicManager } from "./ble/CharacteristicManager"

class BleManagerService {
  private connectionManager: BleConnectionManager
  private deviceParser: DeviceParser
  private dataManager: DeviceDataManager
  private deviceMonitor: DeviceMonitor
  private characteristicManager: CharacteristicManager

  constructor() {
    this.connectionManager = new BleConnectionManager()
    this.deviceParser = new DeviceParser()
    this.dataManager = new DeviceDataManager()
    this.deviceMonitor = new DeviceMonitor(this.connectionManager, this.deviceParser, this.dataManager)
    this.characteristicManager = new CharacteristicManager(this.connectionManager)

    this.initializeMonitoring()
  }

  private async initializeMonitoring(): Promise<void> {
    setTimeout(async () => {
      try {
        await this.startMonitoring()
      } catch (error) {
        console.log("Auto-start monitoring failed, will retry when permissions are available")
      }
    }, 2000)
  }

  async requestPermissions(): Promise<boolean> {
    return this.connectionManager.requestPermissions()
  }

  async startMonitoring(): Promise<void> {
    return this.deviceMonitor.startMonitoring()
  }

  async restartMonitoring(): Promise<void> {
    return this.deviceMonitor.restartMonitoring()
  }

  stopMonitoring(): void {
    this.deviceMonitor.stopMonitoring()
  }

  clearDevices(): void {
    this.dataManager.clearDevices()
  }

  clearDeviceFromCache(deviceId: string): void {
    this.dataManager.clearDeviceFromCache(deviceId)
  }

  async refreshDevices(): Promise<void> {
    console.log("Refreshing devices - forcing UI update with current device data")
    this.dataManager.updateDeviceOnlineStatus()
    const allDevices = this.dataManager.getDiscoveredDevices()
    console.log(`Refreshing ${allDevices.length} devices`)
    this.dataManager.flushPendingUpdates()
  }

  async refreshDevice(deviceId: string): Promise<IWeighDevice | null> {
    return this.dataManager.getDevice(deviceId) || null
  }

  getDiscoveredDevices(): IWeighDevice[] {
    return this.dataManager.getDiscoveredDevices()
  }

  getMonitoringStatus(): boolean {
    return this.deviceMonitor.getMonitoringStatus()
  }

  getMonitoringHealth(): { isHealthy: boolean; lastUpdate: number } {
    return this.deviceMonitor.getMonitoringHealth()
  }

  registerGlobalUpdateCallback(callback: (devices: IWeighDevice[]) => void): void {
    this.dataManager.registerGlobalUpdateCallback(callback)
  }

  unregisterGlobalUpdateCallback(callback: (devices: IWeighDevice[]) => void): void {
    this.dataManager.unregisterGlobalUpdateCallback(callback)
  }

  registerDeviceUpdateCallback(deviceId: string, callback: (device: IWeighDevice) => void): void {
    this.dataManager.registerDeviceUpdateCallback(deviceId, callback)
  }

  unregisterDeviceUpdateCallback(deviceId: string): void {
    this.dataManager.unregisterDeviceUpdateCallback(deviceId)
  }

  async updateDeviceInCache(deviceId: string, updatedDevice: IWeighDevice): Promise<void> {
    return this.dataManager.updateDeviceInCache(deviceId, updatedDevice)
  }

  cancelDeviceOperations(deviceId: string): void {
    this.connectionManager.cancelDeviceOperations(deviceId)
  }

  async isDeviceConnected(deviceId: string): Promise<boolean> {
    return this.connectionManager.isDeviceConnected(deviceId)
  }

  async connect(deviceId: string, onProgress?: (message: string, attempt: number) => void): Promise<void> {
    // Check if already connected before attempting to connect
    const isConnected = await this.isDeviceConnected(deviceId)
    if (isConnected) {
      console.log(`Device ${deviceId} is already connected, skipping connection attempt`)
      return
    }
    return this.connectionManager.connect(deviceId, onProgress)
  }

  async disconnect(deviceId: string): Promise<void> {
    return this.connectionManager.disconnect(deviceId)
  }

  async writeCharacteristic(
    deviceId: string,
    serviceUuid: string,
    characteristicUuid: string,
    value: string | Uint8Array,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<void> {
    return this.characteristicManager.writeCharacteristic(deviceId, serviceUuid, characteristicUuid, value, onProgress)
  }

  async readCharacteristic(
    deviceId: string,
    serviceUuid: string,
    characteristicUuid: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<string | null> {
    return this.characteristicManager.readCharacteristic(deviceId, serviceUuid, characteristicUuid, onProgress)
  }

  async readLinkedVehicle(
    deviceId: string,
    slot: number,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<string | null> {
    return this.characteristicManager.readLinkedVehicle(deviceId, slot, onProgress)
  }

  async linkVehicle(
    deviceId: string,
    slot: number,
    serialNumber: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<void> {
    return this.characteristicManager.linkVehicle(deviceId, slot, serialNumber, onProgress)
  }

  async unlinkVehicle(
    deviceId: string,
    slot: number,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<void> {
    return this.characteristicManager.unlinkVehicle(deviceId, slot, onProgress)
  }

  async readFskSettings(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    fskEnabled: boolean
    fskCurrentlyConnected: number
    datastreamEnabled: boolean
    datastreamMode: "RES10" | "RES20" | "OBM10" | "OBM20"
    weightUnits: "kg" | "lb"
  } | null> {
    return this.characteristicManager.readFskSettings(deviceId, onProgress)
  }

  async readFskRanks(deviceId: string, onProgress?: (message: string, attempt: number) => void): Promise<number[]> {
    return this.characteristicManager.readFskRanks(deviceId, onProgress)
  }

  async readDeviceDetails(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<DeviceDetails> {
    return this.characteristicManager.readDeviceDetails(deviceId, onProgress)
  }

  async readDeviceSettings(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    assetId: string
    weightBroadcast: boolean
    j1939Baudrate: "auto" | "250kbps" | "500kbps"
    weightUnits?: "kg" | "lb"
    fskEnabled?: boolean
    datastreamEnabled?: boolean
    datastreamMode?: "RES10" | "RES20" | "OBM10" | "OBM20"
  } | null> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices(["6e400001-b5a3-f393-e0a9-e50e24dcca9e"])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const settings = {
          assetId: "",
          weightBroadcast: true,
          j1939Baudrate: "auto" as "auto" | "250kbps" | "500kbps",
        }

        try {
          const friendlyNameChar = await device.readCharacteristicForService(
            "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
            "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
          )
          if (friendlyNameChar.value) {
            const bytes = this.characteristicManager.decodeBase64ToBytes(friendlyNameChar.value)
            const nullIndex = bytes.indexOf(0)
            const validBytes = nullIndex >= 0 ? bytes.slice(0, nullIndex) : bytes
            settings.assetId = String.fromCharCode(...validBytes).trim()
          }
        } catch (error) {
          console.warn("Failed to read friendly name:", error)
        }

        try {
          const broadcastChar = await device.readCharacteristicForService(
            "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
            "6e400003-b5a3-f393-e0a9-e50e24dcca9e",
          )
          if (broadcastChar.value) {
            const bytes = this.characteristicManager.decodeBase64ToBytes(broadcastChar.value)
            settings.weightBroadcast = bytes.length > 0 ? bytes[0] === 1 : true
          }
        } catch (error) {
          console.warn("Failed to read weight broadcast:", error)
        }

        try {
          const baudrateChar = await device.readCharacteristicForService(
            "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
            "6e400004-b5a3-f393-e0a9-e50e24dcca9e",
          )
          if (baudrateChar.value) {
            const bytes = this.characteristicManager.decodeBase64ToBytes(baudrateChar.value)
            const baudrateValue = bytes.length > 0 ? bytes[0] : 0
            switch (baudrateValue) {
              case 0:
                settings.j1939Baudrate = "auto"
                break
              case 1:
                settings.j1939Baudrate = "250kbps"
                break
              case 2:
                settings.j1939Baudrate = "500kbps"
                break
            }
          }
        } catch (error) {
          console.warn("Failed to read J1939 baudrate:", error)
        }

        const extendedSettings: any = { ...settings }

        try {
          const fskEnabledChar = await device.readCharacteristicForService(
            "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
            "6e400005-b5a3-f393-e0a9-e50e24dcca9e",
          )
          if (fskEnabledChar.value) {
            const bytes = this.characteristicManager.decodeBase64ToBytes(fskEnabledChar.value)
            extendedSettings.fskEnabled = bytes.length > 0 ? bytes[0] === 1 : false
          }
        } catch (error) {
          // FSK not supported on this device
        }

        return extendedSettings
      },
      "Reading device settings",
      onProgress,
      deviceId,
    )
  }

  // Optimized GATT polling methods for screen-specific characteristics
  async readDeviceDetailsScreenData(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    gvw: number
    gcw?: number
    serialNumber?: string
    friendlyName?: string
    firmwareVersion?: string
    vin?: string
    scaleType?: string
    weightBroadcast?: boolean
    scaleStatus?: number
    sequenceNumber?: number
    axleGroups: AxleGroup[]
    linkedAssets?: import("../types/Device").LinkedAsset[]
  }> {
    return this.characteristicManager.readDeviceDetailsScreenData(deviceId, onProgress)
  }

  async readSettingsScreenData(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    assetId: string
    weightBroadcast: boolean
    j1939Baudrate: "auto" | "250kbps" | "500kbps"
    fskEnabled?: boolean
    datastreamEnabled?: boolean
    datastreamMode?: "RES10" | "RES20" | "OBM10" | "OBM20"
    weightUnits?: "kg" | "lb"
  }> {
    return this.characteristicManager.readSettingsScreenData(deviceId, onProgress)
  }

  async readLinkedAssetsOnly(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<import("../types/Device").LinkedAsset[]> {
    return this.characteristicManager.readLinkedAssetsOnly(deviceId, onProgress)
  }

  async readWeightDataOnly(deviceId: string): Promise<{ gvw: number; gcw?: number; axleGroups: AxleGroup[] }> {
    return this.characteristicManager.readWeightDataOnly(deviceId)
  }

  decodeBase64ToBytes(base64: string): number[] {
    return this.characteristicManager.decodeBase64ToBytes(base64)
  }
}

export const BleManager = new BleManagerService()