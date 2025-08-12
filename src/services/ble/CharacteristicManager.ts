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
    } else if (bytes.length === 2) {
      // Handle 2-byte values (e.g., some current ADC readings)
      return (bytes[0] << 8) | bytes[1]
    } else if (bytes.length === 1) {
      // Handle single byte values
      return bytes[0]
    }
    return 0
  }

  private decodeCalibrationRatio(base64: string): number {
    try {
      // Ratio is stored as a string in format "XXX.XXX" (e.g., "001.500" for 1.500)
      const ratioString = this.decodeBase64ToString(base64).trim()
      console.log(`[CharacteristicManager] Raw ratio string: "${ratioString}"`)
      
      if (!ratioString || ratioString.length === 0) {
        return 0
      }
      
      // Parse the string as a float
      const ratioValue = parseFloat(ratioString)
      return isNaN(ratioValue) ? 0 : ratioValue
    } catch (error) {
      console.error("Decode calibration ratio error:", error)
      return 0
    }
  }

  private decode4ByteOffset(base64: string): number {
    try {
      const bytes = this.decodeBase64ToBytes(base64)
      if (bytes.length >= 4) {
        // Interpret as signed 32-bit integer (little-endian)
        return new DataView(new Uint8Array(bytes).buffer).getInt32(0, true)
      }
      return 0
    } catch (error) {
      console.error("Decode 4-byte offset error:", error)
      return 0
    }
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
          console.log(`readDeviceDetails: Reading firmware version from UUID: ${BleConstants.FIRMWARE_VERSION_UUID}`)
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          )
          console.log("readDeviceDetails: Firmware version characteristic read result:", {
            hasValue: !!firmwareChar.value,
            rawValue: firmwareChar.value,
            base64Length: firmwareChar.value?.length || 0
          })
          if (firmwareChar.value) {
            details.firmwareVersion = this.decodeBase64ToString(firmwareChar.value)
            console.log(`readDeviceDetails: Decoded firmware version: "${details.firmwareVersion}"`)
          }
        } catch (error) {
          console.warn("Failed to read firmware version:", error)
        }

        // Read VIN
        try {
          console.log(`readDeviceDetails: Reading VIN from UUID: ${BleConstants.VIN_UUID}`)
          const vinChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          )
          console.log("readDeviceDetails: VIN characteristic read result:", {
            hasValue: !!vinChar.value,
            rawValue: vinChar.value,
            base64Length: vinChar.value?.length || 0
          })
          if (vinChar.value) {
            details.vin = this.decodeBase64ToString(vinChar.value).trim()
            console.log(`readDeviceDetails: Decoded VIN: "${details.vin}"`)
          }
        } catch (error) {
          console.warn("Failed to read VIN:", error)
        }

        // Read GVW
        try {
          console.log(`readDeviceDetails: Reading GVW from UUID: ${BleConstants.GROSS_VEHICLE_WEIGHT_UUID}`)
          const gvwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
          )
          console.log("readDeviceDetails: GVW characteristic read result:", {
            hasValue: !!gvwChar.value,
            rawValue: gvwChar.value,
            base64Length: gvwChar.value?.length || 0
          })
          if (gvwChar.value) {
            details.gvw = this.decode3ByteWeight(gvwChar.value)
            console.log(`readDeviceDetails: Decoded GVW: ${details.gvw}`)
          }
        } catch (error) {
          console.warn("Failed to read GVW:", error)
        }

        // Read GCW
        try {
          console.log(`readDeviceDetails: Reading GCW from UUID: ${BleConstants.GROSS_COMBINED_WEIGHT_UUID}`)
          const gcwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_COMBINED_WEIGHT_UUID,
          )
          console.log("readDeviceDetails: GCW characteristic read result:", {
            hasValue: !!gcwChar.value,
            rawValue: gcwChar.value,
            base64Length: gcwChar.value?.length || 0
          })
          if (gcwChar.value) {
            details.gcw = this.decode3ByteWeight(gcwChar.value)
            console.log(`readDeviceDetails: Decoded GCW: ${details.gcw}`)
          }
        } catch (error) {
          console.warn("Failed to read GCW:", error)
        }

        // Read scale status
        try {
          console.log(`readDeviceDetails: Reading scale status from UUID: ${BleConstants.SCALE_STATUS_UUID}`)
          const statusChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          )
          console.log("readDeviceDetails: Scale status characteristic read result:", {
            hasValue: !!statusChar.value,
            rawValue: statusChar.value,
            base64Length: statusChar.value?.length || 0
          })
          if (statusChar.value) {
            details.scaleStatus = this.decodeBase64ToUint8(statusChar.value)
            details.weightBroadcast = (details.scaleStatus & 0x08) !== 0
            details.isFskEnabled = (details.scaleStatus & 0x20) !== 0
            console.log(`readDeviceDetails: Decoded scale status: ${details.scaleStatus} (weightBroadcast: ${details.weightBroadcast}, isFskEnabled: ${details.isFskEnabled})`)
          }
        } catch (error) {
          console.warn("Failed to read scale status:", error)
        }

        // Read sequence number
        try {
          console.log(`readDeviceDetails: Reading sequence number from UUID: ${BleConstants.SEQUENCE_NUMBER_UUID}`)
          const seqChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SEQUENCE_NUMBER_UUID,
          )
          console.log("readDeviceDetails: Sequence number characteristic read result:", {
            hasValue: !!seqChar.value,
            rawValue: seqChar.value,
            base64Length: seqChar.value?.length || 0
          })
          if (seqChar.value) {
            details.sequenceNumber = this.decodeBase64ToUint8(seqChar.value)
            console.log(`readDeviceDetails: Decoded sequence number: ${details.sequenceNumber}`)
          }
        } catch (error) {
          console.warn("Failed to read sequence number:", error)
        }

        // Read axle groups
        console.log("readDeviceDetails: Reading axle groups")
        details.axleGroups = await this.readAxleGroups(device)
        console.log(`readDeviceDetails: Read ${details.axleGroups.length} axle groups`)

        // Read linked devices (support up to 5 devices, FSK no longer supports 6th and 7th)
        const maxLinkedDevices = 5 // Always 5, regardless of FSK status
        console.log(`readDeviceDetails: Reading linked devices (max ${maxLinkedDevices})`)
        details.linkedDevices = await this.readLinkedDevices(device, maxLinkedDevices)
        console.log(`readDeviceDetails: Read ${details.linkedDevices.length} linked devices`)

        // Read FSK-specific data if FSK is enabled
        if (details.isFskEnabled) {
          try {
            console.log(`readDeviceDetails: Reading FSK currently connected from UUID: ${BleConstants.FSK_CURRENTLY_CONNECTED_UUID}`)
            const fskConnectedChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.FSK_CURRENTLY_CONNECTED_UUID,
            )
            console.log("readDeviceDetails: FSK currently connected characteristic read result:", {
              hasValue: !!fskConnectedChar.value,
              rawValue: fskConnectedChar.value,
              base64Length: fskConnectedChar.value?.length || 0
            })
            if (fskConnectedChar.value) {
              details.fskCurrentlyConnected = this.decodeBase64ToUint8(fskConnectedChar.value)
              console.log(`readDeviceDetails: Decoded FSK currently connected: ${details.fskCurrentlyConnected}`)
            }
          } catch (error) {
            console.warn("Failed to read FSK currently connected:", error)
          }

          try {
            console.log(`readDeviceDetails: Reading datastream enabled from UUID: ${BleConstants.DATASTREAM_ENABLED_UUID}`)
            const datastreamEnabledChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.DATASTREAM_ENABLED_UUID,
            )
            console.log("readDeviceDetails: Datastream enabled characteristic read result:", {
              hasValue: !!datastreamEnabledChar.value,
              rawValue: datastreamEnabledChar.value,
              base64Length: datastreamEnabledChar.value?.length || 0
            })
            if (datastreamEnabledChar.value) {
              details.datastreamEnabled = this.decodeBase64ToUint8(datastreamEnabledChar.value) === 1
              console.log(`readDeviceDetails: Decoded datastream enabled: ${details.datastreamEnabled}`)
            }
          } catch (error) {
            console.warn("Failed to read datastream enabled:", error)
          }

          try {
            console.log(`readDeviceDetails: Reading datastream mode from UUID: ${BleConstants.DATASTREAM_MODE_UUID}`)
            const datastreamModeChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.DATASTREAM_MODE_UUID,
            )
            console.log("readDeviceDetails: Datastream mode characteristic read result:", {
              hasValue: !!datastreamModeChar.value,
              rawValue: datastreamModeChar.value,
              base64Length: datastreamModeChar.value?.length || 0
            })
            if (datastreamModeChar.value) {
              details.datastreamMode = this.decodeBase64ToUint8(datastreamModeChar.value)
              console.log(`readDeviceDetails: Decoded datastream mode: ${details.datastreamMode}`)
            }
          } catch (error) {
            console.warn("Failed to read datastream mode:", error)
          }

          try {
            console.log(`readDeviceDetails: Reading weight units from UUID: ${BleConstants.WEIGHT_UNITS_UUID}`)
            const weightUnitsChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.WEIGHT_UNITS_UUID,
            )
            console.log("readDeviceDetails: Weight units characteristic read result:", {
              hasValue: !!weightUnitsChar.value,
              rawValue: weightUnitsChar.value,
              base64Length: weightUnitsChar.value?.length || 0
            })
            if (weightUnitsChar.value) {
              details.weightUnits = this.decodeBase64ToUint8(weightUnitsChar.value) === 1 ? "kg" : "lb"
              console.log(`readDeviceDetails: Decoded weight units: ${details.weightUnits}`)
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
    console.log("readAxleGroups: Reading axle groups from device...")

    for (let i = 1; i <= 7; i++) {
      try {
        // Check if this axle group is configured
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        console.log(`readAxleGroups: Reading axle group config for group ${i} from UUID: ${configUuid}`)
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)
        console.log(`readAxleGroups: Config characteristic for group ${i}:`, {
          hasValue: !!configChar.value,
          rawValue: configChar.value,
          base64Length: configChar.value?.length || 0
        })

        if (configChar.value) {
          const configBitfield = this.decodeBase64ToUint8(configChar.value)
          console.log(`readAxleGroups: Decoded config bitfield for group ${i}: ${configBitfield}`)

          if (configBitfield === 0) {
            continue
          }
        }

        // Read axle group name
        const nameUuid = BleConstants.getAxleGroupNameUuid(i)
        console.log(`readAxleGroups: Reading axle group name for group ${i} from UUID: ${nameUuid}`)
        const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)
        console.log(`readAxleGroups: Name characteristic for group ${i}:`, {
          hasValue: !!nameChar.value,
          rawValue: nameChar.value,
          base64Length: nameChar.value?.length || 0
        })

        if (nameChar.value) {
          const rawName = this.decodeBase64ToString(nameChar.value).trim()
          const cleanName = rawName.replace(/\d+$/, "").trim()
          console.log(`readAxleGroups: Decoded name for group ${i}: "${cleanName}"`)

          if (cleanName && cleanName !== "") {
            const axleGroup: AxleGroup = {
              name: cleanName,
              weight: 0,
              weightQuality: 0,
            }

            // Try to read FSK rank if available
            try {
              const rankUuid = BleConstants.getFskRankUuid(i)
              console.log(`readAxleGroups: Reading FSK rank for group ${i} from UUID: ${rankUuid}`)
              const rankChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, rankUuid)
              console.log(`readAxleGroups: FSK rank characteristic for group ${i}:`, {
                hasValue: !!rankChar.value,
                rawValue: rankChar.value,
                base64Length: rankChar.value?.length || 0
              })
              if (rankChar.value) {
                const rank = this.decodeBase64ToUint8(rankChar.value)
                axleGroup.fskRank = rank & 0x1f // Lower 5 bits for rank
                console.log(`readAxleGroups: Decoded FSK rank for group ${i}: ${axleGroup.fskRank}`)
              }
            } catch (error) {
              console.log(`readAxleGroups: FSK rank not available for axle group ${i}:`, error instanceof Error ? error.message : String(error))
            }

            axleGroups.push(axleGroup)
          }
        }
      } catch (error) {
        console.warn(`readAxleGroups: Failed to read axle group ${i}:`, error)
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

  /**
   * Read only characteristics relevant to DeviceDetailsScreen
   */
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
    linkedAssets?: import("../../types/Device").LinkedAsset[]
  }> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const data = {
          gvw: 0,
          gcw: undefined as number | undefined,
          serialNumber: undefined as string | undefined,
          friendlyName: undefined as string | undefined,
          firmwareVersion: undefined as string | undefined,
          vin: undefined as string | undefined,
          scaleType: undefined as string | undefined,
          weightBroadcast: undefined as boolean | undefined,
          scaleStatus: undefined as number | undefined,
          sequenceNumber: undefined as number | undefined,
          axleGroups: [] as AxleGroup[],
          linkedAssets: undefined as import("../../types/Device").LinkedAsset[] | undefined,
        }

        // Read GVW (primary weight display)
        try {
          console.log(`CharacteristicManager: Reading GVW from UUID: ${BleConstants.GROSS_VEHICLE_WEIGHT_UUID}`)
          const gvwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
          )
          console.log(`CharacteristicManager: GVW characteristic read result:`, {
            hasValue: !!gvwChar.value,
            rawValue: gvwChar.value,
            base64Length: gvwChar.value?.length || 0
          })
          if (gvwChar.value) {
            const bytes = this.decodeBase64ToBytes(gvwChar.value)
            console.log(`CharacteristicManager: GVW raw bytes:`, bytes)
            data.gvw = this.decode3ByteWeight(gvwChar.value)
            console.log(`CharacteristicManager: GVW decoded value: ${data.gvw}`)
          } else {
            console.warn("CharacteristicManager: GVW characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read GVW:", error)
        }

        // Read GCW (combined weight display)
        try {
          console.log(`CharacteristicManager: Reading GCW from UUID: ${BleConstants.GROSS_COMBINED_WEIGHT_UUID}`)
          const gcwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_COMBINED_WEIGHT_UUID,
          )
          console.log(`CharacteristicManager: GCW characteristic read result:`, {
            hasValue: !!gcwChar.value,
            rawValue: gcwChar.value,
            base64Length: gcwChar.value?.length || 0
          })
          if (gcwChar.value) {
            const bytes = this.decodeBase64ToBytes(gcwChar.value)
            console.log(`CharacteristicManager: GCW raw bytes:`, bytes)
            data.gcw = this.decode3ByteWeight(gcwChar.value)
            console.log(`CharacteristicManager: GCW decoded value: ${data.gcw}`)
          } else {
            console.warn("CharacteristicManager: GCW characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read GCW:", error)
        }

        // Read Serial Number (Asset ID display)
        try {
          console.log(`CharacteristicManager: Reading serial number from UUID: ${BleConstants.SERIAL_NUMBER_UUID}`)
          const serialChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SERIAL_NUMBER_UUID,
          )
          console.log(`CharacteristicManager: Serial number characteristic read result:`, {
            hasValue: !!serialChar.value,
            rawValue: serialChar.value,
            base64Length: serialChar.value?.length || 0
          })
          if (serialChar.value) {
            // Debug: Let's see what the bytes look like
            const bytes = this.decodeBase64ToBytes(serialChar.value)
            console.log(`CharacteristicManager: Raw bytes from base64:`, bytes)
            
            // Try both string and hex decoding
            const decodedString = this.decodeBase64ToString(serialChar.value).trim()
            const decodedHex = this.decodeBase64ToHex(serialChar.value)
            
            console.log(`CharacteristicManager: Decoded as string: "${decodedString}" (length: ${decodedString.length})`)
            console.log(`CharacteristicManager: Decoded as hex: "${decodedHex}" (length: ${decodedHex.length})`)
            
            // For serial numbers, prefer hex decoding as they are typically stored as BCD/hex values
            // Only use string decoding if it produces readable alphanumeric characters
            const isReadableString = /^[A-Za-z0-9\-_]+$/.test(decodedString) && decodedString.length > 0
            data.serialNumber = isReadableString ? decodedString : decodedHex
            console.log(`CharacteristicManager: Using ${isReadableString ? 'string' : 'hex'} decoding for serial number: "${data.serialNumber}"`)
          } else {
            console.warn("CharacteristicManager: Serial number characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read serial number:", error)
        }

        // Read Friendly Name (Device name display)
        try {
          console.log(`CharacteristicManager: Reading friendly name from UUID: ${BleConstants.FRIENDLY_NAME_UUID}`)
          const nameChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FRIENDLY_NAME_UUID,
          )
          console.log(`CharacteristicManager: Friendly name characteristic read result:`, {
            hasValue: !!nameChar.value,
            rawValue: nameChar.value,
            base64Length: nameChar.value?.length || 0
          })
          if (nameChar.value) {
            const bytes = this.decodeBase64ToBytes(nameChar.value)
            console.log(`CharacteristicManager: Friendly name raw bytes:`, bytes)
            data.friendlyName = this.decodeBase64ToString(nameChar.value).trim()
            console.log(`CharacteristicManager: Friendly name decoded value: "${data.friendlyName}"`)
          } else {
            console.warn("CharacteristicManager: Friendly name characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read friendly name:", error)
        }

        // Read Firmware Version (displayed in device details)
        try {
          console.log(`CharacteristicManager: Reading firmware version from UUID: ${BleConstants.FIRMWARE_VERSION_UUID}`)
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          )
          console.log(`CharacteristicManager: Firmware version characteristic read result:`, {
            hasValue: !!firmwareChar.value,
            rawValue: firmwareChar.value,
            base64Length: firmwareChar.value?.length || 0
          })
          if (firmwareChar.value) {
            const bytes = this.decodeBase64ToBytes(firmwareChar.value)
            console.log(`CharacteristicManager: Firmware version raw bytes:`, bytes)
            data.firmwareVersion = this.decodeBase64ToString(firmwareChar.value).trim()
            console.log(`CharacteristicManager: Firmware version decoded value: "${data.firmwareVersion}"`)
          } else {
            console.warn("CharacteristicManager: Firmware version characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read firmware version:", error)
        }

        // Read VIN (Vehicle Identification Number - displayed in device details)
        try {
          console.log(`CharacteristicManager: Reading VIN from UUID: ${BleConstants.VIN_UUID}`)
          const vinChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          )
          console.log(`CharacteristicManager: VIN characteristic read result:`, {
            hasValue: !!vinChar.value,
            rawValue: vinChar.value,
            base64Length: vinChar.value?.length || 0
          })
          if (vinChar.value) {
            const bytes = this.decodeBase64ToBytes(vinChar.value)
            console.log(`CharacteristicManager: VIN raw bytes:`, bytes)
            data.vin = this.decodeBase64ToString(vinChar.value).trim()
            console.log(`CharacteristicManager: VIN decoded value: "${data.vin}"`)
          } else {
            console.warn("CharacteristicManager: VIN characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read VIN:", error)
        }

        // Read Scale Type (Asset type display)
        try {
          console.log(`CharacteristicManager: Reading scale type from UUID: ${BleConstants.SCALE_TYPE_UUID}`)
          const scaleTypeChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_TYPE_UUID,
          )
          console.log(`CharacteristicManager: Scale type characteristic read result:`, {
            hasValue: !!scaleTypeChar.value,
            rawValue: scaleTypeChar.value,
            base64Length: scaleTypeChar.value?.length || 0
          })
          if (scaleTypeChar.value) {
            const bytes = this.decodeBase64ToBytes(scaleTypeChar.value)
            console.log(`CharacteristicManager: Scale type raw bytes:`, bytes)
            const typeValue = this.decodeBase64ToUint8(scaleTypeChar.value)
            console.log(`CharacteristicManager: Scale type raw value: ${typeValue}`)
            switch (typeValue) {
              case 0:
                data.scaleType = "truck"
                break
              case 1:
                data.scaleType = "trailer"
                break
              case 2:
                data.scaleType = "tractor"
                break
              default:
                data.scaleType = "iWeigh"
            }
            console.log(`CharacteristicManager: Scale type decoded value: "${data.scaleType}"`)
          } else {
            console.warn("CharacteristicManager: Scale type characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read scale type:", error)
        }

        // Read Scale Status (controls weight display logic)
        try {
          console.log(`CharacteristicManager: Reading scale status from UUID: ${BleConstants.SCALE_STATUS_UUID}`)
          const statusChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          )
          console.log(`CharacteristicManager: Scale status characteristic read result:`, {
            hasValue: !!statusChar.value,
            rawValue: statusChar.value,
            base64Length: statusChar.value?.length || 0
          })
          if (statusChar.value) {
            const bytes = this.decodeBase64ToBytes(statusChar.value)
            console.log(`CharacteristicManager: Scale status raw bytes:`, bytes)
            data.scaleStatus = this.decodeBase64ToUint8(statusChar.value)
            data.weightBroadcast = (data.scaleStatus & 0x08) !== 0
            console.log(`CharacteristicManager: Scale status decoded value: ${data.scaleStatus} (0x${data.scaleStatus.toString(16).padStart(2, '0')})`)
            console.log(`CharacteristicManager: Weight broadcast flag: ${data.weightBroadcast}`)
          } else {
            console.warn("CharacteristicManager: Scale status characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read scale status:", error)
        }

        // Read Sequence Number (data freshness indicator)
        try {
          console.log(`CharacteristicManager: Reading sequence number from UUID: ${BleConstants.SEQUENCE_NUMBER_UUID}`)
          const seqChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SEQUENCE_NUMBER_UUID,
          )
          console.log(`CharacteristicManager: Sequence number characteristic read result:`, {
            hasValue: !!seqChar.value,
            rawValue: seqChar.value,
            base64Length: seqChar.value?.length || 0
          })
          if (seqChar.value) {
            const bytes = this.decodeBase64ToBytes(seqChar.value)
            console.log(`CharacteristicManager: Sequence number raw bytes:`, bytes)
            data.sequenceNumber = this.decodeBase64ToUint8(seqChar.value)
            console.log(`CharacteristicManager: Sequence number decoded value: ${data.sequenceNumber}`)
          } else {
            console.warn("CharacteristicManager: Sequence number characteristic returned null value")
          }
        } catch (error) {
          console.warn("Failed to read sequence number:", error)
        }

        // Read axle groups (weights and names)
        data.axleGroups = await this.readAxleGroupsForDeviceDetails(device)

        // Read linked assets information
        try {
          // Enable linked assets reading for lazy loading
          data.linkedAssets = await this.readLinkedAssets(device)
        } catch (error) {
          console.warn("Failed to read linked assets:", error)
          data.linkedAssets = []
        }

        return data
      },
      "Reading device details screen data",
      onProgress,
      deviceId,
    )
  }

  /**
   * Read only characteristics relevant to SettingsScreen
   */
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
  }> {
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
          assetId: "",
          weightBroadcast: true,
          j1939Baudrate: "auto" as "auto" | "250kbps" | "500kbps",
          fskEnabled: undefined as boolean | undefined,
          datastreamEnabled: undefined as boolean | undefined,
          datastreamMode: undefined as "RES10" | "RES20" | "OBM10" | "OBM20" | undefined,
        }

        // Read Friendly Name (Asset ID)
        try {
          console.log(`readSettingsScreenData: Reading friendly name from UUID: ${BleConstants.FRIENDLY_NAME_UUID}`)
          const friendlyNameChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FRIENDLY_NAME_UUID,
          )
          console.log("readSettingsScreenData: Friendly name characteristic read result:", {
            hasValue: !!friendlyNameChar.value,
            rawValue: friendlyNameChar.value,
            base64Length: friendlyNameChar.value?.length || 0
          })
          if (friendlyNameChar.value) {
            settings.assetId = this.decodeBase64ToString(friendlyNameChar.value).trim()
            console.log(`readSettingsScreenData: Decoded friendly name: "${settings.assetId}"`)
          }
        } catch (error) {
          console.warn("Failed to read friendly name:", error)
        }

        // Read Weight Broadcast setting
        try {
          console.log(`readSettingsScreenData: Reading weight broadcast from UUID: ${BleConstants.WEIGHT_BROADCAST_UUID}`)
          const weightBroadcastChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.WEIGHT_BROADCAST_UUID,
          )
          console.log("readSettingsScreenData: Weight broadcast characteristic read result:", {
            hasValue: !!weightBroadcastChar.value,
            rawValue: weightBroadcastChar.value,
            base64Length: weightBroadcastChar.value?.length || 0
          })
          if (weightBroadcastChar.value) {
            settings.weightBroadcast = this.decodeBase64ToUint8(weightBroadcastChar.value) === 1
            console.log(`readSettingsScreenData: Decoded weight broadcast: ${settings.weightBroadcast}`)
          }
        } catch (error) {
          console.warn("Failed to read weight broadcast:", error)
        }

        // Read J1939 Baudrate setting
        try {
          console.log(`readSettingsScreenData: Reading J1939 baudrate from UUID: ${BleConstants.J1939_BAUDRATE_UUID}`)
          const baudrateChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.J1939_BAUDRATE_UUID,
          )
          console.log("readSettingsScreenData: J1939 baudrate characteristic read result:", {
            hasValue: !!baudrateChar.value,
            rawValue: baudrateChar.value,
            base64Length: baudrateChar.value?.length || 0
          })
          if (baudrateChar.value) {
            const baudrateValue = this.decodeBase64ToUint8(baudrateChar.value)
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
            console.log(`readSettingsScreenData: Decoded J1939 baudrate: ${settings.j1939Baudrate}`)
          }
        } catch (error) {
          console.warn("Failed to read J1939 baudrate:", error)
        }

        // Check if FSK is enabled by reading scale status
        try {
          console.log(`readSettingsScreenData: Reading scale status from UUID: ${BleConstants.SCALE_STATUS_UUID}`)
          const statusChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          )
          console.log("readSettingsScreenData: Scale status characteristic read result:", {
            hasValue: !!statusChar.value,
            rawValue: statusChar.value,
            base64Length: statusChar.value?.length || 0
          })
          if (statusChar.value) {
            const scaleStatus = this.decodeBase64ToUint8(statusChar.value)
            const isFskEnabled = (scaleStatus & 0x20) !== 0
            console.log(`readSettingsScreenData: Decoded scale status: ${scaleStatus} (FSK enabled: ${isFskEnabled})`)

            if (isFskEnabled) {
              // Read FSK settings
              try {
                console.log(`readSettingsScreenData: Reading FSK enabled from UUID: ${BleConstants.FSK_ENABLED_UUID}`)
                const fskEnabledChar = await device.readCharacteristicForService(
                  BleConstants.IWEIGH_SERVICE_UUID,
                  BleConstants.FSK_ENABLED_UUID,
                )
                console.log("readSettingsScreenData: FSK enabled characteristic read result:", {
                  hasValue: !!fskEnabledChar.value,
                  rawValue: fskEnabledChar.value,
                  base64Length: fskEnabledChar.value?.length || 0
                })
                if (fskEnabledChar.value) {
                  settings.fskEnabled = this.decodeBase64ToUint8(fskEnabledChar.value) === 1
                  console.log(`readSettingsScreenData: Decoded FSK enabled: ${settings.fskEnabled}`)
                }
              } catch (error) {
                console.warn("Failed to read FSK enabled:", error)
              }

              // Read datastream settings
              try {
                console.log(`readSettingsScreenData: Reading datastream enabled from UUID: ${BleConstants.DATASTREAM_ENABLED_UUID}`)
                const datastreamEnabledChar = await device.readCharacteristicForService(
                  BleConstants.IWEIGH_SERVICE_UUID,
                  BleConstants.DATASTREAM_ENABLED_UUID,
                )
                console.log("readSettingsScreenData: Datastream enabled characteristic read result:", {
                  hasValue: !!datastreamEnabledChar.value,
                  rawValue: datastreamEnabledChar.value,
                  base64Length: datastreamEnabledChar.value?.length || 0
                })
                if (datastreamEnabledChar.value) {
                  settings.datastreamEnabled = this.decodeBase64ToUint8(datastreamEnabledChar.value) === 1
                  console.log(`readSettingsScreenData: Decoded datastream enabled: ${settings.datastreamEnabled}`)
                }
              } catch (error) {
                console.warn("Failed to read datastream enabled:", error)
              }

              try {
                console.log(`readSettingsScreenData: Reading datastream mode from UUID: ${BleConstants.DATASTREAM_MODE_UUID}`)
                const datastreamModeChar = await device.readCharacteristicForService(
                  BleConstants.IWEIGH_SERVICE_UUID,
                  BleConstants.DATASTREAM_MODE_UUID,
                )
                console.log("readSettingsScreenData: Datastream mode characteristic read result:", {
                  hasValue: !!datastreamModeChar.value,
                  rawValue: datastreamModeChar.value,
                  base64Length: datastreamModeChar.value?.length || 0
                })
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
                  console.log(`readSettingsScreenData: Decoded datastream mode: ${settings.datastreamMode}`)
                }
              } catch (error) {
                console.warn("Failed to read datastream mode:", error)
              }
            }
          }
        } catch (error) {
          console.warn("Failed to read scale status for FSK detection:", error)
        }

        return settings
      },
      "Reading settings screen data",
      onProgress,
      deviceId,
    )
  }

  /**
   * Read axle groups specifically for DeviceDetailsScreen display
   * Only reads configured axle groups with names and weights
   */
  private async readAxleGroupsForDeviceDetails(device: Device): Promise<AxleGroup[]> {
    const axleGroups: AxleGroup[] = []
    console.log("CharacteristicManager: Starting to read axle groups for device details screen")

    for (let i = 1; i <= 7; i++) {
      console.log(`CharacteristicManager: Processing axle group ${i}/7`)
      try {
        // Check if this axle group is configured
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        console.log(`CharacteristicManager: Reading axle group ${i} config from UUID: ${configUuid}`)
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)
        console.log(`CharacteristicManager: Axle group ${i} config characteristic read result:`, {
          hasValue: !!configChar.value,
          rawValue: configChar.value,
          base64Length: configChar.value?.length || 0
        })

        let sensorBitfield = 0
        if (configChar.value) {
          const bytes = this.decodeBase64ToBytes(configChar.value)
          console.log(`CharacteristicManager: Axle group ${i} config raw bytes:`, bytes)
          sensorBitfield = this.decodeBase64ToUint8(configChar.value)
          console.log(`CharacteristicManager: Axle group ${i} sensor bitfield: ${sensorBitfield} (0x${sensorBitfield.toString(16).padStart(2, '0')})`)
        } else {
          console.warn(`CharacteristicManager: Axle group ${i} config characteristic returned null value`)
        }

        // Skip unconfigured axle groups
        if (sensorBitfield === 0) {
          console.log(`CharacteristicManager: Skipping axle group ${i} - not configured (bitfield = 0)`)
          continue
        }

        // Read axle group name
        const nameUuid = BleConstants.getAxleGroupNameUuid(i)
        console.log(`CharacteristicManager: Reading axle group ${i} name from UUID: ${nameUuid}`)
        const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)
        console.log(`CharacteristicManager: Axle group ${i} name characteristic read result:`, {
          hasValue: !!nameChar.value,
          rawValue: nameChar.value,
          base64Length: nameChar.value?.length || 0
        })

        let axleName = `Axle ${i}`
        if (nameChar.value) {
          const bytes = this.decodeBase64ToBytes(nameChar.value)
          console.log(`CharacteristicManager: Axle group ${i} name raw bytes:`, bytes)
          const rawName = this.decodeBase64ToString(nameChar.value).trim()
          console.log(`CharacteristicManager: Axle group ${i} raw name: "${rawName}" (length: ${rawName.length})`)
          if (rawName && rawName !== "" && !rawName.match(/^(Axle \d+|axle #\d*)$/i)) {
            axleName = rawName
          }
          console.log(`CharacteristicManager: Axle group ${i} final name: "${axleName}"`)
        } else {
          console.warn(`CharacteristicManager: Axle group ${i} name characteristic returned null value`)
        }

        // Read axle group weight
        let weight = 0
        try {
          const weightUuid = BleConstants.getAxleGroupWeightUuid(i)
          console.log(`CharacteristicManager: Reading axle group ${i} weight from UUID: ${weightUuid}`)
          const weightChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, weightUuid)
          console.log(`CharacteristicManager: Axle group ${i} weight characteristic read result:`, {
            hasValue: !!weightChar.value,
            rawValue: weightChar.value,
            base64Length: weightChar.value?.length || 0
          })
          if (weightChar.value) {
            const bytes = this.decodeBase64ToBytes(weightChar.value)
            console.log(`CharacteristicManager: Axle group ${i} weight raw bytes:`, bytes)
            weight = this.decode3ByteWeight(weightChar.value)
            console.log(`CharacteristicManager: Axle group ${i} weight decoded value: ${weight}`)
          } else {
            console.warn(`CharacteristicManager: Axle group ${i} weight characteristic returned null value`)
          }
        } catch (error) {
          console.warn(`Failed to read weight for axle group ${i}:`, error)
        }

        // Read axle group quality
        let weightQuality = 0
        try {
          const qualityUuid = BleConstants.getAxleGroupQualityUuid(i)
          console.log(`CharacteristicManager: Reading axle group ${i} quality from UUID: ${qualityUuid}`)
          const qualityChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, qualityUuid)
          console.log(`CharacteristicManager: Axle group ${i} quality characteristic read result:`, {
            hasValue: !!qualityChar.value,
            rawValue: qualityChar.value,
            base64Length: qualityChar.value?.length || 0
          })
          if (qualityChar.value) {
            const bytes = this.decodeBase64ToBytes(qualityChar.value)
            console.log(`CharacteristicManager: Axle group ${i} quality raw bytes:`, bytes)
            weightQuality = this.decodeBase64ToUint8(qualityChar.value)
            console.log(`CharacteristicManager: Axle group ${i} quality decoded value: ${weightQuality}`)
          } else {
            console.warn(`CharacteristicManager: Axle group ${i} quality characteristic returned null value`)
          }
        } catch (error) {
          console.warn(`Failed to read quality for axle group ${i}:`, error)
        }

        const axleGroup: AxleGroup = {
          name: axleName,
          weight: weight,
          weightQuality: weightQuality,
        }
        console.log(`CharacteristicManager: Created axle group object for axle ${i}:`, {
          name: axleGroup.name,
          weight: axleGroup.weight,
          weightQuality: axleGroup.weightQuality
        })

        // Try to read FSK rank if available
        try {
          const rankUuid = BleConstants.getFskRankUuid(i)
          console.log(`CharacteristicManager: Reading FSK rank for axle group ${i} from UUID: ${rankUuid}`)
          const rankChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, rankUuid)
          console.log(`CharacteristicManager: Axle group ${i} FSK rank characteristic read result:`, {
            hasValue: !!rankChar.value,
            rawValue: rankChar.value,
            base64Length: rankChar.value?.length || 0
          })
          if (rankChar.value) {
            const bytes = this.decodeBase64ToBytes(rankChar.value)
            console.log(`CharacteristicManager: Axle group ${i} FSK rank raw bytes:`, bytes)
            const rank = this.decodeBase64ToUint8(rankChar.value)
            axleGroup.fskRank = rank & 0x1f // Lower 5 bits for rank
            console.log(`CharacteristicManager: Axle group ${i} FSK rank decoded: ${rank} -> final rank: ${axleGroup.fskRank}`)
          } else {
            console.log(`CharacteristicManager: Axle group ${i} FSK rank characteristic returned null value`)
          }
        } catch (error) {
          console.log(`CharacteristicManager: FSK rank not available for axle group ${i} (this is normal):`, error instanceof Error ? error.message : String(error))
        }

        console.log(`CharacteristicManager: Adding axle group ${i} to results: "${axleName}" with weight ${weight}`)
        axleGroups.push(axleGroup)
      } catch (error) {
        console.warn(`Failed to read axle group ${i}:`, error)
      }
    }

    console.log(`CharacteristicManager: Finished reading axle groups for device details. Found ${axleGroups.length} configured axle groups`)
    return axleGroups
  }

  /**
   * Read linked assets information from the integrator service
   */
  private async readLinkedAssets(device: Device): Promise<LinkedAsset[]> {
    console.log("CharacteristicManager: Starting to read linked assets")
    console.log(`CharacteristicManager: Using integrator service UUID: ${BleConstants.INTEGRATOR_SERVICE_UUID}`)
    console.log(`CharacteristicManager: Device services available:`, await device.services())
    const linkedAssets: LinkedAsset[] = []

    try {
      // First, read the vehicle count to know how many vehicles to check
      console.log("CharacteristicManager: Reading vehicle count from integrator service")
      const vehicleCountChar = await device.readCharacteristicForService(
        BleConstants.INTEGRATOR_SERVICE_UUID,
        BleConstants.INTEGRATOR_VEHICLE_COUNT_UUID,
      )

      let vehicleCount = 0
      if (vehicleCountChar.value) {
        vehicleCount = this.decodeBase64ToUint8(vehicleCountChar.value)
        console.log(`CharacteristicManager: Found ${vehicleCount} vehicles in integrator service`)
      } else {
        console.log("CharacteristicManager: Vehicle count characteristic returned null value")
        return linkedAssets // Return empty array if no vehicle count
      }

      for (let vehicleIndex = 1; vehicleIndex <= vehicleCount; vehicleIndex++) {
        console.log(`CharacteristicManager: Reading data for vehicle ${vehicleIndex + 1}/${vehicleCount} ( index: ${vehicleIndex})`)
        try {
          console.log(`CharacteristicManager: Setting vehicle number to ${vehicleIndex} ()`)
          const vehicleSelectBytes = [vehicleIndex]
          console.log(`CharacteristicManager: Vehicle select raw bytes:`, vehicleSelectBytes)
          const vehicleSelectBase64 = btoa(String.fromCharCode(vehicleIndex))
          console.log(`CharacteristicManager: Vehicle select base64: "${vehicleSelectBase64}"`)
          
          await device.writeCharacteristicWithResponseForService(
            BleConstants.INTEGRATOR_SERVICE_UUID,
            BleConstants.INTEGRATOR_VEHICLE_NUMBER_UUID,
            vehicleSelectBase64
          )
          console.log(`CharacteristicManager: Successfully wrote vehicle number ${vehicleIndex} to device ()`)

          // Read VIN
          let vin: string | undefined
          try {
            console.log(`CharacteristicManager: Reading VIN for vehicle ${vehicleIndex + 1} ( index: ${vehicleIndex}) from UUID: ${BleConstants.INTEGRATOR_VIN_UUID}`)
            const vinChar = await device.readCharacteristicForService(
              BleConstants.INTEGRATOR_SERVICE_UUID,
              BleConstants.INTEGRATOR_VIN_UUID,
            )
            console.log(`CharacteristicManager: VIN characteristic read result for vehicle ${vehicleIndex + 1}:`, {
              hasValue: !!vinChar.value,
              rawValue: vinChar.value,
              base64Length: vinChar.value?.length || 0
            })
            if (vinChar.value) {
              const bytes = this.decodeBase64ToBytes(vinChar.value)
              console.log(`CharacteristicManager: VIN raw bytes for vehicle ${vehicleIndex + 1}:`, bytes)
              
              vin = this.decodeBase64ToString(vinChar.value).trim()
              console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} VIN decoded: "${vin}" (length: ${vin.length})`)
            } else {
              console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} VIN characteristic returned null`)
            }
          } catch (error) {
            console.warn(`Failed to read VIN for vehicle ${vehicleIndex + 1}:`, error)
          }

          // Read GVW
          let gvw = 0
          try {
            console.log(`CharacteristicManager: Reading GVW for vehicle ${vehicleIndex + 1} ( index: ${vehicleIndex}) from UUID: ${BleConstants.INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID}`)
            const gvwChar = await device.readCharacteristicForService(
              BleConstants.INTEGRATOR_SERVICE_UUID,
              BleConstants.INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID,
            )
            console.log(`CharacteristicManager: GVW characteristic read result for vehicle ${vehicleIndex + 1}:`, {
              hasValue: !!gvwChar.value,
              rawValue: gvwChar.value,
              base64Length: gvwChar.value?.length || 0
            })
            if (gvwChar.value) {
              const bytes = this.decodeBase64ToBytes(gvwChar.value)
              console.log(`CharacteristicManager: GVW raw bytes for vehicle ${vehicleIndex + 1}:`, bytes)
              
              gvw = this.decode3ByteWeight(gvwChar.value)
              console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} GVW decoded: ${gvw}`)
            } else {
              console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} GVW characteristic returned null`)
            }
          } catch (error) {
            console.warn(`Failed to read GVW for vehicle ${vehicleIndex + 1}:`, error)
          }

          // Read axle group count
          let axleGroupCount = 0
          try {
            console.log(`CharacteristicManager: Reading axle group count for vehicle ${vehicleIndex + 1} ( index: ${vehicleIndex}) from UUID: ${BleConstants.INTEGRATOR_AXLE_GROUP_COUNT_UUID}`)
            const axleGroupCountChar = await device.readCharacteristicForService(
              BleConstants.INTEGRATOR_SERVICE_UUID,
              BleConstants.INTEGRATOR_AXLE_GROUP_COUNT_UUID,
            )
            console.log(`CharacteristicManager: Axle group count characteristic read result for vehicle ${vehicleIndex + 1}:`, {
              hasValue: !!axleGroupCountChar.value,
              rawValue: axleGroupCountChar.value,
              base64Length: axleGroupCountChar.value?.length || 0
            })
            if (axleGroupCountChar.value) {
              const bytes = this.decodeBase64ToBytes(axleGroupCountChar.value)
              console.log(`CharacteristicManager: Axle group count raw bytes for vehicle ${vehicleIndex + 1}:`, bytes)
              
              axleGroupCount = this.decodeBase64ToUint8(axleGroupCountChar.value)
              console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} has ${axleGroupCount} axle groups`)
            } else {
              console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1} axle group count characteristic returned null`)
            }
          } catch (error) {
            console.warn(`Failed to read axle group count for vehicle ${vehicleIndex + 1}:`, error)
          }

          const axleGroups: import("../../types/Device").AxleGroup[] = []
          console.log(`CharacteristicManager: Reading ${axleGroupCount} axle groups for vehicle ${vehicleIndex + 1}`)
          for (let ag = 0; ag < axleGroupCount; ag++) {
            console.log(`CharacteristicManager: Reading axle group ${ag + 1}/${axleGroupCount} for vehicle ${vehicleIndex + 1} ( index: ${ag})`)
            try {
              console.log(`CharacteristicManager: Setting axle group number to ${ag} ()`)
              const axleSelectBytes = [ag]
              console.log(`CharacteristicManager: Axle group select raw bytes:`, axleSelectBytes)
              const axleSelectBase64 = btoa(String.fromCharCode(ag))
              console.log(`CharacteristicManager: Axle group select base64: "${axleSelectBase64}"`)
              
              await device.writeCharacteristicWithResponseForService(
                BleConstants.INTEGRATOR_SERVICE_UUID,
                BleConstants.INTEGRATOR_AXLE_GROUP_NUMBER_UUID,
                axleSelectBase64
              )
              console.log(`CharacteristicManager: Successfully wrote axle group number ${ag} to device ()`)

              // Read axle group name
              let name = `Axle ${ag + 1}`
              try {
                console.log(`CharacteristicManager: Reading axle group name for vehicle ${vehicleIndex + 1}, axle ${ag + 1} ( index: ${ag})`)
                const nameChar = await device.readCharacteristicForService(
                  BleConstants.INTEGRATOR_SERVICE_UUID,
                  BleConstants.INTEGRATOR_AXLE_GROUP_NAME_UUID,
                )
                if (nameChar?.value) {
                  const rawName = this.decodeBase64ToString(nameChar.value).trim()
                  const cleanName = rawName.replace(/\d+$/, "").trim()
                  if (cleanName && cleanName !== "") {
                    name = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
                  }
                  console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1}, axle ${ag + 1} name: "${name}"`)
                } else {
                  console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1}, axle ${ag + 1} name characteristic returned null`)
                }
              } catch (error) {
                console.warn(`Failed to read axle group name for vehicle ${vehicleIndex + 1}, axle ${ag + 1}:`, error)
              }

              // Read axle group weight
              let weight = 0
              try {
                console.log(`CharacteristicManager: Reading weight for vehicle ${vehicleIndex + 1}, axle ${ag + 1} ( index: ${ag}) from UUID: ${BleConstants.INTEGRATOR_CURRENT_WEIGHT_UUID}`)
                const weightChar = await device.readCharacteristicForService(
                  BleConstants.INTEGRATOR_SERVICE_UUID,
                  BleConstants.INTEGRATOR_CURRENT_WEIGHT_UUID,
                )
                console.log(`CharacteristicManager: Weight characteristic read result for vehicle ${vehicleIndex + 1}, axle ${ag + 1}:`, {
                  hasValue: !!weightChar?.value,
                  rawValue: weightChar?.value,
                  base64Length: weightChar?.value?.length || 0
                })
                if (weightChar?.value) {
                  const bytes = this.decodeBase64ToBytes(weightChar.value)
                  console.log(`CharacteristicManager: Weight raw bytes for vehicle ${vehicleIndex + 1}, axle ${ag + 1}:`, bytes)
                  
                  weight = this.decode3ByteWeight(weightChar.value)
                  console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1}, axle ${ag + 1} weight decoded: ${weight}`)
                } else {
                  console.log(`CharacteristicManager: Vehicle ${vehicleIndex + 1}, axle ${ag + 1} weight characteristic returned null`)
                }
              } catch (error) {
                console.warn(`Failed to read weight for vehicle ${vehicleIndex + 1}, axle ${ag + 1}:`, error)
              }

              console.log(`CharacteristicManager: Adding axle group "${name}" with weight ${weight} to vehicle ${vehicleIndex + 1}`)
              axleGroups.push({
                name,
                weight,
                weightQuality: 0, // Set to 0 as per diff logic
              })
            } catch (error) {
              console.warn(`Failed to read axle group ${ag + 1} for vehicle ${vehicleIndex + 1}:`, error)
            }
          }

          // Always add the vehicle to linked assets (matching diff logic - no filtering here)
          // Use vehicleIndex + 1 for display purposes (1-based for user interface)
          console.log(`CharacteristicManager: Adding vehicle ${vehicleIndex + 1} to linked assets - VIN: "${vin}", GVW: ${gvw}, Axle Groups: ${axleGroups.length}`)
          linkedAssets.push({
            vehicleIndex: vehicleIndex + 1, // Convert to 1-based for UI display
            vin,
            gvw,
            axleGroups,
          })
        } catch (error) {
          console.warn(`Failed to read vehicle ${vehicleIndex + 1}:`, error)
        }
      }
    } catch (error) {
      console.warn("Failed to read linked assets - integrator service not available:", error)
    }

    console.log(`CharacteristicManager: Finished reading linked assets. Found ${linkedAssets.length} assets`)
    return linkedAssets
  }

  /**
   * Read only linked assets information for polling purposes
   * This is more efficient than reading all device details
   */
  async readLinkedAssetsOnly(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<LinkedAsset[]> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.INTEGRATOR_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        return this.readLinkedAssets(device)
      },
      "Reading linked assets only",
      onProgress,
      deviceId,
    )
  }

  /**
   * Read only characteristics relevant to CalibrationScreen
   * This reads axle group configuration, names, and calibration weights
   */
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
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        console.log("CharacteristicManager: Starting to read calibration screen data")
        const axleGroups: {
          groupNumber: number
          name: string
          heavyWeight: number
          emptyWeight: number
          isConfigured: boolean
        }[] = []

        // Read calibration data for all 7 possible axle groups
        for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
          console.log(`CharacteristicManager: Processing axle group ${groupNumber} for calibration screen`)
          try {
            // Check if this axle group is configured
            const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
            console.log(`CharacteristicManager: Reading axle group ${groupNumber} config from UUID: ${configUuid}`)
            const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)
            console.log(`CharacteristicManager: Axle group ${groupNumber} config characteristic read result:`, {
              hasValue: !!configChar.value,
              rawValue: configChar.value,
              base64Length: configChar.value?.length || 0
            })

            let sensorBitfield = 0
            if (configChar.value) {
              const bytes = this.decodeBase64ToBytes(configChar.value)
              console.log(`CharacteristicManager: Axle group ${groupNumber} config raw bytes:`, bytes)
              sensorBitfield = this.decodeBase64ToUint8(configChar.value)
              console.log(`CharacteristicManager: Axle group ${groupNumber} sensor bitfield: ${sensorBitfield} (0x${sensorBitfield.toString(16).padStart(2, '0')})`)
            } else {
              console.warn(`CharacteristicManager: Axle group ${groupNumber} config characteristic returned null value`)
            }

            const isConfigured = sensorBitfield !== 0
            console.log(`CharacteristicManager: Axle group ${groupNumber} is configured: ${isConfigured}`)

            // Skip unconfigured axle groups for calibration screen
            if (!isConfigured) {
              console.log(`CharacteristicManager: Skipping axle group ${groupNumber} - not configured for calibration`)
              continue
            }

            // Read axle group name
            const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
            console.log(`CharacteristicManager: Reading axle group ${groupNumber} name from UUID: ${nameUuid}`)
            const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)
            console.log(`CharacteristicManager: Axle group ${groupNumber} name characteristic read result:`, {
              hasValue: !!nameChar.value,
              rawValue: nameChar.value,
              base64Length: nameChar.value?.length || 0
            })

            let axleName = `Axle ${groupNumber}`
            if (nameChar.value) {
              const bytes = this.decodeBase64ToBytes(nameChar.value)
              console.log(`CharacteristicManager: Axle group ${groupNumber} name raw bytes:`, bytes)
              const rawName = this.decodeBase64ToString(nameChar.value).trim()
              console.log(`CharacteristicManager: Axle group ${groupNumber} raw name: "${rawName}" (length: ${rawName.length})`)
              if (rawName && rawName !== "" && !rawName.match(/^(Axle \d+|axle #\d*)$/i)) {
                axleName = rawName
              }
              console.log(`CharacteristicManager: Axle group ${groupNumber} final name: "${axleName}"`)
            } else {
              console.warn(`CharacteristicManager: Axle group ${groupNumber} name characteristic returned null value`)
            }

            // Read heavy calibration weight
            let heavyWeight = 0
            try {
              const heavyCalUuid = BleConstants.getAxleGroupHeavyCalUuid(groupNumber)
              console.log(`CharacteristicManager: Reading axle group ${groupNumber} heavy calibration from UUID: ${heavyCalUuid}`)
              const heavyCalChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, heavyCalUuid)
              console.log(`CharacteristicManager: Axle group ${groupNumber} heavy calibration characteristic read result:`, {
                hasValue: !!heavyCalChar.value,
                rawValue: heavyCalChar.value,
                base64Length: heavyCalChar.value?.length || 0
              })
              if (heavyCalChar.value) {
                const bytes = this.decodeBase64ToBytes(heavyCalChar.value)
                console.log(`CharacteristicManager: Axle group ${groupNumber} heavy calibration raw bytes:`, bytes)
                heavyWeight = this.decode3ByteWeight(heavyCalChar.value)
                console.log(`CharacteristicManager: Axle group ${groupNumber} heavy calibration weight decoded: ${heavyWeight}`)
              } else {
                console.warn(`CharacteristicManager: Axle group ${groupNumber} heavy calibration characteristic returned null value`)
              }
            } catch (error) {
              console.warn(`Failed to read heavy calibration for axle group ${groupNumber}:`, error)
            }

            // Read empty calibration weight
            let emptyWeight = 0
            try {
              const emptyCalUuid = BleConstants.getAxleGroupEmptyCalUuid(groupNumber)
              console.log(`CharacteristicManager: Reading axle group ${groupNumber} empty calibration from UUID: ${emptyCalUuid}`)
              const emptyCalChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, emptyCalUuid)
              console.log(`CharacteristicManager: Axle group ${groupNumber} empty calibration characteristic read result:`, {
                hasValue: !!emptyCalChar.value,
                rawValue: emptyCalChar.value,
                base64Length: emptyCalChar.value?.length || 0
              })
              if (emptyCalChar.value) {
                const bytes = this.decodeBase64ToBytes(emptyCalChar.value)
                console.log(`CharacteristicManager: Axle group ${groupNumber} empty calibration raw bytes:`, bytes)
                emptyWeight = this.decode3ByteWeight(emptyCalChar.value)
                console.log(`CharacteristicManager: Axle group ${groupNumber} empty calibration weight decoded: ${emptyWeight}`)
              } else {
                console.warn(`CharacteristicManager: Axle group ${groupNumber} empty calibration characteristic returned null value`)
              }
            } catch (error) {
              console.warn(`Failed to read empty calibration for axle group ${groupNumber}:`, error)
            }

            console.log(`CharacteristicManager: Adding calibration data for axle group ${groupNumber}: "${axleName}" (heavy: ${heavyWeight}, empty: ${emptyWeight})`)
            axleGroups.push({
              groupNumber,
              name: axleName,
              heavyWeight,
              emptyWeight,
              isConfigured: true,
            })
          } catch (error) {
            console.warn(`Failed to read calibration data for axle group ${groupNumber}:`, error)
          }
        }

        console.log(`CharacteristicManager: Finished reading calibration screen data. Found ${axleGroups.length} configured axle groups`)
        return { axleGroups }
      },
      "Reading calibration screen data",
      onProgress,
      deviceId,
    )
  }

  /**
   * Read only GVW, GCW and axle weights for high-frequency polling
   * This is optimized for fast polling every 1 second
   */
  async readWeightDataOnly(deviceId: string): Promise<{ gvw: number; gcw?: number; axleGroups: AxleGroup[] }> {
    const connectedDevices = await this.connectionManager
      .getBleManager()
      .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
    const device = connectedDevices.find((d) => d.id === deviceId)
    if (!device) {
      throw new Error("Device not found or not connected")
    }

    const weightData = {
      gvw: 0,
      gcw: undefined as number | undefined,
      axleGroups: [] as AxleGroup[],
    }

    try {
      // Read GVW (primary weight display)
      const gvwChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
      )
      if (gvwChar.value) {
        weightData.gvw = this.decode3ByteWeight(gvwChar.value)
      }
    } catch (error) {
      console.warn("Failed to read GVW during weight polling:", error)
    }

    try {
      // Read GCW (combined weight display)  
      const gcwChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.GROSS_COMBINED_WEIGHT_UUID,
      )
      if (gcwChar.value) {
        weightData.gcw = this.decode3ByteWeight(gcwChar.value)
      }
    } catch (error) {
      console.warn("Failed to read GCW during weight polling:", error)
    }

    // Read axle group weights (optimized for fast polling - only weights, not names or other data)
    for (let i = 1; i <= 7; i++) {
      try {
        // Check if this axle group is configured
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)
        
        let sensorBitfield = 0
        if (configChar.value) {
          sensorBitfield = this.decodeBase64ToUint8(configChar.value)
        }

        // Skip unconfigured axle groups
        if (sensorBitfield === 0) {
          continue
        }

        // Read axle group weight
        let weight = 0
        try {
          const weightUuid = BleConstants.getAxleGroupWeightUuid(i)
          const weightChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, weightUuid)
          if (weightChar.value) {
            weight = this.decode3ByteWeight(weightChar.value)
          }
        } catch (error) {
          console.warn(`Failed to read weight for axle group ${i} during polling:`, error)
        }

        // Create minimal axle group object for polling (only essential data)
        const axleGroup: AxleGroup = {
          name: `Axle ${i}`, // Use default name for fast polling
          weight: weight,
          weightQuality: 0, // Skip quality reading for performance
        }

        weightData.axleGroups.push(axleGroup)
      } catch (error) {
        console.warn(`Failed to process axle group ${i} during weight polling:`, error)
      }
    }

    return weightData
  }

  /**
   * Read minimal diagnostics data for lightweight polling (only signal strength, weights, and current ADC values)
   * This is optimized for frequent polling with minimal BLE operations
   */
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
    const connectedDevices = await this.connectionManager
      .getBleManager()
      .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
    const device = connectedDevices.find((d) => d.id === deviceId)
    if (!device) {
      throw new Error("Device not found or not connected")
    }

    const pollingData = {
      signalStrength: device.rssi || deviceRssi, // Use current device RSSI, fallback to passed value
      axleGroups: [] as {
        groupNumber: number;
        weight: number;
        sensors: {
          sensorNumber: number;
          currentAdc: number;
        }[];
      }[],
    }

    // Only read data for configured axle groups (passed from initial diagnostics read)
    for (const axleGroupConfig of configuredAxleGroups) {
      const { groupNumber, enabledSensors } = axleGroupConfig

      try {
        // Read axle group weight only
        let weight = 0
        try {
          const weightUuid = BleConstants.getAxleGroupWeightUuid(groupNumber)
          const weightChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            weightUuid
          )
          if (weightChar.value) {
            weight = this.decode3ByteWeight(weightChar.value)
          }
        } catch (error) {
          console.warn(`Failed to read weight for group ${groupNumber} during minimal polling:`, error)
        }

        // Read current ADC for each enabled sensor only
        const sensors: { sensorNumber: number; currentAdc: number }[] = []
        for (const sensorNumber of enabledSensors) {
          try {
            let currentAdc = 0

            // Read current ADC value only
            try {
              const currentAdcUuid = BleConstants.getCurrentAdcUuid(sensorNumber)
              const currentAdcChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                currentAdcUuid
              )
              if (currentAdcChar.value) {
                currentAdc = this.decode3ByteWeight(currentAdcChar.value)
              }
            } catch (error) {
              console.warn(`Failed to read current ADC for sensor ${sensorNumber} during minimal polling:`, error)
            }

            sensors.push({
              sensorNumber,
              currentAdc,
            })
          } catch (error) {
            console.warn(`Failed to read sensor ${sensorNumber} data during minimal polling:`, error)
          }
        }

        pollingData.axleGroups.push({
          groupNumber,
          weight,
          sensors,
        })
      } catch (error) {
        console.warn(`Failed to read axle group ${groupNumber} data during minimal polling:`, error)
      }
    }

    return pollingData
  }

  /**
   * Read comprehensive diagnostics data for the device
   * This includes device info, axle groups, and sensor diagnostics
   */
  async readDeviceDiagnostics(
    deviceId: string, 
    deviceSerialNumber: string,
    deviceVin: string,
    deviceRssi: number,
    onProgress?: (message: string, attempt: number) => void
  ): Promise<import("../../types/Device").DeviceDiagnostics> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager.getBleManager().connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        console.log("[CharacteristicManager] Reading comprehensive diagnostics data...")

        // Read firmware version
        let firmwareVersion = ""
        try {
          console.log(`[CharacteristicManager] Reading firmware version from UUID: ${BleConstants.FIRMWARE_VERSION_UUID}`)
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID
          )
          console.log("[CharacteristicManager] Firmware version characteristic read result:", {
            hasValue: !!firmwareChar.value,
            rawValue: firmwareChar.value,
            base64Length: firmwareChar.value?.length || 0
          })
          if (firmwareChar.value) {
            const bytes = this.decodeBase64ToBytes(firmwareChar.value)
            console.log("[CharacteristicManager] Firmware version raw bytes:", bytes)
            firmwareVersion = String.fromCharCode(...bytes.filter((b) => b > 0 && b < 127)).trim()
            console.log(`[CharacteristicManager] Firmware version decoded: "${firmwareVersion}"`)
          } else {
            console.warn("[CharacteristicManager] Firmware version characteristic returned null value")
          }
        } catch (error) {
          console.warn("[CharacteristicManager] Failed to read firmware version:", error)
        }

        // Read axle group diagnostics
        const axleGroups: import("../../types/Device").AxleGroupDiagnostics[] = []

        for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
          try {
            console.log(`[CharacteristicManager] Processing axle group ${groupNumber}/7`)
            
            // Read axle group configuration (sensor bitfield)
            const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
            console.log(`[CharacteristicManager] Reading axle group ${groupNumber} config from UUID: ${configUuid}`)
            const configChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              configUuid
            )
            console.log(`[CharacteristicManager] Axle group ${groupNumber} config characteristic read result:`, {
              hasValue: !!configChar.value,
              rawValue: configChar.value,
              base64Length: configChar.value?.length || 0
            })

            let sensorBitfield = 0
            if (configChar.value) {
              const bytes = this.decodeBase64ToBytes(configChar.value)
              console.log(`[CharacteristicManager] Axle group ${groupNumber} config raw bytes:`, bytes)
              if (bytes.length > 0) {
                sensorBitfield = bytes[0]
              }
              console.log(`[CharacteristicManager] Axle group ${groupNumber} sensor bitfield: ${sensorBitfield} (0x${sensorBitfield.toString(16).padStart(2, '0')})`)
            } else {
              console.warn(`[CharacteristicManager] Axle group ${groupNumber} config characteristic returned null value`)
            }

            if (sensorBitfield === 0) {
              console.log(`[CharacteristicManager] Skipping axle group ${groupNumber} - not configured (bitfield = 0)`)
              continue // Skip unconfigured axle groups
            }

            // Read axle group name
            const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
            console.log(`[CharacteristicManager] Reading axle group ${groupNumber} name from UUID: ${nameUuid}`)
            const nameChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID, 
              nameUuid
            )
            console.log(`[CharacteristicManager] Axle group ${groupNumber} name characteristic read result:`, {
              hasValue: !!nameChar.value,
              rawValue: nameChar.value,
              base64Length: nameChar.value?.length || 0
            })

            let axleName = `Axle ${groupNumber}`
            if (nameChar.value) {
              const bytes = this.decodeBase64ToBytes(nameChar.value)
              console.log(`[CharacteristicManager] Axle group ${groupNumber} name raw bytes:`, bytes)
              const rawName = String.fromCharCode(...bytes.filter((b) => b > 0 && b < 127)).trim()
              console.log(`[CharacteristicManager] Axle group ${groupNumber} raw name: "${rawName}" (length: ${rawName.length})`)
              if (rawName && rawName.length > 0) {
                const cleanName = rawName.replace(/\d+$/, "").trim()
                if (cleanName && cleanName !== "axle" && !cleanName.match(/^axle #\d*$/i)) {
                  axleName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
                }
              }
              console.log(`[CharacteristicManager] Axle group ${groupNumber} final name: "${axleName}"`)
            } else {
              console.warn(`[CharacteristicManager] Axle group ${groupNumber} name characteristic returned null value`)
            }

            // Read axle group weight
            let weight = 0
            try {
              const weightUuid = BleConstants.getAxleGroupWeightUuid(groupNumber)
              console.log(`[CharacteristicManager] Reading axle group ${groupNumber} weight from UUID: ${weightUuid}`)
              const weightChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                weightUuid
              )
              console.log(`[CharacteristicManager] Axle group ${groupNumber} weight characteristic read result:`, {
                hasValue: !!weightChar.value,
                rawValue: weightChar.value,
                base64Length: weightChar.value?.length || 0
              })
              if (weightChar.value) {
                const bytes = this.decodeBase64ToBytes(weightChar.value)
                console.log(`[CharacteristicManager] Axle group ${groupNumber} weight raw bytes:`, bytes)
                weight = this.decode3ByteWeight(weightChar.value)
                console.log(`[CharacteristicManager] Axle group ${groupNumber} weight decoded: ${weight}`)
              } else {
                console.warn(`[CharacteristicManager] Axle group ${groupNumber} weight characteristic returned null value`)
              }
            } catch (error) {
              console.warn(`[CharacteristicManager] Failed to read weight for group ${groupNumber}:`, error)
            }

            // Read group-specific calibration ratio and offset
            let ratio = 0
            let offset = 0
            try {
              const ratioUuid = BleConstants.getCalRatioUuid(groupNumber)
              console.log(`[CharacteristicManager] Reading axle group ${groupNumber} ratio from UUID: ${ratioUuid}`)
              const ratioChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                ratioUuid
              )
              console.log(`[CharacteristicManager] Axle group ${groupNumber} ratio characteristic read result:`, {
                hasValue: !!ratioChar.value,
                rawValue: ratioChar.value,
                base64Length: ratioChar.value?.length || 0
              })
              if (ratioChar.value) {
                const bytes = this.decodeBase64ToBytes(ratioChar.value)
                console.log(`[CharacteristicManager] Axle group ${groupNumber} ratio raw bytes:`, bytes)
                ratio = this.decodeCalibrationRatio(ratioChar.value)
                console.log(`[CharacteristicManager] Axle group ${groupNumber} ratio decoded: ${ratio}`)
              } else {
                console.warn(`[CharacteristicManager] Axle group ${groupNumber} ratio characteristic returned null value`)
              }

              const offsetUuid = BleConstants.getCalOffsetUuid(groupNumber)
              console.log(`[CharacteristicManager] Reading axle group ${groupNumber} offset from UUID: ${offsetUuid}`)
              const offsetChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                offsetUuid
              )
              console.log(`[CharacteristicManager] Axle group ${groupNumber} offset characteristic read result:`, {
                hasValue: !!offsetChar.value,
                rawValue: offsetChar.value,
                base64Length: offsetChar.value?.length || 0
              })
              if (offsetChar.value) {
                const bytes = this.decodeBase64ToBytes(offsetChar.value)
                console.log(`[CharacteristicManager] Axle group ${groupNumber} offset raw bytes:`, bytes)
                offset = this.decode4ByteOffset(offsetChar.value)
                console.log(`[CharacteristicManager] Axle group ${groupNumber} offset decoded: ${offset}`)
              } else {
                console.warn(`[CharacteristicManager] Axle group ${groupNumber} offset characteristic returned null value`)
              }
            } catch (error) {
              console.warn(`[CharacteristicManager] Failed to read calibration data for group ${groupNumber}:`, error)
            }

            // Determine enabled sensors from bitfield
            const enabledSensors = []
            if (sensorBitfield & 0x01) enabledSensors.push(1) // Air Sensor #1
            if (sensorBitfield & 0x02) enabledSensors.push(2) // Air Sensor #2
            if (sensorBitfield & 0x04) enabledSensors.push(3) // Air Sensor #3
            if (sensorBitfield & 0x08) enabledSensors.push(4) // Mechanical Sensor #1
            if (sensorBitfield & 0x10) enabledSensors.push(5) // Mechanical Sensor #2
            if (sensorBitfield & 0x20) enabledSensors.push(6) // Mechanical Sensor #3
            if (sensorBitfield & 0x40) enabledSensors.push(7) // Mechanical Sensor #4
            console.log(`[CharacteristicManager] Axle group ${groupNumber} enabled sensors: [${enabledSensors.join(', ')}]`)

            // Read sensor diagnostics for each enabled sensor
            const sensors: import("../../types/Device").SensorDiagnostics[] = []
            console.log(`[CharacteristicManager] Reading diagnostics for ${enabledSensors.length} enabled sensors in group ${groupNumber}`)
            for (const sensorNumber of enabledSensors) {
              try {
                console.log(`[CharacteristicManager] Reading diagnostics for sensor ${sensorNumber} in group ${groupNumber}`)
                const sensorDiag = await this.readSensorDiagnostics(device, sensorNumber, groupNumber)
                sensors.push(sensorDiag)
                console.log(`[CharacteristicManager] Successfully read diagnostics for sensor ${sensorNumber}:`, {
                  currentAdc: sensorDiag.currentAdc,
                  heavyCalWeight: sensorDiag.heavyCalWeight,
                  emptyCalWeight: sensorDiag.emptyCalWeight,
                  heavyAdc: sensorDiag.heavyAdc,
                  emptyAdc: sensorDiag.emptyAdc,
                  ratio: sensorDiag.ratio,
                  offset: sensorDiag.offset
                })
              } catch (error) {
                console.warn(`[CharacteristicManager] Failed to read sensor ${sensorNumber} diagnostics:`, error)
              }
            }

            axleGroups.push({
              groupNumber,
              name: axleName,
              weight,
              ratio,
              offset,
              enabledSensors,
              sensors,
            })

            console.log(`[CharacteristicManager] Loaded diagnostics for group ${groupNumber}: ${axleName} with ${enabledSensors.length} sensors`)
          } catch (error) {
            console.warn(`[CharacteristicManager] Failed to read diagnostics for group ${groupNumber}:`, error)
          }
        }

        const diagnosticsData: import("../../types/Device").DeviceDiagnostics = {
          serialNumber: deviceSerialNumber,
          firmwareVersion,
          signalStrength: deviceRssi,
          vin: deviceVin || "",
          axleGroups,
        }

        console.log(`[CharacteristicManager] Successfully loaded diagnostics for ${axleGroups.length} axle groups`)
        return diagnosticsData
      },
      `read device diagnostics for ${deviceId}`,
      onProgress
    )
  }

  /**
   * Read diagnostics for a specific sensor
   */
  private async readSensorDiagnostics(device: Device, sensorNumber: number, groupNumber: number): Promise<import("../../types/Device").SensorDiagnostics> {
    console.log(`[CharacteristicManager] Starting to read diagnostics for sensor ${sensorNumber} in group ${groupNumber}`)

    // Read current ADC value(sensor-specific)
    let currentAdc = 0
    try {
      const currentAdcUuid = BleConstants.getCurrentAdcUuid(sensorNumber)
      console.log(`[CharacteristicManager] Reading current ADC for sensor ${sensorNumber} from UUID: ${currentAdcUuid}`)
      const currentAdcChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        currentAdcUuid
      )
      console.log(`[CharacteristicManager] Sensor ${sensorNumber} current ADC characteristic read result:`, {
        hasValue: !!currentAdcChar.value,
        rawValue: currentAdcChar.value,
        base64Length: currentAdcChar.value?.length || 0
      })
      if (currentAdcChar.value) {
        const bytes = this.decodeBase64ToBytes(currentAdcChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} current ADC raw bytes:`, bytes)
        currentAdc = this.decode3ByteWeight(currentAdcChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} current ADC decoded: ${currentAdc}`)
      } else {
        console.warn(`[CharacteristicManager] Sensor ${sensorNumber} current ADC characteristic returned null value`)
      }
    } catch (error) {
      console.warn(`[CharacteristicManager] Failed to read current ADC for sensor ${sensorNumber}:`, error)
    }

    // Read heavy calibration weight(group-specific) and ADC(sensor-specific)
    let heavyCalWeight = 0
    let heavyAdc = 0
    try {
      const heavyCalUuid = BleConstants.getAxleGroupHeavyCalUuid(groupNumber)
      console.log(`[CharacteristicManager] Reading heavy calibration weight for sensor ${sensorNumber} from UUID: ${heavyCalUuid}`)
      const heavyCalChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        heavyCalUuid
      )
      console.log(`[CharacteristicManager] Sensor ${sensorNumber} heavy cal weight characteristic read result:`, {
        hasValue: !!heavyCalChar.value,
        rawValue: heavyCalChar.value,
        base64Length: heavyCalChar.value?.length || 0
      })
      if (heavyCalChar.value) {
        const bytes = this.decodeBase64ToBytes(heavyCalChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} heavy cal weight raw bytes:`, bytes)
        heavyCalWeight = this.decode3ByteWeight(heavyCalChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} heavy cal weight decoded: ${heavyCalWeight}`)
      } else {
        console.warn(`[CharacteristicManager] Sensor ${sensorNumber} heavy cal weight characteristic returned null value`)
      }

      const heavyAdcUuid = BleConstants.getHeavyCalAdcUuid(sensorNumber)
      console.log(`[CharacteristicManager] Reading heavy ADC for sensor ${sensorNumber} from UUID: ${heavyAdcUuid}`)
      const heavyAdcChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        heavyAdcUuid
      )
      console.log(`[CharacteristicManager] Sensor ${sensorNumber} heavy ADC characteristic read result:`, {
        hasValue: !!heavyAdcChar.value,
        rawValue: heavyAdcChar.value,
        base64Length: heavyAdcChar.value?.length || 0
      })
      if (heavyAdcChar.value) {
        const bytes = this.decodeBase64ToBytes(heavyAdcChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} heavy ADC raw bytes:`, bytes)
        heavyAdc = this.decode3ByteWeight(heavyAdcChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} heavy ADC decoded: ${heavyAdc}`)
      } else {
        console.warn(`[CharacteristicManager] Sensor ${sensorNumber} heavy ADC characteristic returned null value`)
      }
    } catch (error) {
      console.warn(`[CharacteristicManager] Failed to read heavy calibration for sensor ${sensorNumber}:`, error)
    }

    // Read empty calibration weight(group-specific) and ADC(sensor-specific)
    let emptyCalWeight = 0
    let emptyAdc = 0
    try {
      const emptyCalUuid = BleConstants.getAxleGroupEmptyCalUuid(groupNumber)
      console.log(`[CharacteristicManager] Reading empty calibration weight for sensor ${sensorNumber} from UUID: ${emptyCalUuid}`)
      const emptyCalChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        emptyCalUuid
      )
      console.log(`[CharacteristicManager] Sensor ${sensorNumber} empty cal weight characteristic read result:`, {
        hasValue: !!emptyCalChar.value,
        rawValue: emptyCalChar.value,
        base64Length: emptyCalChar.value?.length || 0
      })
      if (emptyCalChar.value) {
        const bytes = this.decodeBase64ToBytes(emptyCalChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} empty cal weight raw bytes:`, bytes)
        emptyCalWeight = this.decode3ByteWeight(emptyCalChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} empty cal weight decoded: ${emptyCalWeight}`)
      } else {
        console.warn(`[CharacteristicManager] Sensor ${sensorNumber} empty cal weight characteristic returned null value`)
      }

      const emptyAdcUuid = BleConstants.getEmptyCalAdcUuid(sensorNumber)
      console.log(`[CharacteristicManager] Reading empty ADC for sensor ${sensorNumber} from UUID: ${emptyAdcUuid}`)
      const emptyAdcChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        emptyAdcUuid
      )
      console.log(`[CharacteristicManager] Sensor ${sensorNumber} empty ADC characteristic read result:`, {
        hasValue: !!emptyAdcChar.value,
        rawValue: emptyAdcChar.value,
        base64Length: emptyAdcChar.value?.length || 0
      })
      if (emptyAdcChar.value) {
        const bytes = this.decodeBase64ToBytes(emptyAdcChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} empty ADC raw bytes:`, bytes)
        emptyAdc = this.decode3ByteWeight(emptyAdcChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} empty ADC decoded: ${emptyAdc}`)
      } else {
        console.warn(`[CharacteristicManager] Sensor ${sensorNumber} empty ADC characteristic returned null value`)
      }
    } catch (error) {
      console.warn(`[CharacteristicManager] Failed to read empty calibration for sensor ${sensorNumber}:`, error)
    }

    // Read calibration offset (ratio is now group-specific, not sensor-specific)
    let offset = 0
    try {
      const offsetUuid = BleConstants.getCalOffsetUuid(sensorNumber)
      console.log(`[CharacteristicManager] Reading calibration offset for sensor ${sensorNumber} from UUID: ${offsetUuid}`)
      const offsetChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        offsetUuid
      )
      console.log(`[CharacteristicManager] Sensor ${sensorNumber} calibration offset characteristic read result:`, {
        hasValue: !!offsetChar.value,
        rawValue: offsetChar.value,
        base64Length: offsetChar.value?.length || 0
      })
      if (offsetChar.value) {
        const bytes = this.decodeBase64ToBytes(offsetChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} calibration offset raw bytes:`, bytes)
        offset = this.decode4ByteOffset(offsetChar.value)
        console.log(`[CharacteristicManager] Sensor ${sensorNumber} calibration offset decoded: ${offset}`)
      } else {
        console.warn(`[CharacteristicManager] Sensor ${sensorNumber} calibration offset characteristic returned null value`)
      }
    } catch (error) {
      console.warn(`[CharacteristicManager] Failed to read calibration data for sensor ${sensorNumber}:`, error)
    }

    return {
      sensorNumber,
      currentAdc,
      heavyCalWeight,
      emptyCalWeight,
      heavyAdc,
      emptyAdc,
      ratio: 0, // Ratio is now group-specific, not sensor-specific
      offset,
    }
  }

  /**
   * Reads only the characteristics needed for the System Info screen
   * This includes: firmware version, VIN, scale status (for weight broadcast), and axle group configurations
   */
  async readSystemInfoData(
    deviceId: string,
    onProgress?: (message: string, attempt: number) => void,
  ): Promise<{
    firmwareVersion?: string
    vin?: string
    weightBroadcast?: boolean
    isFskEnabled?: boolean
    axleGroupConfigs: Array<{
      groupNumber: number
      name: string
      sensorBitfield: number
    }>
  }> {
    return this.connectionManager.retryOperation(
      async () => {
        const connectedDevices = await this.connectionManager
          .getBleManager()
          .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
        const device = connectedDevices.find((d) => d.id === deviceId)
        if (!device) {
          throw new Error("Device not found or not connected")
        }

        const systemInfo: {
          firmwareVersion?: string
          vin?: string
          weightBroadcast?: boolean
          isFskEnabled?: boolean
          axleGroupConfigs: Array<{
            groupNumber: number
            name: string
            sensorBitfield: number
          }>
        } = {
          axleGroupConfigs: [],
        }

        // Read firmware version
        try {
          console.log(`readSystemInfoData: Reading firmware version from UUID: ${BleConstants.FIRMWARE_VERSION_UUID}`)
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          )
          if (firmwareChar.value) {
            systemInfo.firmwareVersion = this.decodeBase64ToString(firmwareChar.value)
            console.log(`readSystemInfoData: Decoded firmware version: "${systemInfo.firmwareVersion}"`)
          }
        } catch (error) {
          console.warn("Failed to read firmware version:", error)
        }

        // Read VIN
        try {
          console.log(`readSystemInfoData: Reading VIN from UUID: ${BleConstants.VIN_UUID}`)
          const vinChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          )
          if (vinChar.value) {
            systemInfo.vin = this.decodeBase64ToString(vinChar.value).trim()
            console.log(`readSystemInfoData: Decoded VIN: "${systemInfo.vin}"`)
          }
        } catch (error) {
          console.warn("Failed to read VIN:", error)
        }

        // Read scale status (needed for weight broadcast status)
        try {
          console.log(`readSystemInfoData: Reading scale status from UUID: ${BleConstants.SCALE_STATUS_UUID}`)
          const statusChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          )
          if (statusChar.value) {
            const scaleStatus = this.decodeBase64ToUint8(statusChar.value)
            systemInfo.weightBroadcast = (scaleStatus & 0x08) !== 0
            systemInfo.isFskEnabled = (scaleStatus & 0x20) !== 0
            console.log(`readSystemInfoData: Decoded scale status: ${scaleStatus} (weightBroadcast: ${systemInfo.weightBroadcast}, isFskEnabled: ${systemInfo.isFskEnabled})`)
          }
        } catch (error) {
          console.warn("Failed to read scale status:", error)
        }

        // Read axle group configurations (needed for sensor configuration display)
        console.log("readSystemInfoData: Reading axle group configurations")
        for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
          try {
            const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
            const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)

            let sensorBitfield = 0
            if (configChar.value) {
              sensorBitfield = this.decodeBase64ToUint8(configChar.value)
            }

            if (sensorBitfield === 0) {
              continue
            }

            const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
            const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)

            let name = `Axle ${groupNumber}`
            if (nameChar.value) {
              const rawName = this.decodeBase64ToString(nameChar.value).trim()
              if (rawName && rawName.length > 0) {
                name = rawName
              }
            }

            systemInfo.axleGroupConfigs.push({
              groupNumber,
              name,
              sensorBitfield,
            })

            console.log(`readSystemInfoData: Read config for group ${groupNumber}: ${name} (bitfield: 0x${sensorBitfield.toString(16).padStart(2, "0")})`)
          } catch (error) {
            console.warn(`Failed to read axle group config for group ${groupNumber}:`, error)
          }
        }

        console.log(`readSystemInfoData: Read ${systemInfo.axleGroupConfigs.length} axle group configurations`)
        return systemInfo
      },
      `Reading system info data`,
      onProgress,
      deviceId,
    )
  }
}