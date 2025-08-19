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
    return this.deviceMonitor.stopMonitoring()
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
    supportsFsk?: boolean,
  ): Promise<{
    assetId: string
    weightBroadcast: boolean
    j1939Baudrate: "auto" | "250kbps" | "500kbps"
    fskEnabled?: boolean
    datastreamEnabled?: boolean
    datastreamMode?: "RES10" | "RES20" | "OBM10" | "OBM20"
  }> {
    return this.characteristicManager.readSettingsScreenData(deviceId, onProgress, supportsFsk)
  }

  async readSystemInfoData(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    firmwareVersion?: string
    vin?: string
    friendlyName?: string
    scaleType?: string
    weightBroadcast?: boolean
    isFskEnabled?: boolean
    isConfigured?: boolean
    axleGroupConfigs: Array<{
      groupNumber: number
      name: string
      sensorBitfield: number
    }>
  }> {
    return this.characteristicManager.readSystemInfoData(deviceId, onProgress)
  }

  async readLinkedAssetsOnly(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<import("../types/Device").LinkedAsset[]> {
    return this.characteristicManager.readLinkedAssetsOnly(deviceId, onProgress)
  }

  async readCalibrationScreenData(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    axleGroups: {
      groupNumber: number
      name: string
      heavyWeight: number
      emptyWeight: number
      isConfigured: boolean
    }[]
  }> {
    return this.characteristicManager.readCalibrationScreenData(deviceId, onProgress)
  }

  async readCalibrationDataWithAdc(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    axleGroups: {
      groupNumber: number
      name: string
      heavyWeight: number
      emptyWeight: number
      isConfigured: boolean
      sensors: {
        sensorPort: number
        emptyWeight?: number
        emptyAdc?: number
        heavyWeight?: number
        heavyAdc?: number
      }[]
    }[]
  }> {
    return this.characteristicManager.readCalibrationDataWithAdc(deviceId, onProgress)
  }

  async readWeightDataOnly(deviceId: string): Promise<{ gvw: number; gcw?: number; axleGroups: AxleGroup[] }> {
    return this.characteristicManager.readWeightDataOnly(deviceId)
  }

  async readMinimalDiagnosticsPollingData(
    deviceId: string,
    deviceRssi: number,
    configuredAxleGroups: { groupNumber: number; enabledSensors: number[] }[]
  ): Promise<{
    signalStrength: number;
    axleGroups: {
      groupNumber: number;
      weight: number;
      sensors: {
        sensorNumber: number;
        currentAdc: number;
      }[];
    }[];
  }> {
    return this.characteristicManager.readMinimalDiagnosticsPollingData(deviceId, deviceRssi, configuredAxleGroups)
  }

  async readDeviceDiagnostics(
    deviceId: string,
    deviceSerialNumber: string,
    deviceVin: string,
    deviceRssi: number,
    onProgress?: (message: string, attempt: number) => void
  ): Promise<import("../types/Device").DeviceDiagnostics> {
    return this.characteristicManager.readDeviceDiagnostics(deviceId, deviceSerialNumber, deviceVin, deviceRssi, onProgress)
  }

  decodeBase64ToBytes(base64: string): number[] {
    return this.characteristicManager.decodeBase64ToBytes(base64)
  }
}

export const BleManager = new BleManagerService()