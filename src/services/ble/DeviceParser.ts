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

  isIWeighDevice(device: Device): boolean {
    const deviceName = device.name || device.localName || ""
    if (
      deviceName.toLowerCase().includes("iweigh") ||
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
          scaleType: advertisementData.scaleType || "iWeigh",
          isFskEnabled: advertisementData.isFskEnabled,
          fskCurrentlyConnected: advertisementData.fskCurrentlyConnected,
          trailerConnected: advertisementData.trailerConnected,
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

        // Try to extract serial number from device name if it contains numbers
        const serialMatch = deviceName.match(/(\d{6,})/)
        if (serialMatch) {
          parsedDevice.serialNumber = serialMatch[1]
        }

        // Don't override the device name if it's already meaningful
        if (deviceName && deviceName.trim() !== "" && deviceName.toLowerCase().includes("iweigh")) {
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
          parsedDevice.name = `iWeigh ${parsedDevice.serialNumber}`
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

      // Check if device supports FSK based on serial number starting with "004"
      if (parsedDevice.serialNumber && parsedDevice.serialNumber.startsWith("004")) {
        parsedDevice.supportsFsk = true
      }

      return parsedDevice
    } catch (error) {
      console.error("Parse device error:", error, device)

      // Return a minimal valid device object even if parsing fails
      const fallbackName = device.name || device.localName || `Device ${device.id.slice(-6)}`
      const fallbackSerial = device.id.slice(-8).toUpperCase()

      return {
        id: device.id,
        name: fallbackName,
        serialNumber: fallbackSerial,
        scaleType: "iWeigh",
        rssi: device.rssi || -100,
        isConfigured: false,
        gvw: 0,
        isOnline: true,
        lastSeen: Date.now(),
        supportsFsk: fallbackSerial.startsWith("004"),
      }
    }
  }

  createStableDeviceData(
    stableDevice: IWeighDevice | undefined,
    newDevice: IWeighDevice,
    rawDevice: Device,
    timestamp: number,
  ): IWeighDevice {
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

    // Always update weight broadcast status
    if (newDevice.weightBroadcastEnabled !== undefined) {
      result.weightBroadcastEnabled = newDevice.weightBroadcastEnabled
    }

    // Always update FSK-related properties
    if (newDevice.isFskEnabled !== undefined) {
      result.isFskEnabled = newDevice.isFskEnabled
    }

    if (newDevice.fskCurrentlyConnected !== undefined) {
      result.fskCurrentlyConnected = newDevice.fskCurrentlyConnected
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

    // Ensure supportsFsk is properly set
    if (newDevice.supportsFsk !== undefined) {
      result.supportsFsk = newDevice.supportsFsk
    } else if (result.serialNumber && result.serialNumber.startsWith("004")) {
      result.supportsFsk = true
    }

    return result
  }

  isSignificantChange(oldDevice: IWeighDevice, newDevice: IWeighDevice): boolean {
    const WEIGHT_CHANGE_THRESHOLD = 5 // kg

    // Check weight broadcast status change
    if (oldDevice.weightBroadcastEnabled !== newDevice.weightBroadcastEnabled) {
      return true
    }

    // Check FSK status changes
    if (oldDevice.isFskEnabled !== newDevice.isFskEnabled) {
      return true
    }

    if (oldDevice.fskCurrentlyConnected !== newDevice.fskCurrentlyConnected) {
      return true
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

    // Check GVW change
    if (Math.abs(oldDevice.gvw - newDevice.gvw) >= WEIGHT_CHANGE_THRESHOLD) {
      return true
    }

    // Check GCW change
    if (oldDevice.gcw && newDevice.gcw && Math.abs(oldDevice.gcw - newDevice.gcw) >= WEIGHT_CHANGE_THRESHOLD) {
      return true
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
