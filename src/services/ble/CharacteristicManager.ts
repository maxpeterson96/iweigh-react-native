import type { Device } from "react-native-ble-plx"
import type { DeviceDetails, AxleGroup, LinkedAsset } from "../../types/Device"
import type { BleConnectionManager } from "./BleConnectionManager"
import { BleConstants } from "../../constants/BleConstants"

export class CharacteristicManager {
  private connectionManager: BleConnectionManager

  constructor(connectionManager: BleConnectionManager) {
    this.connectionManager = connectionManager
  }

  public decodeBase64ToBytes(base64: string): number[] {
    try {
      const binaryString = atob(base64)
      return Array.from(binaryString, (char) => char.charCodeAt(0))
    } catch (error) {
      console.error("Decode base64 to bytes error:", error)
      return []
    }
  }

  private decodeBase64ToString(base64: string): string {
    try {
      const bytes = this.decodeBase64ToBytes(base64)
      const nullIndex = bytes.indexOf(0)
      const validBytes = nullIndex >= 0 ? bytes.slice(0, nullIndex) : bytes
      return String.fromCharCode(...validBytes)
    } catch (error) {
      console.error("Decode base64 to string error:", error)
      return ""
    }
  }

  private decodeBase64ToUint8(base64: string): number {
    const bytes = this.decodeBase64ToBytes(base64)
    return bytes.length > 0 ? bytes[0] : 0
  }

  private decodeBase64ToHex(base64: string): string {
    const bytes = this.decodeBase64ToBytes(base64)
    return bytes
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  }

  private decode3ByteWeight(base64: string): number {
    const bytes = this.decodeBase64ToBytes(base64)
    if (bytes.length >= 3) {
      return (bytes[0] << 16) | (bytes[1] << 8) | bytes[2]
    }
    return 0
  }

  private serialNumberToBcd(serialNumber: string): number[] {
    // Convert serial number string to BCD format (4 bytes, big-endian)
    // Remove any non-numeric characters
    const numericSerial = serialNumber.replace(/\D/g, "")

    // Pad to 8 digits if needed
    const paddedSerial = numericSerial.padStart(8, "0")

    // Convert to BCD (each digit becomes a nibble)
    const bcdBytes: number[] = []
    for (let i = 0; i < paddedSerial.length; i += 2) {
      const digit1 = Number.parseInt(paddedSerial[i] || "0", 10)
      const digit2 = Number.parseInt(paddedSerial[i + 1] || "0", 10)
      bcdBytes.push((digit1 << 4) | digit2)
    }

    return bcdBytes
  }

  async writeCharacteristic(
    deviceId: string,
    serviceUuid: string,
    characteristicUuid: string,
    value: string | Uint8Array,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<void> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager.getBleManager().connectedDevices([serviceUuid])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        let base64Value: string
        if (typeof value === "string") {
          base64Value = btoa(value)
        } else {
          const binaryString = String.fromCharCode(...value)
          base64Value = btoa(binaryString)
        }

        await device.writeCharacteristicWithResponseForService(serviceUuid, characteristicUuid, base64Value)
        console.log(`Successfully wrote to characteristic ${characteristicUuid}`)
      },
      "Writing to device",
      onProgress,
      deviceId,
    )
  }

  async readCharacteristic(
    deviceId: string,
    serviceUuid: string,
    characteristicUuid: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<string | null> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager.getBleManager().connectedDevices([serviceUuid])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const characteristic = await device.readCharacteristicForService(serviceUuid, characteristicUuid)
        return characteristic.value || null
      },
      "Reading device data",
      onProgress,
      deviceId,
    )
  }

  async readLinkedVehicle(
    deviceId: string,
    slot: number,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<string | null> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const linkedUuid = BleConstants.getLinkedDeviceUuid(slot)
        const characteristic = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, linkedUuid)

        if (characteristic.value) {
          const serialNumber = this.decodeBase64ToHex(characteristic.value)
          return serialNumber && serialNumber !== "00000000" ? serialNumber : null
        }

        return null
      },
      `Reading linked vehicle slot ${slot}`,
      onProgress,
      deviceId,
    )
  }

  async linkVehicle(
    deviceId: string,
    slot: number,
    serialNumber: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<void> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        // Convert serial number to BCD format (4 bytes)
        const bcdBytes = this.serialNumberToBcd(serialNumber)
        const linkedUuid = BleConstants.getLinkedDeviceUuid(slot)

        await device.writeCharacteristicWithResponseForService(
          BleConstants.IWEIGH_SERVICE_UUID,
          linkedUuid,
          btoa(String.fromCharCode(...bcdBytes)),
        )

        console.log(`Successfully linked vehicle ${serialNumber} to slot ${slot}`)
      },
      `Linking vehicle to slot ${slot}`,
      onProgress,
      deviceId,
    )
  }

  async unlinkVehicle(
    deviceId: string,
    slot: number,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<void> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        // Write 0 to unlink (4 zero bytes)
        const zeroBytes = [0, 0, 0, 0]
        const linkedUuid = BleConstants.getLinkedDeviceUuid(slot)

        await device.writeCharacteristicWithResponseForService(
          BleConstants.IWEIGH_SERVICE_UUID,
          linkedUuid,
          btoa(String.fromCharCode(...zeroBytes)),
        )

        console.log(`Successfully unlinked vehicle from slot ${slot}`)
      },
      `Unlinking vehicle from slot ${slot}`,
      onProgress,
      deviceId,
    )
  }

  async readDeviceDetails(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<DeviceDetails> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const details: DeviceDetails = {
          firmwareVersion: "",
          vin: "",
          gvw: 0,
          gcw: 0,
          scaleStatus: 0,
          sequenceNumber: 0,
          uptime: 0,
          weightBroadcast: false,
          axleGroups: [],
          linkedDevices: [],
        }

        // Read firmware version
        try {
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          )
          if (firmwareChar.value) {
            details.firmwareVersion = this.decodeBase64ToString(firmwareChar.value)
          }
        } catch (error) {
          console.warn("Failed to read firmware version:", error)
        }

        // Read VIN
        try {
          const vinChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          )
          if (vinChar.value) {
            details.vin = this.decodeBase64ToString(vinChar.value).trim()
          }
        } catch (error) {
          console.warn("Failed to read VIN:", error)
        }

        // Read GVW
        try {
          const gvwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
          )
          if (gvwChar.value) {
            details.gvw = this.decode3ByteWeight(gvwChar.value)
          }
        } catch (error) {
          console.warn("Failed to read GVW:", error)
        }

        // Read GCW
        try {
          const gcwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_COMBINED_WEIGHT_UUID,
          )
          if (gcwChar.value) {
            details.gcw = this.decode3ByteWeight(gcwChar.value)
          }
        } catch (error) {
          console.warn("Failed to read GCW:", error)
        }

        // Read scale status
        try {
          const statusChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          )
          if (statusChar.value) {
            details.scaleStatus = this.decodeBase64ToUint8(statusChar.value)
            details.weightBroadcast = (details.scaleStatus & 0x08) !== 0
            details.isFskEnabled = (details.scaleStatus & 0x20) !== 0
          }
        } catch (error) {
          console.warn("Failed to read scale status:", error)
        }

        // Read sequence number
        try {
          const seqChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SEQUENCE_NUMBER_UUID,
          )
          if (seqChar.value) {
            details.sequenceNumber = this.decodeBase64ToUint8(seqChar.value)
          }
        } catch (error) {
          console.warn("Failed to read sequence number:", error)
        }

        // Read axle groups
        details.axleGroups = await this.readAxleGroups(device)

        // Read linked devices (support up to 5 devices, FSK no longer supports 6th and 7th)
        const maxLinkedDevices = 5 // Always 5, regardless of FSK status
        details.linkedDevices = await this.readLinkedDevices(device, maxLinkedDevices)

        // Read FSK-specific data if FSK is enabled
        if (details.isFskEnabled) {
          try {
            const fskConnectedChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.FSK_CURRENTLY_CONNECTED_UUID,
            )
            if (fskConnectedChar.value) {
              details.fskCurrentlyConnected = this.decodeBase64ToUint8(fskConnectedChar.value)
            }
          } catch (error) {
            console.warn("Failed to read FSK currently connected:", error)
          }

          try {
            const datastreamEnabledChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.DATASTREAM_ENABLED_UUID,
            )
            if (datastreamEnabledChar.value) {
              details.datastreamEnabled = this.decodeBase64ToUint8(datastreamEnabledChar.value) === 1
            }
          } catch (error) {
            console.warn("Failed to read datastream enabled:", error)
          }

          try {
            const datastreamModeChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.DATASTREAM_MODE_UUID,
            )
            if (datastreamModeChar.value) {
              details.datastreamMode = this.decodeBase64ToUint8(datastreamModeChar.value)
            }
          } catch (error) {
            console.warn("Failed to read datastream mode:", error)
          }

          try {
            const weightUnitsChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.WEIGHT_UNITS_UUID,
            )
            if (weightUnitsChar.value) {
              details.weightUnits = this.decodeBase64ToUint8(weightUnitsChar.value) === 1 ? "kg" : "lb"
            }
          } catch (error) {
            console.warn("Failed to read weight units:", error)
          }
        }

        return details
      },
      "Reading device details",
      onProgress,
    )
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
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const settings = {
          fskEnabled: false,
          fskCurrentlyConnected: 0,
          datastreamEnabled: false,
          datastreamMode: "RES10" as "RES10" | "RES20" | "OBM10" | "OBM20",
          weightUnits: "kg" as "kg" | "lb",
        }

        // Read FSK enabled
        try {
          const fskEnabledChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FSK_ENABLED_UUID,
          )
          if (fskEnabledChar.value) {
            settings.fskEnabled = this.decodeBase64ToUint8(fskEnabledChar.value) === 1
          }
        } catch (error) {
          console.warn("Failed to read FSK enabled:", error)
        }

        // Read FSK currently connected
        try {
          const fskConnectedChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FSK_CURRENTLY_CONNECTED_UUID,
          )
          if (fskConnectedChar.value) {
            settings.fskCurrentlyConnected = this.decodeBase64ToUint8(fskConnectedChar.value)
          }
        } catch (error) {
          console.warn("Failed to read FSK currently connected:", error)
        }

        // Read datastream enabled
        try {
          const datastreamEnabledChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.DATASTREAM_ENABLED_UUID,
          )
          if (datastreamEnabledChar.value) {
            settings.datastreamEnabled = this.decodeBase64ToUint8(datastreamEnabledChar.value) === 1
          }
        } catch (error) {
          console.warn("Failed to read datastream enabled:", error)
        }

        // Read datastream mode
        try {
          const datastreamModeChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.DATASTREAM_MODE_UUID,
          )
          if (datastreamModeChar.value) {
            const modeValue = this.decodeBase64ToUint8(datastreamModeChar.value)
            switch (modeValue) {
              case 0:
                settings.datastreamMode = "RES10"
                break
              case 1:
                settings.datastreamMode = "RES20"
                break
              case 2:
                settings.datastreamMode = "OBM10"
                break
              case 3:
                settings.datastreamMode = "OBM20"
                break
            }
          }
        } catch (error) {
          console.warn("Failed to read datastream mode:", error)
        }

        // Read weight units
        try {
          const weightUnitsChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.WEIGHT_UNITS_UUID,
          )
          if (weightUnitsChar.value) {
            settings.weightUnits = this.decodeBase64ToUint8(weightUnitsChar.value) === 1 ? "kg" : "lb"
          }
        } catch (error) {
          console.warn("Failed to read weight units:", error)
        }

        return settings
      },
      "Reading FSK settings",
      onProgress,
      deviceId,
    )
  }

  async readFskRanks(deviceId: string, onProgress?: (message: string, attempt: number) => void): Promise<number[]> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const ranks: number[] = []

        for (let i = 1; i <= 6; i++) {
          try {
            const rankUuid = BleConstants.getFskRankUuid(i)
            const rankChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, rankUuid)

            if (rankChar.value) {
              const rank = this.decodeBase64ToUint8(rankChar.value)
              ranks.push(rank & 0x1f) // Lower 5 bits for rank value
            } else {
              ranks.push(0)
            }
          } catch (error) {
            console.warn(`Failed to read FSK rank for group ${i}:`, error)
            ranks.push(0)
          }
        }

        return ranks
      },
      "Reading FSK ranks",
      onProgress,
      deviceId,
    )
  }

  private async readAxleGroups(device: Device): Promise<AxleGroup[]> {
    const axleGroups: AxleGroup[] = []
    console.log("Reading axle groups from device...")

    for (let i = 1; i <= 7; i++) {
      try {
        // Check if this axle group is configured
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)

        if (configChar.value) {
          const configBitfield = this.decodeBase64ToUint8(configChar.value)

          if (configBitfield === 0) {
            continue
          }
        }

        // Read axle group name
        const nameUuid = BleConstants.getAxleGroupNameUuid(i)
        const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)

        if (nameChar.value) {
          const rawName = this.decodeBase64ToString(nameChar.value).trim()
          const cleanName = rawName.replace(/\d+$/, "").trim()

          if (cleanName && cleanName !== "") {
            const axleGroup: AxleGroup = {
              name: cleanName,
              weight: 0,
              weightQuality: 0,
            }

            // Try to read FSK rank if available
            try {
              const rankUuid = BleConstants.getFskRankUuid(i)
              const rankChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, rankUuid)
              if (rankChar.value) {
                const rank = this.decodeBase64ToUint8(rankChar.value)
                axleGroup.fskRank = rank & 0x1f // Lower 5 bits for rank
              }
            } catch (error) {
              // FSK rank not available for this axle group
            }

            axleGroups.push(axleGroup)
          }
        }
      } catch (error) {
        console.warn(`Failed to read axle group ${i}:`, error)
      }
    }

    return axleGroups
  }

  private async readLinkedDevices(device: Device, maxDevices = 5): Promise<string[]> {
    const linkedDevices: string[] = []

    for (let i = 1; i <= maxDevices; i++) {
      try {
        const linkedUuid = BleConstants.getLinkedDeviceUuid(i)
        const linkedChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, linkedUuid)

        if (linkedChar.value) {
          const serialNumber = this.decodeBase64ToHex(linkedChar.value)
          if (serialNumber && serialNumber !== "00000000") {
            linkedDevices.push(serialNumber)
          }
        }
      } catch (error) {
        console.warn(`Failed to read linked device ${i}:`, error)
      }
    }

    return linkedDevices
  }

  async readDeviceInformation(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<DeviceDetails> {
    return this.connectionManager.retryOperation(
      async () => {
        const startTime = Date.now()
        console.log("DEVICE_FETCH", "Starting readDeviceInformation", {
          deviceId,
          timestamp: startTime,
        })

        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const details: DeviceDetails = {
          firmwareVersion: "",
          vin: "",
          gvw: 0,
          gcw: 0,
          scaleStatus: 0,
          sequenceNumber: 0,
          uptime: 0,
          weightBroadcast: false,
          axleGroups: [],
          linkedDevices: [],
        }

        const parallelReadStartTime = Date.now()
        console.log("DEVICE_FETCH", "Starting parallel characteristic reads", {
          deviceId,
          timestamp: parallelReadStartTime,
        })

        const readOperations = [
          // Firmware version
          device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          ).catch(() => null),

          // VIN
          device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          ).catch(() => null),

          // Scale status
          device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          ).catch(() => null),

          // Sequence number
          device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SEQUENCE_NUMBER_UUID,
          ).catch(() => null),

          // GVW
          device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
          ).catch(() => null),

          // GCW
          device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_COMBINED_WEIGHT_UUID,
          ).catch(() => null),
        ]

        const [firmwareChar, vinChar, statusChar, seqChar, gvwChar, gcwChar] = await Promise.all(readOperations)
        const parallelReadEndTime = Date.now()

        console.log("DEVICE_FETCH", "Parallel characteristic reads completed", {
          deviceId,
          parallelReadTime: parallelReadEndTime - parallelReadStartTime,
          timestamp: parallelReadEndTime,
        })

        // Process results
        if (firmwareChar?.value) {
          details.firmwareVersion = this.decodeBase64ToString(firmwareChar.value)
        }

        if (vinChar?.value) {
          details.vin = this.decodeBase64ToString(vinChar.value).trim()
        }

        if (statusChar?.value) {
          details.scaleStatus = this.decodeBase64ToUint8(statusChar.value)
          details.weightBroadcast = (details.scaleStatus & 0x08) !== 0
        }

        if (seqChar?.value) {
          details.sequenceNumber = this.decodeBase64ToUint8(seqChar.value)
        }

        if (gvwChar?.value) {
          details.gvw = this.decode3ByteWeight(gvwChar.value)
        }

        if (gcwChar?.value) {
          details.gcw = this.decode3ByteWeight(gcwChar.value)
        }

        const axleReadStartTime = Date.now()
        console.log("DEVICE_FETCH", "Starting axle groups read", {
          deviceId,
          timestamp: axleReadStartTime,
        })

        details.axleGroups = await this.readPrimaryDeviceAxleGroups(device)

        const axleReadEndTime = Date.now()

        try {
          const vehicleCountChar = await device.readCharacteristicForService(
            BleConstants.INTEGRATOR_SERVICE_UUID,
            BleConstants.INTEGRATOR_VEHICLE_COUNT_UUID,
          )

          const vehicleCount = vehicleCountChar?.value ? this.decodeBase64ToUint8(vehicleCountChar.value) : 0

          if (vehicleCount > 0) {
            const linkedAssets: LinkedAsset[] = []

            for (let vIdx = 1; vIdx <= vehicleCount; vIdx++) {
              try {
                // Select vehicle index
                const selectValue = btoa(String.fromCharCode(vIdx))
                await device.writeCharacteristicWithResponseForService(
                  BleConstants.INTEGRATOR_SERVICE_UUID,
                  BleConstants.INTEGRATOR_VEHICLE_NUMBER_UUID,
                  selectValue,
                )

                // Read VIN for selected vehicle
                const vinChar = await device.readCharacteristicForService(
                  BleConstants.INTEGRATOR_SERVICE_UUID,
                  BleConstants.INTEGRATOR_VIN_UUID,
                )
                const vin = vinChar?.value ? this.decodeBase64ToString(vinChar.value).trim() : undefined

                // Read GVW for selected vehicle
                const gvwChar = await device.readCharacteristicForService(
                  BleConstants.INTEGRATOR_SERVICE_UUID,
                  BleConstants.INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID,
                )
                const gvw = gvwChar?.value ? this.decode3ByteWeight(gvwChar.value) : 0

                // Read axle group count
                const axleCountChar = await device.readCharacteristicForService(
                  BleConstants.INTEGRATOR_SERVICE_UUID,
                  BleConstants.INTEGRATOR_AXLE_GROUP_COUNT_UUID,
                )
                const axleCount = axleCountChar?.value ? this.decodeBase64ToUint8(axleCountChar.value) : 0

                const axleGroups: AxleGroup[] = []

                for (let ag = 0; ag < axleCount; ag++) {
                  try {
                    const agSelectValue = btoa(String.fromCharCode(ag))
                    await device.writeCharacteristicWithResponseForService(
                      BleConstants.INTEGRATOR_SERVICE_UUID,
                      BleConstants.INTEGRATOR_AXLE_GROUP_NUMBER_UUID,
                      agSelectValue,
                    )

                    const nameChar = await device.readCharacteristicForService(
                      BleConstants.INTEGRATOR_SERVICE_UUID,
                      BleConstants.INTEGRATOR_AXLE_GROUP_NAME_UUID,
                    )
                    const weightChar = await device.readCharacteristicForService(
                      BleConstants.INTEGRATOR_SERVICE_UUID,
                      BleConstants.INTEGRATOR_CURRENT_WEIGHT_UUID,
                    )

                    let name = `Axle ${ag + 1}`
                    if (nameChar?.value) {
                      const rawName = this.decodeBase64ToString(nameChar.value).trim()
                      const cleanName = rawName.replace(/\d+$/, "").trim()
                      if (cleanName && cleanName !== "") {
                        name = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
                      }
                    }
                    const weight = weightChar?.value ? this.decode3ByteWeight(weightChar.value) : 0

                    axleGroups.push({ name, weight, weightQuality: 0 })
                  } catch (agErr) {
                    console.warn(`Failed reading axle group ${ag} for vehicle ${vIdx}:`, agErr)
                  }
                }

                // Build linked asset
                linkedAssets.push({
                  vehicleIndex: vIdx,
                  vin,
                  gvw,
                  axleGroups,
                })
              } catch (vehErr) {
                console.warn(`Failed reading linked vehicle ${vIdx}:`, vehErr)
              }
            }

            if (linkedAssets.length > 0) {
              details.linkedAssets = linkedAssets
            }
          }
        } catch (linkErr) {
          console.warn("Failed to read linked asset information:", linkErr)
        }

        const totalTime = axleReadEndTime - startTime

        console.log("DEVICE_FETCH", "Axle groups read completed", {
          deviceId,
          axleReadTime: axleReadEndTime - axleReadStartTime,
          axleGroupsFound: details.axleGroups.length,
          timestamp: axleReadEndTime,
        })

        console.log("DEVICE_FETCH", "readDeviceInformation COMPLETE", {
          deviceId,
          totalTime: totalTime,
          breakdown: {
            parallelReads: parallelReadEndTime - parallelReadStartTime,
            axleReads: axleReadEndTime - axleReadStartTime,
          },
          results: {
            firmware: details.firmwareVersion,
            gvw: details.gvw,
            gcw: details.gcw,
            axleGroups: details.axleGroups.length,
            weightBroadcast: details.weightBroadcast,
          },
          timestamp: axleReadEndTime,
        })

        return details
      },
      "Reading device information",
      onProgress,
      deviceId,
    )
  }

  private async readPrimaryDeviceAxleGroups(device: Device): Promise<AxleGroup[]> {
    const startTime = Date.now()
    const axleGroups: AxleGroup[] = []

    console.log("DEVICE_FETCH", "Starting axle group reading (1-7)", {
      timestamp: startTime,
    })

    for (let i = 1; i <= 7; i++) {
      const axleStartTime = Date.now()
      try {
        // Check if this axle group is configured
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        const configReadStartTime = Date.now()
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)
        const configReadTime = Date.now() - configReadStartTime

        if (configChar.value) {
          const configBitfield = this.decodeBase64ToUint8(configChar.value)
          // Skip if no sensors are configured for this group
          if (configBitfield === 0) {
            console.log("DEVICE_FETCH", "Axle group not configured, skipping", {
              axleGroupNumber: i,
              configReadTime,
              configBitfield,
            })
            continue
          }
        }

        // Read axle group name
        const nameUuid = BleConstants.getAxleGroupNameUuid(i)
        const nameReadStartTime = Date.now()
        const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)
        const nameReadTime = Date.now() - nameReadStartTime

        if (nameChar.value) {
          const rawName = this.decodeBase64ToString(nameChar.value).trim()
          // Clean up the name - remove trailing numbers that are auto-generated
          const cleanName = rawName.replace(/\d+$/, "").trim()

          // Only include if we have a meaningful name (not just default names)
          if (cleanName && cleanName !== "" && !cleanName.match(/^Axle \d*$/i) && !cleanName.match(/^axle #\d*$/i)) {
            // Read current weight for this axle group
            let weight = 0
            let weightQuality = 0

            const weightReadStartTime = Date.now()
            try {
              const weightUuid = BleConstants.getAxleGroupWeightUuid(i)
              const weightChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, weightUuid)
              if (weightChar.value) {
                weight = this.decode3ByteWeight(weightChar.value)
              }
            } catch (error) {
              console.warn(`Failed to read weight for axle group ${i}:`, error)
            }
            const weightReadTime = Date.now() - weightReadStartTime

            const qualityReadStartTime = Date.now()
            try {
              const qualityUuid = BleConstants.getAxleGroupQualityUuid(i)
              const qualityChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, qualityUuid)
              if (qualityChar.value) {
                weightQuality = this.decodeBase64ToUint8(qualityChar.value)
              }
            } catch (error) {
              console.warn(`Failed to read weight quality for axle group ${i}:`, error)
            }
            const qualityReadTime = Date.now() - qualityReadStartTime

            const axleGroup: AxleGroup = {
              name: cleanName,
              weight: weight,
              weightQuality: weightQuality,
            }

            axleGroups.push(axleGroup)

            const axleEndTime = Date.now()
            console.log("DEVICE_FETCH", "Axle group configured and added", {
              axleGroupNumber: i,
              name: cleanName,
              weight: weight,
              weightQuality: weightQuality,
              configBitfield: this.decodeBase64ToUint8(configChar.value || ""),
              timings: {
                total: axleEndTime - axleStartTime,
                config: configReadTime,
                name: nameReadTime,
                weight: weightReadTime,
                quality: qualityReadTime,
              },
            })
          } else {
            console.log("DEVICE_FETCH", "Axle group name not meaningful, skipping", {
              axleGroupNumber: i,
              rawName,
              cleanName,
              nameReadTime,
            })
          }
        } else {
          console.log("DEVICE_FETCH", "Axle group name empty, skipping", {
            axleGroupNumber: i,
            nameReadTime,
          })
        }
      } catch (error) {
        const axleEndTime = Date.now()
        console.warn("DEVICE_FETCH", "Failed to read axle group", {
          axleGroupNumber: i,
          error: error instanceof Error ? error.message : String(error),
          axleTime: axleEndTime - axleStartTime,
        })
      }
    }

    const endTime = Date.now()
    console.log("DEVICE_FETCH", "Axle group reading completed", {
      totalAxleReadTime: endTime - startTime,
      axleGroupsFound: axleGroups.length,
      timestamp: endTime,
    })

    return axleGroups
  }
}