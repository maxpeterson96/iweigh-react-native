/* eslint-disable no-bitwise */
import type { Device } from "react-native-ble-plx"
import type { IWeighDevice } from "../../types/Device"
import { AdvertisementParser } from "../../utils/AdvertisementParser"
import { BleConstants } from "../../constants/BleConstants"

export class DeviceParser {
  private decodeBase64ToBytes(base64: string): number[] {
    try {
      const binaryString = atob(base64)
      return Array.from(binaryString, (char) => char.charCodeAt(0))
    } catch (error) {
      console.error("Decode base64 to bytes error:", error)
      return []
    }
  }

  isAirWeighDevice(device: Device): boolean {
    const deviceName = device.name || device.localName || ""

    if (
      deviceName.toLowerCase().includes("iweigh") ||
      deviceName.toLowerCase().includes("quickweigh") ||
      deviceName.toLowerCase().includes("air-weigh") ||
      deviceName.toLowerCase().includes("airweigh")
    ) {
      return true
    }

    if (device.serviceUUIDs?.includes(BleConstants.IWEIGH_SERVICE_UUID)) {
      return true
    }

    if (device.manufacturerData) {
      const data = this.decodeBase64ToBytes(device.manufacturerData)
      if (data.length >= 3) {
        const mfgCode = (data[1] << 8) | data[0]
        return mfgCode === 0x0a30
      }
    }

    return false
  }

  // Keep the old method name for backward compatibility
  isIWeighDevice(device: Device): boolean {
    return this.isAirWeighDevice(device)
  }

  parseIWeighDevice(device: Device): IWeighDevice | null {
    try {
      // Enhanced parsing with better fallbacks for unconfigured devices
      let parsedDevice: IWeighDevice = {
        id: device.id,
        name: device.name || device.localName || "Unknown Device",
        serialNumber: "Unknown",
        scaleType: "iWeigh",
        rssi: device.rssi || -100,
        isConfigured: false,
        gvw: 0,
        isOnline: true,
        lastSeen: Date.now(),
        supportsFsk: false, // Default to false
        deviceType: "iWeigh", // Default to iWeigh
        packetPriority: 0, // Will be set from advertisement data
      }

      // Parse manufacturer data if available
      const advertisementData = device.manufacturerData
        ? AdvertisementParser.parseManufacturerData(device.manufacturerData)
        : null

      if (advertisementData) {
        parsedDevice = {
          ...parsedDevice,
          serialNumber: advertisementData.serialNumber || parsedDevice.serialNumber,
          isConfigured: advertisementData.isConfigured,
          gvw: advertisementData.gvw || 0,
          gcw: advertisementData.gcw > 0 ? advertisementData.gcw : undefined,
          friendlyName: advertisementData.friendlyName,
          vin: advertisementData.vin,
          axleGroups: advertisementData.axleGroups,
          scaleType: advertisementData.isConfigured
            ? (advertisementData.scaleType || "iWeigh")
            : (advertisementData.deviceType || "iWeigh"),
          isFskEnabled: advertisementData.isFskEnabled,
          fskCurrentlyConnected: advertisementData.fskCurrentlyConnected,
          trailerConnected: advertisementData.trailerConnected,
          linkedDevices: advertisementData.linkedDevices || [],
          deviceType: advertisementData.deviceType || "iWeigh",
          fskLinkedVehicles: advertisementData.fskLinkedVehicles,
          packetPriority: advertisementData.packetPriority || 0
        }

        // Use friendly name as primary name if available and valid
        if (
          advertisementData.friendlyName &&
          advertisementData.friendlyName.trim() &&
          advertisementData.friendlyName.trim() !== ""
        ) {
          parsedDevice.name = advertisementData.friendlyName.trim()
        }

        // Set weight broadcast status
        if (advertisementData.scaleStatus !== undefined) {
          parsedDevice.weightBroadcastEnabled = (advertisementData.scaleStatus & 0x08) !== 0
        }
      } else {
        // For devices without manufacturer data, try to extract info from device name
        const deviceName = device.name || device.localName || ""

        // Determine device type from name
        if (deviceName.toLowerCase().includes("quickweigh")) {
          parsedDevice.deviceType = "QuickWeigh"
          parsedDevice.scaleType = "QuickWeigh"
        }

        // Try to extract serial number from device name if it contains numbers
        const serialMatch = deviceName.match(/(\d{6,})/)
        if (serialMatch) {
          parsedDevice.serialNumber = serialMatch[1]
        }

        // Don't override the device name if it's already meaningful
        if (
          deviceName &&
          deviceName.trim() !== "" &&
          (deviceName.toLowerCase().includes("iweigh") || deviceName.toLowerCase().includes("quickweigh"))
        ) {
          parsedDevice.name = deviceName.trim()
        }
      }

      // Ensure we always have valid required fields
      if (!parsedDevice.id) {
        console.error("Device missing ID:", device)
        return null
      }

      // Only set fallback name if current name is truly empty or generic
      if (!parsedDevice.name || parsedDevice.name.trim() === "" || parsedDevice.name === "Unknown Device") {
        if (parsedDevice.serialNumber && parsedDevice.serialNumber !== "Unknown") {
          const devicePrefix = parsedDevice.deviceType === "QuickWeigh" ? "QuickWeigh" : "iWeigh"
          parsedDevice.name = `${devicePrefix} ${parsedDevice.serialNumber}`
        } else {
          parsedDevice.name = `Device ${device.id.slice(-6)}`
        }
      }

      // Only set fallback serial if we don't have a valid one
      if (
        !parsedDevice.serialNumber ||
        parsedDevice.serialNumber === "Unknown" ||
        parsedDevice.serialNumber.trim() === ""
      ) {
        parsedDevice.serialNumber = device.id.slice(-8).toUpperCase()
      }

      // Check if device supports FSK based on serial number starting with "004" (iWeigh only)
      if (
        parsedDevice.serialNumber &&
        parsedDevice.serialNumber.startsWith("004") &&
        parsedDevice.deviceType === "iWeigh"
      ) {
        parsedDevice.supportsFsk = true
      }

      return parsedDevice
    } catch (error) {
      console.error("Parse device error:", error, device)

      // Return a minimal valid device object even if parsing fails
      const fallbackName = device.name || device.localName || `Device ${device.id.slice(-6)}`
      const fallbackSerial = device.id.slice(-8).toUpperCase()
      const deviceType = fallbackName.toLowerCase().includes("quickweigh") ? "QuickWeigh" : "iWeigh"

      return {
        id: device.id,
        name: fallbackName,
        serialNumber: fallbackSerial,
        scaleType: deviceType,
        rssi: device.rssi || -100,
        isConfigured: false,
        gvw: 0,
        isOnline: true,
        lastSeen: Date.now(),
        supportsFsk: fallbackSerial.startsWith("004") && deviceType === "iWeigh",
        deviceType: deviceType,
      }
    }
  }

  createStableDeviceData(
    stableDevice: IWeighDevice | undefined,
    newDevice: IWeighDevice,
    rawDevice: Device,
    timestamp: number,
  ): IWeighDevice {
    if (stableDevice && newDevice.fskLinkedVehicles) {
      return {
        ...stableDevice,
        fskLinkedVehicles: newDevice.fskLinkedVehicles,
        rssi: rawDevice.rssi || stableDevice.rssi || -100,
        lastSeen: timestamp,
        isOnline: true,
        weightBroadcastEnabled: stableDevice.weightBroadcastEnabled,
      }
    }

    // Check packet priority for non-FSK merging
    const shouldUpdate = !stableDevice ||
      !stableDevice.packetPriority ||
      (newDevice.packetPriority || 0) >= (stableDevice.packetPriority || 0)

    if (!shouldUpdate) {
      return {
        ...stableDevice,
        rssi: rawDevice.rssi || stableDevice.rssi || -100,
        lastSeen: timestamp,
        isOnline: true,
      }
    }

    // Always ensure we have a valid base device
    const baseDevice: IWeighDevice = stableDevice || {
      id: newDevice.id || rawDevice.id,
      name: newDevice.name || rawDevice.name || rawDevice.localName || `Device ${rawDevice.id.slice(-6)}`,
      serialNumber: newDevice.serialNumber || rawDevice.id.slice(-8).toUpperCase(),
      scaleType: newDevice.scaleType || "iWeigh",
      rssi: rawDevice.rssi || -100,
      isConfigured: false,
      gvw: 0,
      isOnline: true,
      lastSeen: timestamp,
      supportsFsk: false,
      deviceType: newDevice.deviceType || "iWeigh",
      packetPriority: 0,
    }

    // Create stable device data by prioritizing consistent values
    const result: IWeighDevice = {
      ...baseDevice,
      rssi: rawDevice.rssi || baseDevice.rssi || -100,
      lastSeen: timestamp,
      isOnline: true,
    }

    // Ensure essential fields are never empty or undefined
    result.id = result.id || rawDevice.id
    result.name = result.name?.trim() || `Device ${result.serialNumber || result.id.slice(-6)}`
    result.serialNumber = result.serialNumber?.trim() || result.id.slice(-8).toUpperCase()
    result.scaleType = result.scaleType?.trim() || "iWeigh"
    result.deviceType = result.deviceType || newDevice.deviceType || "iWeigh"

    // Update serial number if valid
    if (
      newDevice.serialNumber &&
      newDevice.serialNumber !== "Unknown" &&
      newDevice.serialNumber.length >= 6 &&
      /^\d+$/.test(newDevice.serialNumber)
    ) {
      result.serialNumber = newDevice.serialNumber
    }

    // Always update weights - main focus for real-time data
    if (newDevice.gvw !== undefined) {
      result.gvw = newDevice.gvw
    }

    if (newDevice.gcw !== undefined) {
      result.gcw = newDevice.gcw
    }

    // Always update configuration status
    result.isConfigured = newDevice.isConfigured

    // Update scaleType based on configuration status
    if (newDevice.isConfigured) {
      // If device is configured, use the scaleType from advertisement data (truck, trailer, tractor)
      if (newDevice.scaleType && newDevice.scaleType.trim()) {
        result.scaleType = newDevice.scaleType.trim()
      }
    } else {
      // If device is not configured, reset scaleType to deviceType (iWeigh, QuickWeigh)
      result.scaleType = result.deviceType || "iWeigh"
    }

    // Always update weight broadcast status
    if (newDevice.weightBroadcastEnabled !== undefined) {
      result.weightBroadcastEnabled = newDevice.weightBroadcastEnabled
    }

    // Always update FSK-related properties (iWeigh only)
    if (result.deviceType === "iWeigh") {
      if (newDevice.isFskEnabled !== undefined) {
        result.isFskEnabled = newDevice.isFskEnabled
      }

      if (newDevice.fskCurrentlyConnected !== undefined) {
        result.fskCurrentlyConnected = newDevice.fskCurrentlyConnected
      }
    }

    if (newDevice.trailerConnected !== undefined) {
      result.trailerConnected = newDevice.trailerConnected
    }

    // Always update axle groups
    if (newDevice.axleGroups && newDevice.axleGroups.length > 0) {
      result.axleGroups = newDevice.axleGroups
    }

    // Update friendly name if available
    if (newDevice.friendlyName && newDevice.friendlyName.trim()) {
      result.friendlyName = newDevice.friendlyName.trim()
      result.name = newDevice.friendlyName.trim()
    }

    // Update VIN if available
    if (newDevice.vin && newDevice.vin.trim()) {
      result.vin = newDevice.vin.trim()
    }

    // Update linked devices if available
    if (newDevice.linkedDevices && newDevice.linkedDevices.length > 0) {
      result.linkedDevices = newDevice.linkedDevices
    }

    // Update FSK linked vehicles if available
    if (newDevice.fskLinkedVehicles) {
      result.fskLinkedVehicles = newDevice.fskLinkedVehicles
    }

    // Update packet priority
    if (newDevice.packetPriority !== undefined) {
      result.packetPriority = newDevice.packetPriority
    }

    // Ensure supportsFsk is properly set (iWeigh only)
    if (newDevice.supportsFsk !== undefined) {
      result.supportsFsk = newDevice.supportsFsk
    } else if (result.serialNumber && result.serialNumber.startsWith("004") && result.deviceType === "iWeigh") {
      result.supportsFsk = true
    }

    return result
  }

  isSignificantChange(oldDevice: IWeighDevice, newDevice: IWeighDevice): boolean {
    const WEIGHT_CHANGE_THRESHOLD = 1 // kg - Reduced for real-time updates

    // Check online/offline status change - this is critical for immediate UI updates
    if (oldDevice.isOnline !== newDevice.isOnline) {
      return true
    }

    // Check packet priority change - higher priority packets should always trigger updates
    if ((oldDevice.packetPriority || 0) < (newDevice.packetPriority || 0)) {
      return true
    }

    // Check weight broadcast status change
    if (oldDevice.weightBroadcastEnabled !== newDevice.weightBroadcastEnabled) {
      return true
    }

    // Check FSK status changes (iWeigh only)
    if (oldDevice.deviceType === "iWeigh" && newDevice.deviceType === "iWeigh") {
      if (oldDevice.isFskEnabled !== newDevice.isFskEnabled) {
        return true
      }

      if (oldDevice.fskCurrentlyConnected !== newDevice.fskCurrentlyConnected) {
        return true
      }
    }

    if (oldDevice.trailerConnected !== newDevice.trailerConnected) {
      return true
    }

    // Check friendly name change
    if (oldDevice.friendlyName !== newDevice.friendlyName) {
      return true
    }

    // Check device name change
    if (oldDevice.name !== newDevice.name) {
      return true
    }

    // Check configuration status change
    if (oldDevice.isConfigured !== newDevice.isConfigured) {
      return true
    }

    // Always update for any weight change for real-time monitoring
    if (oldDevice.gvw !== newDevice.gvw) {
      return true
    }

    // Check GCW change - any change should trigger update
    if (oldDevice.gcw !== newDevice.gcw) {
      return true
    }

    // Check axle group changes
    if (oldDevice.axleGroups?.length !== newDevice.axleGroups?.length) {
      return true
    }

    // Check for axle weight changes
    if (oldDevice.axleGroups && newDevice.axleGroups && oldDevice.axleGroups.length > 0) {
      for (let i = 0; i < Math.min(oldDevice.axleGroups.length, newDevice.axleGroups.length); i++) {
        const oldAxle = oldDevice.axleGroups[i]
        const newAxle = newDevice.axleGroups[i]
        if (oldAxle?.weight !== newAxle?.weight) {
          return true
        }
      }
    }

    // Check axle group weight changes
    if (oldDevice.axleGroups && newDevice.axleGroups && oldDevice.axleGroups.length === newDevice.axleGroups.length) {
      for (let i = 0; i < oldDevice.axleGroups.length; i++) {
        const oldAxle = oldDevice.axleGroups[i]
        const newAxle = newDevice.axleGroups[i]
        if (Math.abs(oldAxle.weight - newAxle.weight) >= WEIGHT_CHANGE_THRESHOLD) {
          return true
        }
        if (oldAxle.weightQuality !== newAxle.weightQuality) {
          return true
        }
        if (oldAxle.fskRank !== newAxle.fskRank) {
          return true
        }
      }
    }

    // Check if axle groups were added/removed
    const oldAxleCount = oldDevice.axleGroups?.length || 0
    const newAxleCount = newDevice.axleGroups?.length || 0
    if (oldAxleCount !== newAxleCount) {
      return true
    }

    // Check configuration status change
    if (oldDevice.isConfigured !== newDevice.isConfigured) {
      return true
    }

    return false
  }
}
