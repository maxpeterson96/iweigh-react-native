/* eslint-disable no-bitwise */
// Consolidate all utility-related interfaces here
export interface AdvertisementData {
  serialNumber: string;
  isConfigured: boolean;
  gvw: number;
  gcw: number;
  scaleStatus: number;
  sequenceNumber: number;
  uptime: number;
  vin: string;
  axleGroups: Array<{
    name: string;
    weight: number;
    weightQuality: number;
    fskRank?: number;
  }>;
  friendlyName?: string;
  scaleType?: string;
  dataFormat?: number;
  isFskEnabled?: boolean;
  fskCurrentlyConnected?: number;
  trailerConnected?: boolean;
  linkedDevices?: string[];
  disconnectedTime?: number;
  supportsFsk?: boolean;
  deviceType?: "iWeigh" | "QuickWeigh";
  // FSK-specific fields
  fskLinkedVehicles?: Array<{
    serialNumber: string;
    rank: string;
    weights: Array<{ name: string; weight: number; rank: number }>;
    isGhost: boolean;
  }>;
  packetPriority?: number;
}

export class AdvertisementParser {
  static parseManufacturerData(base64Data: string): AdvertisementData | null {
    try {
      const bytes = this.decodeBase64ToBytes(base64Data)

      if (bytes.length < 3) {
        return null
      }

      // Find manufacturer data start (look for 0xFF marker)
      let dataStart = 0
      for (let i = 0; i < bytes.length - 2; i++) {
        if (bytes[i] === 0xff) {
          dataStart = i + 1
          break
        }
      }

      if (dataStart === 0) {
        dataStart = 0
      }

      if (bytes.length < dataStart + 3) {
        return null
      }

      // Parse manufacturer code (should be 0x0A30 for Air-Weigh)
      const mfgCode = (bytes[dataStart + 1] << 8) | bytes[dataStart]

      if (mfgCode !== 0x0a30) {
        return null
      }

      // Parse data format identifier
      const dataFormat = bytes[dataStart + 2]

      const formatNames = {
        0x01: "QuickWeigh Legacy",
        0x02: "iWeigh Extended",
        0x03: "iWeigh Legacy",
        0x04: "FSK Extended"
      }

      let result: AdvertisementData | null = null

      switch (dataFormat) {
        case 0x04:
          result = this.parseFskExtendedAdvertisement(bytes, dataStart)
          break
        case 0x02:
          result = this.parseExtendedAdvertisement(bytes, dataStart)
          break
        case 0x01:
          result = this.parseQuickWeighLegacyAdvertisement(bytes, dataStart)
          break
        case 0x03:
          result = this.parseLegacyAdvertisement(bytes, dataStart)
          break
        default:
          // Fallback parsing based on packet length
          if (bytes.length >= 200) {
            result = this.parseFskExtendedAdvertisement(bytes, dataStart)
          } else if (bytes.length >= 150) {
            result = this.parseExtendedAdvertisement(bytes, dataStart)
          } else if (bytes.length >= 20) {
            result = this.parseLegacyAdvertisement(bytes, dataStart)
          }
          break
      }

      // Log final parsed packet JSON
      if (result) {
        console.log("scan_screen", "PACKET:", {
          packetType: formatNames[dataFormat as keyof typeof formatNames] || `Unknown (0x${dataFormat.toString(16)})`,
          packetLength: bytes.length,
          deviceType: result.deviceType,
          serialNumber: result.serialNumber,
          scaleType: result.scaleType,
          isConfigured: result.isConfigured,
          supportsFsk: result.supportsFsk,
          isFskEnabled: result.isFskEnabled,
          fskCurrentlyConnected: result.fskCurrentlyConnected,
          linkedDeviceCount: result.linkedDevices?.length || 0,
          gvw: result.gvw,
          gcw: result.gcw,
          axleGroupCount: result.axleGroups?.length || 0,
          hasVin: !!result.vin,
          hasFriendlyName: !!result.friendlyName,
          uptime: result.uptime,
          sequenceNumber: result.sequenceNumber,
          weightBroadcastEnabled: result.scaleStatus !== undefined ? (result.scaleStatus & 0x08) !== 0 : undefined,
        })
      }

      return result
    } catch (error) {
      console.error("scan_screen", "Parse manufacturer data error:", error)
      return null
    }
  }

  private static parseQuickWeighLegacyAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {
    try {
      if (bytes.length < dataStart + 8) {
        return null
      }

      const result: AdvertisementData = {
        serialNumber: "Unknown",
        isConfigured: false,
        gvw: 0,
        gcw: 0,
        scaleStatus: 0,
        sequenceNumber: 0,
        uptime: 0,
        vin: "",
        axleGroups: [],
        dataFormat: bytes[dataStart + 2],
        deviceType: "QuickWeigh",
        packetPriority: 1, // Low priority for legacy packets
      }

      // Parse serial number (bytes 9-12 in spec)
      const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
      result.serialNumber = this.parseBcdBytes(serialBytes)

      // Parse GVW and scale status (bytes 13-17 in spec)
      if (bytes.length >= dataStart + 11) {
        // const gvwQuality = bytes[dataStart + 7] // Quality not used in current implementation
        const gvwBytes = bytes.slice(dataStart + 8, dataStart + 11)
        result.gvw = this.parseBcdWeight3Bytes(gvwBytes)

        result.scaleStatus = bytes[dataStart + 11]
        result.isConfigured = (result.scaleStatus & 0x04) !== 0
        result.isFskEnabled = false // QuickWeigh doesn't support FSK
        result.trailerConnected = (result.scaleStatus & 0x10) !== 0
      }

      // Parse sequence number (byte 18 in spec)
      if (bytes.length >= dataStart + 13) {
        result.sequenceNumber = bytes[dataStart + 12]
      }

      // Parse uptime (bytes 19-22 in spec)
      if (bytes.length >= dataStart + 17) {
        result.uptime =
          (bytes[dataStart + 13] << 24) |
          (bytes[dataStart + 14] << 16) |
          (bytes[dataStart + 15] << 8) |
          bytes[dataStart + 16]
      }

      // Parse scale type (byte 23 in spec)
      if (bytes.length >= dataStart + 18) {
        const scaleTypeValue = bytes[dataStart + 17]
        switch (scaleTypeValue) {
          case 0:
            result.scaleType = "truck"
            break
          case 1:
            result.scaleType = "trailer"
            break
          case 2:
            result.scaleType = "tractor"
            break
          default:
            result.scaleType = "unknown"
        }
      }

      result.gcw = 0 // QuickWeigh legacy packets don't include GCW
      result.supportsFsk = false // QuickWeigh doesn't support FSK
      result.isFskEnabled = false

      return result
    } catch (error) {
      console.error("scan_screen", "Error parsing QuickWeigh legacy advertisement:", error)
      return null
    }
  }

  private static parseExtendedAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {

    try {
      const result: AdvertisementData = {
        serialNumber: "Unknown",
        isConfigured: false,
        gvw: 0,
        gcw: 0,
        scaleStatus: 0,
        sequenceNumber: 0,
        uptime: 0,
        vin: "",
        axleGroups: [],
        dataFormat: bytes[dataStart + 2],
        deviceType: "iWeigh", // Extended advertisements are iWeigh
        packetPriority: 2, // Medium priority for extended packets
      }

      // Parse serial number (bytes 9-12 in spec)
      if (bytes.length > dataStart + 6) {
        const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
        result.serialNumber = this.parseBcdBytes(serialBytes)
      }

      // Parse axle group weights (7 groups, 4 bytes each starting at byte 13)
      const axleGroups: Array<{ name: string; weight: number; weightQuality: number }> = []

      for (let i = 0; i < 7; i++) {
        const qualityIndex = dataStart + 7 + i * 4
        const weightStartIndex = qualityIndex + 1

        if (bytes.length > weightStartIndex + 2) {
          const weightQuality = bytes[qualityIndex]
          const weightBytes = bytes.slice(weightStartIndex, weightStartIndex + 3)
          const weight = this.parseBcdWeight3Bytes(weightBytes)
          axleGroups.push({
            name: `Axle ${i + 1}`,
            weight,
            weightQuality: weightQuality & 0x0f,
          })
        }
      }

      // Parse GVW (bytes 41-44 in spec)
      if (bytes.length > dataStart + 38) {
        // const gvwQuality = bytes[dataStart + 35] // Quality not used in current implementation
        const gvwBytes = bytes.slice(dataStart + 36, dataStart + 39)
        result.gvw = this.parseBcdWeight3Bytes(gvwBytes)
      }

      // Parse GCW (bytes 45-48 in spec)
      if (bytes.length > dataStart + 42) {
        // const gcwQuality = bytes[dataStart + 39] // Quality not used in current implementation
        const gcwBytes = bytes.slice(dataStart + 40, dataStart + 43)
        result.gcw = this.parseBcdWeight3Bytes(gcwBytes)
      }

      // Parse scale status (byte 49 in spec)
      if (bytes.length > dataStart + 43) {
        result.scaleStatus = bytes[dataStart + 43]
        result.isConfigured = (result.scaleStatus & 0x04) !== 0
        result.isFskEnabled = (result.scaleStatus & 0x20) !== 0
        result.trailerConnected = (result.scaleStatus & 0x10) !== 0
      }

      // Parse sequence number (byte 50 in spec)
      if (bytes.length > dataStart + 44) {
        result.sequenceNumber = bytes[dataStart + 44]
      }

      // Parse uptime (bytes 51-54 in spec)
      if (bytes.length > dataStart + 48) {
        result.uptime =
          (bytes[dataStart + 45] << 24) |
          (bytes[dataStart + 46] << 16) |
          (bytes[dataStart + 47] << 8) |
          bytes[dataStart + 48]
      }

      // Parse VIN (bytes 55-71 in spec)
      if (bytes.length > dataStart + 65) {
        const vinBytes = bytes.slice(dataStart + 49, dataStart + 66)
        result.vin = this.parseStringBytes(vinBytes)
      }

      // Parse linked device serial numbers (bytes 72-91 in spec) - 5 devices × 4 bytes each
      if (bytes.length > dataStart + 85) {
        const linkedDevices: string[] = []
        for (let i = 0; i < 5; i++) {
          const deviceStartIndex = dataStart + 66 + i * 4
          if (bytes.length > deviceStartIndex + 3) {
            const deviceBytes = bytes.slice(deviceStartIndex, deviceStartIndex + 4)
            const serialNumber = this.parseBcdBytes(deviceBytes)
            if (serialNumber && serialNumber !== "00000000") {
              linkedDevices.push(serialNumber)
            }
          }
        }
        result.linkedDevices = linkedDevices
      }

      // Parse scale type (byte 92 in spec)
      if (bytes.length > dataStart + 86) {
        const scaleTypeValue = bytes[dataStart + 86]
        switch (scaleTypeValue) {
          case 0:
            result.scaleType = "truck"
            break
          case 1:
            result.scaleType = "trailer"
            break
          case 2:
            result.scaleType = "tractor"
            break
          default:
            result.scaleType = "unknown"
        }
      }

      // Parse axle group names (bytes 93-162 in spec) - 7 groups × 10 bytes each
      if (bytes.length > dataStart + 156) {
        for (let i = 0; i < axleGroups.length && i < 7; i++) {
          const nameStartIndex = dataStart + 87 + i * 10
          if (bytes.length > nameStartIndex + 9) {
            const nameBytes = bytes.slice(nameStartIndex, nameStartIndex + 10)
            const rawName = this.parseStringBytes(nameBytes)
            if (rawName && rawName.trim()) {
              const cleanName = rawName.replace(/\d+$/, "").trim()
              if (cleanName) {
                axleGroups[i].name = cleanName
              }
            }
          }
        }
      }

      // Parse disconnected time (bytes 163-166 or 181-184 in spec depending on format)
      if (bytes.length > dataStart + 160) {
        const disconnectedTimeBytes = bytes.slice(dataStart + 157, dataStart + 161)
        result.disconnectedTime =
          (disconnectedTimeBytes[0] << 24) |
          (disconnectedTimeBytes[1] << 16) |
          (disconnectedTimeBytes[2] << 8) |
          disconnectedTimeBytes[3]
      }

      // Parse friendly name (bytes 165-180 or later in spec)
      const friendlyNameStart = bytes.length > dataStart + 160 ? dataStart + 163 : dataStart + 159
      if (bytes.length > friendlyNameStart + 14) {
        const friendlyNameBytes = bytes.slice(friendlyNameStart, friendlyNameStart + 15)
        const friendlyName = this.parseStringBytes(friendlyNameBytes)
        if (friendlyName && friendlyName.trim()) {
          result.friendlyName = friendlyName.trim()
        }
      }

      result.axleGroups = axleGroups

      // Check if this is an FSK-capable device
      if (result.serialNumber && result.serialNumber.startsWith("004")) {
        result.supportsFsk = true
      }



      return result
    } catch (error) {
      console.error("scan_screen", "Error parsing extended advertisement:", error)
      return null
    }
  }

  private static parseFskExtendedAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {

    try {
      const result: AdvertisementData = {
        serialNumber: "Unknown",
        isConfigured: false,
        gvw: 0,
        gcw: 0,
        scaleStatus: 0,
        sequenceNumber: 0,
        uptime: 0,
        vin: "",
        axleGroups: [],
        dataFormat: bytes[dataStart + 2],
        isFskEnabled: true,
        deviceType: "iWeigh", // FSK is iWeigh only
        packetPriority: 3, // Highest priority for FSK packets
      }

      // Parse tractor serial number (bytes 9-12 in spec)
      if (bytes.length > dataStart + 6) {
        const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
        result.serialNumber = this.parseBcdBytes(serialBytes)
      }

      // Parse linked vehicle serial numbers (bytes 13-32 in spec) - 5 vehicles × 4 bytes each
      const linkedDevices: string[] = []
      if (bytes.length > dataStart + 26) {
        for (let i = 0; i < 5; i++) {
          const deviceStartIndex = dataStart + 7 + i * 4
          if (bytes.length > deviceStartIndex + 3) {
            const deviceBytes = bytes.slice(deviceStartIndex, deviceStartIndex + 4)
            const serialNumber = this.parseBcdBytes(deviceBytes)
            if (serialNumber && serialNumber !== "00000000") {
              linkedDevices.push(serialNumber)
            }
          }
        }
        result.linkedDevices = linkedDevices
      }

      // Parse weights for linked vehicles (bytes 33-172 in spec)
      // 5 vehicles × 7 axle groups × 4 bytes = 140 bytes total
      const linkedVehicleAxleGroups: Array<{ name: string; weight: number; weightQuality: number; fskRank?: number }> = []
      const vehicleWeights: { [vehicleSerial: string]: Array<{ name: string; weight: number; rank: number; quality: number }> } = {}
      const vehicleRanks: { [vehicleSerial: string]: number[] } = {}

      if (bytes.length > dataStart + 166) {
        // Parse weights for each linked vehicle
        linkedDevices.forEach((vehicleSerial, vehicleIndex) => {
          const vehicleAxles: Array<{ name: string; weight: number; rank: number; quality: number }> = []

          for (let axle = 0; axle < 7; axle++) {
            const weightStartIndex = dataStart + 27 + (vehicleIndex * 7 * 4) + (axle * 4)
            if (bytes.length > weightStartIndex + 3) {
              const weightBytes = bytes.slice(weightStartIndex, weightStartIndex + 4)
              const weight = this.parseBcdWeight4Bytes(weightBytes)

              const axleGroup = {
                name: `Axle ${axle + 1}`,
                weight,
                rank: 3, // Default rank, will be updated from rank data
                quality: weight > 0 ? 5 : 0, // Quality 5 for good weights, 0 for zero weights
                weightQuality: weight > 0 ? 5 : 0, // For compatibility
                fskRank: 3, // Will be updated from rank data
              }

              vehicleAxles.push(axleGroup)
              linkedVehicleAxleGroups.push(axleGroup)


            }
          }

          vehicleWeights[vehicleSerial] = vehicleAxles
        })
      }

      // Parse ranks for linked vehicles (bytes 173-207 in spec)
      // 5 vehicles × 7 axle groups × 1 byte = 35 bytes total
      if (bytes.length > dataStart + 201 && linkedVehicleAxleGroups.length > 0) {
        let axleIndex = 0

        linkedDevices.forEach((vehicleSerial, vehicleIndex) => {
          const axleRanks: number[] = []

          for (let axle = 0; axle < 7; axle++) {
            const rankByteIndex = dataStart + 167 + (vehicleIndex * 7) + axle
            if (bytes.length > rankByteIndex && axleIndex < linkedVehicleAxleGroups.length) {
              const rank = bytes[rankByteIndex] & 0x1f // Extract rank from lower 5 bits
              linkedVehicleAxleGroups[axleIndex].fskRank = rank
              if (vehicleWeights[vehicleSerial] && vehicleWeights[vehicleSerial][axle]) {
                vehicleWeights[vehicleSerial][axle].rank = rank
              }
              axleRanks.push(rank)
              axleIndex++
            }
          }

          vehicleRanks[vehicleSerial] = axleRanks
        })
      }

      // Parse friendly name (bytes 210-224 in spec)
      if (bytes.length > dataStart + 217) {
        const friendlyNameBytes = bytes.slice(dataStart + 204, dataStart + 219)
        const friendlyName = this.parseStringBytes(friendlyNameBytes)
        if (friendlyName && friendlyName.trim()) {
          result.friendlyName = friendlyName.trim()
        }
      }

            // Create FSK linked vehicles data - only include vehicles with weight data
      const fskLinkedVehicles = linkedDevices.map(serial => {
        const weights = vehicleWeights[serial] || []
        const ranks = vehicleRanks[serial] || []
        const primaryRank = ranks.find(r => r > 0) || 3
        const rankLetter = String.fromCharCode(65 + Math.max(0, primaryRank - 3))

        // Only include axle groups with weight > 0 (enabled axle groups)
        const enabledWeights = weights.filter(w => w.weight > 0)

        return {
          serialNumber: serial,
          rank: rankLetter,
          weights: enabledWeights.map((w, i) => ({
            name: `Axle ${i + 1}`,
            weight: w.weight,
            rank: w.rank
          })),
          isGhost: true
        }
      })

      result.fskLinkedVehicles = fskLinkedVehicles

      // Set result properties
      result.axleGroups = linkedVehicleAxleGroups
      result.scaleType = "truck" // FSK extended packets are always from trucks
      result.isConfigured = true // FSK devices are considered configured
      result.fskCurrentlyConnected = linkedDevices.length
      result.supportsFsk = true

      // Note: FSK extended packets don't contain scale status information
      // The weight broadcast status should come from the regular extended packet
      // that FSK devices also broadcast. This will be handled in the device merging logic.

      // Calculate total weights for tractor (sum of all linked vehicle weights)
      const totalAxleWeights = linkedVehicleAxleGroups.filter(axle => axle.weight > 0)
      if (totalAxleWeights.length > 0) {
        result.gvw = totalAxleWeights.reduce((sum, axle) => sum + axle.weight, 0)
        result.gcw = result.gvw // For FSK, GCW equals GVW as it includes all connected vehicles
      }



      return result
    } catch (error) {
      console.error("scan_screen", "Error parsing FSK extended advertisement:", error)
      // Fallback to regular extended parsing if FSK parsing fails
      return this.parseExtendedAdvertisement(bytes, dataStart)
    }
  }

  private static parseLegacyAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {
    try {
      if (bytes.length < dataStart + 8) {
        return null
      }

      const result: AdvertisementData = {
        serialNumber: "Unknown",
        isConfigured: false,
        gvw: 0,
        gcw: 0,
        scaleStatus: 0,
        sequenceNumber: 0,
        uptime: 0,
        vin: "",
        axleGroups: [],
        dataFormat: bytes[dataStart + 2],
        deviceType: "iWeigh", // Legacy format 0x03 is iWeigh
        packetPriority: 1, // Low priority for legacy packets
      }

      // Parse serial number (bytes 9-12 in spec)
      const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
      result.serialNumber = this.parseBcdBytes(serialBytes)

      // Parse GVW and scale status (bytes 13-17 in spec)
      if (bytes.length >= dataStart + 11) {
        // const gvwQuality = bytes[dataStart + 7] // Quality not used in current implementation
        const gvwBytes = bytes.slice(dataStart + 8, dataStart + 11)
        result.gvw = this.parseBcdWeight3Bytes(gvwBytes)

        result.scaleStatus = bytes[dataStart + 11]
        result.isConfigured = (result.scaleStatus & 0x04) !== 0
        result.isFskEnabled = (result.scaleStatus & 0x20) !== 0
        result.trailerConnected = (result.scaleStatus & 0x10) !== 0
      }

      // Parse sequence number (byte 18 in spec)
      if (bytes.length >= dataStart + 13) {
        result.sequenceNumber = bytes[dataStart + 12]
      }

      // Parse uptime (bytes 19-22 in spec)
      if (bytes.length >= dataStart + 17) {
        result.uptime =
          (bytes[dataStart + 13] << 24) |
          (bytes[dataStart + 14] << 16) |
          (bytes[dataStart + 15] << 8) |
          bytes[dataStart + 16]
      }

      // Parse scale type (byte 23 in spec)
      if (bytes.length >= dataStart + 18) {
        const scaleTypeValue = bytes[dataStart + 17]
        switch (scaleTypeValue) {
          case 0:
            result.scaleType = "truck"
            break
          case 1:
            result.scaleType = "trailer"
            break
          case 2:
            result.scaleType = "tractor"
            break
          default:
            result.scaleType = "unknown"
        }
      }

      result.gcw = 0 // Legacy packets don't include GCW

      // Check if this is an FSK-capable device
      if (result.serialNumber && result.serialNumber.startsWith("004")) {
        result.supportsFsk = true
      }



      return result
    } catch (error) {
      console.error("scan_screen", "Error parsing iWeigh legacy advertisement:", error)
      return null
    }
  }

  private static parseBcdBytes(bytes: number[]): string {
    return bytes
      .map((byte) => {
        const high = (byte >> 4) & 0x0f
        const low = byte & 0x0f
        if (high > 9 || low > 9) {
          return "00"
        }
        return high.toString() + low.toString()
      })
      .join("")
  }

  private static parseBcdWeight3Bytes(bytes: number[]): number {
    if (bytes.length < 3) {
      return 0
    }
    const weightBcd = this.parseBcdBytes(bytes)
    const weight = Number.parseInt(weightBcd, 10) || 0
    return weight
  }

  private static parseBcdWeight4Bytes(bytes: number[]): number {
    if (bytes.length < 4) {
      return 0
    }
    const weightBcd = this.parseBcdBytes(bytes)
    const weight = Number.parseInt(weightBcd, 10) || 0
    return weight
  }

  private static parseStringBytes(bytes: number[]): string {
    const nullIndex = bytes.indexOf(0)
    const validBytes = nullIndex >= 0 ? bytes.slice(0, nullIndex) : bytes
    const printableBytes = validBytes.filter((byte) => byte >= 32 && byte <= 126)
    return String.fromCharCode(...printableBytes).trim()
  }

  private static decodeBase64ToBytes(base64: string): number[] {
    try {
      const binaryString = atob(base64)
      return Array.from(binaryString, (char) => char.charCodeAt(0))
    } catch (error) {
      console.error("Decode base64 to bytes error:", error)
      return []
    }
  }
}
