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
      return (bytes[0] << 8) | bytes[1]
    } else if (bytes.length === 1) {
      return bytes[0]
    }
    return 0
  }

  private decodeCalibrationRatio(base64: string): number {
    try {
      const ratioString = this.decodeBase64ToString(base64).trim()
      if (!ratioString || ratioString.length === 0) {
        return 0
      }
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
        return new DataView(new Uint8Array(bytes).buffer).getInt32(0, true)
      }
      return 0
    } catch (error) {
      console.error("Decode 4-byte offset error:", error)
      return 0
    }
  }

  private serialNumberToBcd(serialNumber: string): number[] {
    const numericSerial = serialNumber.replace(/\D/g, "")
    const paddedSerial = numericSerial.padStart(8, "0")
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

        const bcdBytes = this.serialNumberToBcd(serialNumber)
        const linkedUuid = BleConstants.getLinkedDeviceUuid(slot)

        await device.writeCharacteristicWithResponseForService(
          BleConstants.IWEIGH_SERVICE_UUID,
          linkedUuid,
          btoa(String.fromCharCode(...bcdBytes)),
        )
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

        const zeroBytes = [0, 0, 0, 0]
        const linkedUuid = BleConstants.getLinkedDeviceUuid(slot)

        await device.writeCharacteristicWithResponseForService(
          BleConstants.IWEIGH_SERVICE_UUID,
          linkedUuid,
          btoa(String.fromCharCode(...zeroBytes)),
        )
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

        try {
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          )
          if (firmwareChar.value) {
            details.firmwareVersion = this.decodeBase64ToString(firmwareChar.value)
          }
        } catch (error) {}

        try {
          const vinChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          )
          if (vinChar.value) {
            details.vin = this.decodeBase64ToString(vinChar.value).trim()
          }
        } catch (error) {}

        try {
          const gvwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
          )
          if (gvwChar.value) {
            details.gvw = this.decode3ByteWeight(gvwChar.value)
          }
        } catch (error) {}

        try {
          const gcwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_COMBINED_WEIGHT_UUID,
          )
          if (gcwChar.value) {
            details.gcw = this.decode3ByteWeight(gcwChar.value)
          }
        } catch (error) {}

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
        } catch (error) {}

        try {
          const seqChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SEQUENCE_NUMBER_UUID,
          )
          if (seqChar.value) {
            details.sequenceNumber = this.decodeBase64ToUint8(seqChar.value)
          }
        } catch (error) {}

        details.axleGroups = await this.readAxleGroups(device)
        const maxLinkedDevices = 5
        details.linkedDevices = await this.readLinkedDevices(device, maxLinkedDevices)

        if (details.isFskEnabled) {
          try {
            const fskConnectedChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.FSK_CURRENTLY_CONNECTED_UUID,
            )
            if (fskConnectedChar.value) {
              details.fskCurrentlyConnected = this.decodeBase64ToUint8(fskConnectedChar.value)
            }
          } catch (error) {}

          try {
            const datastreamEnabledChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.DATASTREAM_ENABLED_UUID,
            )
            if (datastreamEnabledChar.value) {
              details.datastreamEnabled = this.decodeBase64ToUint8(datastreamEnabledChar.value) === 1
            }
          } catch (error) {}

          try {
            const datastreamModeChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.DATASTREAM_MODE_UUID,
            )
            if (datastreamModeChar.value) {
              details.datastreamMode = this.decodeBase64ToUint8(datastreamModeChar.value)
            }
          } catch (error) {}

          try {
            const weightUnitsChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.WEIGHT_UNITS_UUID,
            )
            if (weightUnitsChar.value) {
              details.weightUnits = this.decodeBase64ToUint8(weightUnitsChar.value) === 1 ? "kg" : "lb"
            }
          } catch (error) {}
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

        try {
          const fskEnabledChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FSK_ENABLED_UUID,
          )
          if (fskEnabledChar.value) {
            settings.fskEnabled = this.decodeBase64ToUint8(fskEnabledChar.value) === 1
          }
        } catch (error) {}

        try {
          const fskConnectedChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FSK_CURRENTLY_CONNECTED_UUID,
          )
          if (fskConnectedChar.value) {
            settings.fskCurrentlyConnected = this.decodeBase64ToUint8(fskConnectedChar.value)
          }
        } catch (error) {}

        try {
          const datastreamEnabledChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.DATASTREAM_ENABLED_UUID,
          )
          if (datastreamEnabledChar.value) {
            settings.datastreamEnabled = this.decodeBase64ToUint8(datastreamEnabledChar.value) === 1
          }
        } catch (error) {}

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
        } catch (error) {}

        try {
          const weightUnitsChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.WEIGHT_UNITS_UUID,
          )
          if (weightUnitsChar.value) {
            settings.weightUnits = this.decodeBase64ToUint8(weightUnitsChar.value) === 1 ? "kg" : "lb"
          }
        } catch (error) {}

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
              ranks.push(rank & 0x1f)
            } else {
              ranks.push(0)
            }
          } catch (error) {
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

    for (let i = 1; i <= 7; i++) {
      try {
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)

        if (configChar.value) {
          const configBitfield = this.decodeBase64ToUint8(configChar.value)
          if (configBitfield === 0) {
            continue
          }
        }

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

            try {
              const rankUuid = BleConstants.getFskRankUuid(i)
              const rankChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, rankUuid)
              if (rankChar.value) {
                const rank = this.decodeBase64ToUint8(rankChar.value)
                axleGroup.fskRank = rank & 0x1f
              }
            } catch (error) {}

            axleGroups.push(axleGroup)
          }
        }
      } catch (error) {}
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
      } catch (error) {}
    }

    return linkedDevices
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

        try {
          const gvwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
          )
          if (gvwChar.value) {
            data.gvw = this.decode3ByteWeight(gvwChar.value)
          }
        } catch (error) {}

        try {
          const gcwChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.GROSS_COMBINED_WEIGHT_UUID,
          )
          if (gcwChar.value) {
            data.gcw = this.decode3ByteWeight(gcwChar.value)
          }
        } catch (error) {}

        try {
          const serialChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SERIAL_NUMBER_UUID,
          )
          if (serialChar.value) {
            const decodedString = this.decodeBase64ToString(serialChar.value).trim()
            const decodedHex = this.decodeBase64ToHex(serialChar.value)
            const isReadableString = /^[A-Za-z0-9\-_]+$/.test(decodedString) && decodedString.length > 0
            data.serialNumber = isReadableString ? decodedString : decodedHex
          }
        } catch (error) {}

        try {
          const nameChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FRIENDLY_NAME_UUID,
          )
          if (nameChar.value) {
            data.friendlyName = this.decodeBase64ToString(nameChar.value).trim()
          }
        } catch (error) {}

        try {
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          )
          if (firmwareChar.value) {
            data.firmwareVersion = this.decodeBase64ToString(firmwareChar.value).trim()
          }
        } catch (error) {}

        try {
          const vinChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          )
          if (vinChar.value) {
            data.vin = this.decodeBase64ToString(vinChar.value).trim()
          }
        } catch (error) {}

        try {
          const scaleTypeChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_TYPE_UUID,
          )
          if (scaleTypeChar.value) {
            const typeValue = this.decodeBase64ToUint8(scaleTypeChar.value)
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
          }
        } catch (error) {}

        try {
          const statusChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          )
          if (statusChar.value) {
            data.scaleStatus = this.decodeBase64ToUint8(statusChar.value)
            data.weightBroadcast = (data.scaleStatus & 0x08) !== 0
          }
        } catch (error) {}

        try {
          const seqChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SEQUENCE_NUMBER_UUID,
          )
          if (seqChar.value) {
            data.sequenceNumber = this.decodeBase64ToUint8(seqChar.value)
          }
        } catch (error) {}

        data.axleGroups = await this.readAxleGroupsForDeviceDetails(device)

        try {
          data.linkedAssets = await this.readLinkedAssets(device)
        } catch (error) {
          data.linkedAssets = []
        }

        return data
      },
      "Reading device details screen data",
      onProgress,
      deviceId,
    )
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

        try {
          const friendlyNameChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FRIENDLY_NAME_UUID,
          )
          if (friendlyNameChar.value) {
            settings.assetId = this.decodeBase64ToString(friendlyNameChar.value).trim()
          }
        } catch (error) {}

        try {
          const weightBroadcastChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.WEIGHT_BROADCAST_UUID,
          )
          if (weightBroadcastChar.value) {
            settings.weightBroadcast = this.decodeBase64ToUint8(weightBroadcastChar.value) === 1
          }
        } catch (error) {}

        try {
          const baudrateChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.J1939_BAUDRATE_UUID,
          )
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
          }
        } catch (error) {}

        let deviceSupportsFsk = supportsFsk
        if (deviceSupportsFsk === undefined) {
          try {
            const statusChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.SCALE_STATUS_UUID,
            )
            if (statusChar.value) {
              const scaleStatus = this.decodeBase64ToUint8(statusChar.value)
              deviceSupportsFsk = (scaleStatus & 0x20) !== 0
            } else {
              deviceSupportsFsk = false
            }
          } catch (error) {
            deviceSupportsFsk = false
          }
        }

        if (deviceSupportsFsk) {
          try {
            const fskEnabledChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              BleConstants.FSK_ENABLED_UUID,
            )
            if (fskEnabledChar.value) {
              settings.fskEnabled = this.decodeBase64ToUint8(fskEnabledChar.value) === 1
            } else {
              settings.fskEnabled = false
            }
          } catch (error) {
            settings.fskEnabled = false
          }

          if (settings.fskEnabled) {
            try {
              const datastreamEnabledChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                BleConstants.DATASTREAM_ENABLED_UUID,
              )
              if (datastreamEnabledChar.value) {
                settings.datastreamEnabled = this.decodeBase64ToUint8(datastreamEnabledChar.value) === 1
              }
            } catch (error) {}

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
            } catch (error) {}
          }
        }

        return settings
      },
      "Reading settings screen data",
      onProgress,
      deviceId,
    )
  }

  private async readAxleGroupsForDeviceDetails(device: Device): Promise<AxleGroup[]> {
    const axleGroups: AxleGroup[] = []

    for (let i = 1; i <= 7; i++) {
      try {
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)

        let sensorBitfield = 0
        if (configChar.value) {
          sensorBitfield = this.decodeBase64ToUint8(configChar.value)
        }

        if (sensorBitfield === 0) {
          continue
        }

        const nameUuid = BleConstants.getAxleGroupNameUuid(i)
        const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)

        let axleName = `Axle ${i}`
        if (nameChar.value) {
          const rawName = this.decodeBase64ToString(nameChar.value).trim()
          if (rawName && rawName !== "" && !rawName.match(/^(Axle \d+|axle #\d*)$/i)) {
            axleName = rawName
          }
        }

        let weight = 0
        try {
          const weightUuid = BleConstants.getAxleGroupWeightUuid(i)
          const weightChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, weightUuid)
          if (weightChar.value) {
            weight = this.decode3ByteWeight(weightChar.value)
          }
        } catch (error) {}

        let weightQuality = 0
        try {
          const qualityUuid = BleConstants.getAxleGroupQualityUuid(i)
          const qualityChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, qualityUuid)
          if (qualityChar.value) {
            weightQuality = this.decodeBase64ToUint8(qualityChar.value)
          }
        } catch (error) {}

        const axleGroup: AxleGroup = {
          name: axleName,
          weight: weight,
          weightQuality: weightQuality,
        }

        try {
          const rankUuid = BleConstants.getFskRankUuid(i)
          const rankChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, rankUuid)
          if (rankChar.value) {
            const rank = this.decodeBase64ToUint8(rankChar.value)
            axleGroup.fskRank = rank & 0x1f
          }
        } catch (error) {}

        axleGroups.push(axleGroup)
      } catch (error) {}
    }

    return axleGroups
  }

  private async readLinkedAssets(device: Device): Promise<LinkedAsset[]> {
    const linkedAssets: LinkedAsset[] = []

    try {
      const vehicleCountChar = await device.readCharacteristicForService(
        BleConstants.INTEGRATOR_SERVICE_UUID,
        BleConstants.INTEGRATOR_VEHICLE_COUNT_UUID,
      )

      let vehicleCount = 0
      if (vehicleCountChar.value) {
        vehicleCount = this.decodeBase64ToUint8(vehicleCountChar.value)
      } else {
        return linkedAssets
      }

      for (let vehicleIndex = 1; vehicleIndex <= vehicleCount; vehicleIndex++) {
        try {
          const vehicleSelectBase64 = btoa(String.fromCharCode(vehicleIndex))
          await device.writeCharacteristicWithResponseForService(
            BleConstants.INTEGRATOR_SERVICE_UUID,
            BleConstants.INTEGRATOR_VEHICLE_NUMBER_UUID,
            vehicleSelectBase64
          )

          let vin: string | undefined
          try {
            const vinChar = await device.readCharacteristicForService(
              BleConstants.INTEGRATOR_SERVICE_UUID,
              BleConstants.INTEGRATOR_VIN_UUID,
            )
            if (vinChar.value) {
              vin = this.decodeBase64ToString(vinChar.value).trim()
            }
          } catch (error) {}

          let gvw = 0
          try {
            const gvwChar = await device.readCharacteristicForService(
              BleConstants.INTEGRATOR_SERVICE_UUID,
              BleConstants.INTEGRATOR_GROSS_VEHICLE_WEIGHT_UUID,
            )
            if (gvwChar.value) {
              gvw = this.decode3ByteWeight(gvwChar.value)
            }
          } catch (error) {}

          let axleGroupCount = 0
          try {
            const axleGroupCountChar = await device.readCharacteristicForService(
              BleConstants.INTEGRATOR_SERVICE_UUID,
              BleConstants.INTEGRATOR_AXLE_GROUP_COUNT_UUID,
            )
            if (axleGroupCountChar.value) {
              axleGroupCount = this.decodeBase64ToUint8(axleGroupCountChar.value)
            }
          } catch (error) {}

          const axleGroups: import("../../types/Device").AxleGroup[] = []
          for (let ag = 0; ag < axleGroupCount; ag++) {
            try {
              const axleSelectBase64 = btoa(String.fromCharCode(ag))
              await device.writeCharacteristicWithResponseForService(
                BleConstants.INTEGRATOR_SERVICE_UUID,
                BleConstants.INTEGRATOR_AXLE_GROUP_NUMBER_UUID,
                axleSelectBase64
              )

              let name = `Axle ${ag + 1}`
              try {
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
                }
              } catch (error) {}

              let weight = 0
              try {
                const weightChar = await device.readCharacteristicForService(
                  BleConstants.INTEGRATOR_SERVICE_UUID,
                  BleConstants.INTEGRATOR_CURRENT_WEIGHT_UUID,
                )
                if (weightChar?.value) {
                  weight = this.decode3ByteWeight(weightChar.value)
                }
              } catch (error) {}

              axleGroups.push({
                name,
                weight,
                weightQuality: 0,
              })
            } catch (error) {}
          }

          linkedAssets.push({
            vehicleIndex: vehicleIndex + 1,
            vin,
            gvw,
            axleGroups,
          })
        } catch (error) {}
      }
    } catch (error) {}

    return linkedAssets
  }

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

        const axleGroups: {
          groupNumber: number
          name: string
          heavyWeight: number
          emptyWeight: number
          isConfigured: boolean
        }[] = []

        for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
          try {
            const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
            const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)

            let sensorBitfield = 0
            if (configChar.value) {
              sensorBitfield = this.decodeBase64ToUint8(configChar.value)
            }

            const isConfigured = sensorBitfield !== 0

            if (!isConfigured) {
              continue
            }

            const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
            const nameChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, nameUuid)

            let axleName = `Axle ${groupNumber}`
            if (nameChar.value) {
              const rawName = this.decodeBase64ToString(nameChar.value).trim()
              if (rawName && rawName !== "" && !rawName.match(/^(Axle \d+|axle #\d*)$/i)) {
                axleName = rawName
              }
            }

            let heavyWeight = 0
            try {
              const heavyCalUuid = BleConstants.getAxleGroupHeavyCalUuid(groupNumber)
              const heavyCalChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, heavyCalUuid)
              if (heavyCalChar.value) {
                heavyWeight = this.decode3ByteWeight(heavyCalChar.value)
              }
            } catch (error) {}

            let emptyWeight = 0
            try {
              const emptyCalUuid = BleConstants.getAxleGroupEmptyCalUuid(groupNumber)
              const emptyCalChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, emptyCalUuid)
              if (emptyCalChar.value) {
                emptyWeight = this.decode3ByteWeight(emptyCalChar.value)
              }
            } catch (error) {}

            axleGroups.push({
              groupNumber,
              name: axleName,
              heavyWeight,
              emptyWeight,
              isConfigured: true,
            })
          } catch (error) {}
        }

        return { axleGroups }
      },
      "Reading calibration screen data",
      onProgress,
      deviceId,
    )
  }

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
      const gvwChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.GROSS_VEHICLE_WEIGHT_UUID,
      )
      if (gvwChar.value) {
        weightData.gvw = this.decode3ByteWeight(gvwChar.value)
      }
    } catch (error) {}

    try {
      const gcwChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.GROSS_COMBINED_WEIGHT_UUID,
      )
      if (gcwChar.value) {
        weightData.gcw = this.decode3ByteWeight(gcwChar.value)
      }
    } catch (error) {}

    for (let i = 1; i <= 7; i++) {
      try {
        const configUuid = BleConstants.getAxleGroupConfigUuid(i)
        const configChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, configUuid)
        
        let sensorBitfield = 0
        if (configChar.value) {
          sensorBitfield = this.decodeBase64ToUint8(configChar.value)
        }

        if (sensorBitfield === 0) {
          continue
        }

        let weight = 0
        try {
          const weightUuid = BleConstants.getAxleGroupWeightUuid(i)
          const weightChar = await device.readCharacteristicForService(BleConstants.IWEIGH_SERVICE_UUID, weightUuid)
          if (weightChar.value) {
            weight = this.decode3ByteWeight(weightChar.value)
          }
        } catch (error) {}

        const axleGroup: AxleGroup = {
          name: `Axle ${i}`,
          weight: weight,
          weightQuality: 0,
        }

        weightData.axleGroups.push(axleGroup)
      } catch (error) {}
    }

    return weightData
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
    const connectedDevices = await this.connectionManager
      .getBleManager()
      .connectedDevices([BleConstants.IWEIGH_SERVICE_UUID])
    const device = connectedDevices.find((d) => d.id === deviceId)
    if (!device) {
      throw new Error("Device not found or not connected")
    }

    const pollingData = {
      signalStrength: device.rssi || deviceRssi,
      axleGroups: [] as {
        groupNumber: number;
        weight: number;
        sensors: {
          sensorNumber: number;
          currentAdc: number;
        }[];
      }[],
    }

    for (const axleGroupConfig of configuredAxleGroups) {
      const { groupNumber, enabledSensors } = axleGroupConfig

      try {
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
        } catch (error) {}

        const sensors: { sensorNumber: number; currentAdc: number }[] = []
        for (const sensorNumber of enabledSensors) {
          try {
            let currentAdc = 0
            try {
              const currentAdcUuid = BleConstants.getCurrentAdcUuid(sensorNumber)
              const currentAdcChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                currentAdcUuid
              )
              if (currentAdcChar.value) {
                currentAdc = this.decode3ByteWeight(currentAdcChar.value)
              }
            } catch (error) {}

            sensors.push({
              sensorNumber,
              currentAdc,
            })
          } catch (error) {}
        }

        pollingData.axleGroups.push({
          groupNumber,
          weight,
          sensors,
        })
      } catch (error) {}
    }

    return pollingData
  }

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

        let firmwareVersion = ""
        try {
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID
          )
          if (firmwareChar.value) {
            const bytes = this.decodeBase64ToBytes(firmwareChar.value)
            firmwareVersion = String.fromCharCode(...bytes.filter((b) => b > 0 && b < 127)).trim()
          }
        } catch (error) {}

        const axleGroups: import("../../types/Device").AxleGroupDiagnostics[] = []

        for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
          try {
            const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
            const configChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID,
              configUuid
            )

            let sensorBitfield = 0
            if (configChar.value) {
              const bytes = this.decodeBase64ToBytes(configChar.value)
              if (bytes.length > 0) {
                sensorBitfield = bytes[0]
              }
            }

            if (sensorBitfield === 0) {
              continue
            }

            const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
            const nameChar = await device.readCharacteristicForService(
              BleConstants.IWEIGH_SERVICE_UUID, 
              nameUuid
            )

            let axleName = `Axle ${groupNumber}`
            if (nameChar.value) {
              const bytes = this.decodeBase64ToBytes(nameChar.value)
              const rawName = String.fromCharCode(...bytes.filter((b) => b > 0 && b < 127)).trim()
              if (rawName && rawName.length > 0) {
                const cleanName = rawName.replace(/\d+$/, "").trim()
                if (cleanName && cleanName !== "axle" && !cleanName.match(/^axle #\d*$/i)) {
                  axleName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
                }
              }
            }

            let weight = 0
            try {
              const weightUuid = BleConstants.getAxleGroupWeightUuid(groupNumber)
              const weightChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                weightUuid
              )
              if (weightChar.value) {
                const bytes = this.decodeBase64ToBytes(weightChar.value)
                weight = this.decode3ByteWeight(weightChar.value)
              }
            } catch (error) {}

            let ratio = 0
            let offset = 0
            try {
              const ratioUuid = BleConstants.getCalRatioUuid(groupNumber)
              const ratioChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                ratioUuid
              )
              if (ratioChar.value) {
                ratio = this.decodeCalibrationRatio(ratioChar.value)
              }

              const offsetUuid = BleConstants.getCalOffsetUuid(groupNumber)
              const offsetChar = await device.readCharacteristicForService(
                BleConstants.IWEIGH_SERVICE_UUID,
                offsetUuid
              )
              if (offsetChar.value) {
                offset = this.decode4ByteOffset(offsetChar.value)
              }
            } catch (error) {}

            const enabledSensors = []
            if (sensorBitfield & 0x01) enabledSensors.push(1)
            if (sensorBitfield & 0x02) enabledSensors.push(2)
            if (sensorBitfield & 0x04) enabledSensors.push(3)
            if (sensorBitfield & 0x08) enabledSensors.push(4)
            if (sensorBitfield & 0x10) enabledSensors.push(5)
            if (sensorBitfield & 0x20) enabledSensors.push(6)
            if (sensorBitfield & 0x40) enabledSensors.push(7)

            const sensors: import("../../types/Device").SensorDiagnostics[] = []
            for (const sensorNumber of enabledSensors) {
              try {
                const sensorDiag = await this.readSensorDiagnostics(device, sensorNumber, groupNumber)
                sensors.push(sensorDiag)
              } catch (error) {}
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
          } catch (error) {}
        }

        const diagnosticsData: import("../../types/Device").DeviceDiagnostics = {
          serialNumber: deviceSerialNumber,
          firmwareVersion,
          signalStrength: deviceRssi,
          vin: deviceVin || "",
          axleGroups,
        }

        return diagnosticsData
      },
      `read device diagnostics for ${deviceId}`,
      onProgress
    )
  }

  private async readSensorDiagnostics(device: Device, sensorNumber: number, groupNumber: number): Promise<import("../../types/Device").SensorDiagnostics> {
    let currentAdc = 0
    try {
      const currentAdcUuid = BleConstants.getCurrentAdcUuid(sensorNumber)
      const currentAdcChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        currentAdcUuid
      )
      if (currentAdcChar.value) {
        currentAdc = this.decode3ByteWeight(currentAdcChar.value)
      }
    } catch (error) {}

    let heavyCalWeight = 0
    let heavyAdc = 0
    try {
      const heavyCalUuid = BleConstants.getAxleGroupHeavyCalUuid(groupNumber)
      const heavyCalChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        heavyCalUuid
      )
      if (heavyCalChar.value) {
        heavyCalWeight = this.decode3ByteWeight(heavyCalChar.value)
      }

      const heavyAdcUuid = BleConstants.getHeavyCalAdcUuid(sensorNumber)
      const heavyAdcChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        heavyAdcUuid
      )
      if (heavyAdcChar.value) {
        heavyAdc = this.decode3ByteWeight(heavyAdcChar.value)
      }
    } catch (error) {}

    let emptyCalWeight = 0
    let emptyAdc = 0
    try {
      const emptyCalUuid = BleConstants.getAxleGroupEmptyCalUuid(groupNumber)
      const emptyCalChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        emptyCalUuid
      )
      if (emptyCalChar.value) {
        emptyCalWeight = this.decode3ByteWeight(emptyCalChar.value)
      }

      const emptyAdcUuid = BleConstants.getEmptyCalAdcUuid(sensorNumber)
      const emptyAdcChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        emptyAdcUuid
      )
      if (emptyAdcChar.value) {
        emptyAdc = this.decode3ByteWeight(emptyAdcChar.value)
      }
    } catch (error) {}

    let offset = 0
    try {
      const offsetUuid = BleConstants.getCalOffsetUuid(sensorNumber)
      const offsetChar = await device.readCharacteristicForService(
        BleConstants.IWEIGH_SERVICE_UUID,
        offsetUuid
      )
      if (offsetChar.value) {
        offset = this.decode4ByteOffset(offsetChar.value)
      }
    } catch (error) {}

    return {
      sensorNumber,
      currentAdc,
      heavyCalWeight,
      emptyCalWeight,
      heavyAdc,
      emptyAdc,
      ratio: 0,
      offset,
    }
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
        } = {
          axleGroupConfigs: [],
        }

        try {
          const firmwareChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FIRMWARE_VERSION_UUID,
          )
          if (firmwareChar.value) {
            systemInfo.firmwareVersion = this.decodeBase64ToString(firmwareChar.value)
          }
        } catch (error) {}

        try {
          const vinChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.VIN_UUID,
          )
          if (vinChar.value) {
            systemInfo.vin = this.decodeBase64ToString(vinChar.value).trim()
          }
        } catch (error) {}

        try {
          const statusChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_STATUS_UUID,
          )
          if (statusChar.value) {
            const scaleStatus = this.decodeBase64ToUint8(statusChar.value)
            systemInfo.weightBroadcast = (scaleStatus & 0x08) !== 0
            systemInfo.isFskEnabled = (scaleStatus & 0x20) !== 0
          }
        } catch (error) {}

        try {
          const friendlyNameChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FRIENDLY_NAME_UUID,
          )
          if (friendlyNameChar.value) {
            systemInfo.friendlyName = this.decodeBase64ToString(friendlyNameChar.value).trim()
          }
        } catch (error) {}

        try {
          const scaleTypeChar = await device.readCharacteristicForService(
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.SCALE_TYPE_UUID,
          )
          if (scaleTypeChar.value) {
            const typeValue = this.decodeBase64ToUint8(scaleTypeChar.value)
            switch (typeValue) {
              case 0:
                systemInfo.scaleType = "truck"
                break
              case 1:
                systemInfo.scaleType = "trailer"
                break
              case 2:
                systemInfo.scaleType = "tractor"
                break
              default:
                systemInfo.scaleType = "iWeigh"
            }
          }
        } catch (error) {}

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
          } catch (error) {}
        }

        systemInfo.isConfigured = systemInfo.axleGroupConfigs.length > 0

        return systemInfo
      },
      `Reading system info data`,
      onProgress,
      deviceId,
    )
  }
}
