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
}

export class AdvertisementParser {
  static parseManufacturerData(base64Data: string): AdvertisementData | null {
    try {
      const bytes = this.decodeBase64ToBytes(base64Data)

      console.log("Parsing manufacturer data, length:", bytes.length)
      console.log(
        "Raw bytes:",
        bytes
          .slice(0, 20)
          .map((b) => b.toString(16).padStart(2, "0"))
          .join(" "),
      )

      if (bytes.length < 3) {
        console.log("Data too short, minimum 3 bytes required")
        return null
      }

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
        console.log("Not enough data for manufacturer code")
        return null
      }

      const mfgCode = (bytes[dataStart + 1] << 8) | bytes[dataStart]
      console.log("Manufacturer code:", mfgCode.toString(16))

      if (mfgCode !== 0x0a30) {
        console.log("Not an Air-Weigh device, mfg code:", mfgCode.toString(16))
        return null
      }

      const dataFormat = bytes[dataStart + 2]
      console.log("Data format:", dataFormat, "Data length:", bytes.length)

      switch (dataFormat) {
        case 0x04:
          console.log("Processing FSK extended advertisement")
          return this.parseFskExtendedAdvertisement(bytes, dataStart)
        case 0x02:
          console.log("Processing extended advertisement")
          return this.parseExtendedAdvertisement(bytes, dataStart)
        case 0x01:
          console.log("Processing QuickWeigh legacy advertisement")
          return this.parseQuickWeighLegacyAdvertisement(bytes, dataStart)
        case 0x03:
          console.log("Processing iWeigh legacy advertisement")
          return this.parseLegacyAdvertisement(bytes, dataStart)
        default:
          console.log("Unknown data format:", dataFormat)
          if (bytes.length >= 200) {
            console.log("Attempting FSK extended parsing based on length (≥200 bytes)")
            return this.parseFskExtendedAdvertisement(bytes, dataStart)
          } else if (bytes.length >= 150) {
            console.log("Attempting extended parsing based on length (≥150 bytes)")
            return this.parseExtendedAdvertisement(bytes, dataStart)
          } else if (bytes.length >= 20) {
            console.log("Attempting legacy parsing based on length (≥20 bytes)")
            return this.parseLegacyAdvertisement(bytes, dataStart)
          }
          return null
      }
    } catch (error) {
      console.error("Parse manufacturer data error:", error)
      return null
    }
  }

  private static parseQuickWeighLegacyAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {
    console.log("Parsing QuickWeigh legacy advertisement, length:", bytes.length, "dataStart:", dataStart)

    try {
      if (bytes.length < dataStart + 8) {
        console.log("QuickWeigh legacy packet too short, need at least", dataStart + 8, "bytes")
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
      }

      const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
      result.serialNumber = this.parseBcdBytes(serialBytes)
      console.log("QuickWeigh - Serial number:", result.serialNumber)

      if (bytes.length >= dataStart + 11) {
        const gvwQuality = bytes[dataStart + 7]
        const gvwBytes = bytes.slice(dataStart + 8, dataStart + 11)
        result.gvw = this.parseBcdWeight3Bytes(gvwBytes)
        console.log("QuickWeigh - GVW:", result.gvw, "Quality:", gvwQuality)

        result.scaleStatus = bytes[dataStart + 11]
        result.isConfigured = (result.scaleStatus & 0x04) !== 0
        result.isFskEnabled = false // QuickWeigh doesn't support FSK
        result.trailerConnected = (result.scaleStatus & 0x10) !== 0
        console.log("QuickWeigh - Scale status:", result.scaleStatus, "Configured:", result.isConfigured)
      }

      if (bytes.length >= dataStart + 13) {
        result.sequenceNumber = bytes[dataStart + 12]
      }

      if (bytes.length >= dataStart + 17) {
        result.uptime =
          (bytes[dataStart + 13] << 24) |
          (bytes[dataStart + 14] << 16) |
          (bytes[dataStart + 15] << 8) |
          bytes[dataStart + 16]
      }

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
        console.log("QuickWeigh - Scale type:", result.scaleType)
      }

      result.gcw = 0
      result.supportsFsk = false // QuickWeigh doesn't support FSK

      console.log("Parsed QuickWeigh legacy advertisement:", result)

      return result
    } catch (error) {
      console.error("Error parsing QuickWeigh legacy advertisement:", error)
      return null
    }
  }

  private static parseExtendedAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {
    console.log("Parsing extended advertisement, total bytes:", bytes.length, "dataStart:", dataStart)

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
      }

      if (bytes.length > dataStart + 6) {
        const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
        result.serialNumber = this.parseBcdBytes(serialBytes)
        console.log("Extended - Serial number:", result.serialNumber)
      }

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

      if (bytes.length > dataStart + 38) {
        const gvwQuality = bytes[dataStart + 35]
        const gvwBytes = bytes.slice(dataStart + 36, dataStart + 39)
        result.gvw = this.parseBcdWeight3Bytes(gvwBytes)
        console.log("Extended - GVW:", result.gvw, "Quality:", gvwQuality)
      }

      if (bytes.length > dataStart + 42) {
        const gcwQuality = bytes[dataStart + 39]
        const gcwBytes = bytes.slice(dataStart + 40, dataStart + 43)
        result.gcw = this.parseBcdWeight3Bytes(gcwBytes)
        console.log("Extended - GCW:", result.gcw, "Quality:", gcwQuality)
      }

      if (bytes.length > dataStart + 43) {
        result.scaleStatus = bytes[dataStart + 43]
        result.isConfigured = (result.scaleStatus & 0x04) !== 0
        result.isFskEnabled = (result.scaleStatus & 0x20) !== 0
        result.trailerConnected = (result.scaleStatus & 0x10) !== 0
        console.log(
          "Extended - Scale status:",
          result.scaleStatus,
          "Configured:",
          result.isConfigured,
          "FSK:",
          result.isFskEnabled,
        )
      }

      if (bytes.length > dataStart + 44) {
        result.sequenceNumber = bytes[dataStart + 44]
      }

      if (bytes.length > dataStart + 48) {
        result.uptime =
          (bytes[dataStart + 45] << 24) |
          (bytes[dataStart + 46] << 16) |
          (bytes[dataStart + 47] << 8) |
          bytes[dataStart + 48]
      }

      if (bytes.length > dataStart + 65) {
        const vinBytes = bytes.slice(dataStart + 49, dataStart + 66)
        result.vin = this.parseStringBytes(vinBytes)
        console.log("Extended - VIN from advertisement:", result.vin)
      }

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
        console.log("Extended - Scale type:", result.scaleType)
      }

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

      if (bytes.length > dataStart + 160) {
        const disconnectedTimeBytes = bytes.slice(dataStart + 157, dataStart + 161)
        result.disconnectedTime =
          (disconnectedTimeBytes[0] << 24) |
          (disconnectedTimeBytes[1] << 16) |
          (disconnectedTimeBytes[2] << 8) |
          disconnectedTimeBytes[3]
        console.log("Extended - Disconnected time:", result.disconnectedTime)
      }

      const friendlyNameStart = bytes.length > dataStart + 160 ? dataStart + 163 : dataStart + 159
      if (bytes.length > friendlyNameStart + 14) {
        const friendlyNameBytes = bytes.slice(friendlyNameStart, friendlyNameStart + 15)
        const friendlyName = this.parseStringBytes(friendlyNameBytes)
        if (friendlyName && friendlyName.trim()) {
          result.friendlyName = friendlyName.trim()
          console.log("Extended - Friendly name:", result.friendlyName)
        }
      }

      result.axleGroups = axleGroups
      console.log("Extended - Parsed axle groups:", axleGroups.length)

      if (result.serialNumber && result.serialNumber.startsWith("004")) {
        result.supportsFsk = true
      }

      return result
    } catch (error) {
      console.error("Error parsing extended advertisement:", error)
      return null
    }
  }

  private static parseFskExtendedAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {
    console.log("Parsing FSK extended advertisement, total bytes:", bytes.length, "dataStart:", dataStart)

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
      }

      if (bytes.length > dataStart + 6) {
        const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
        result.serialNumber = this.parseBcdBytes(serialBytes)
        console.log("FSK Extended - Serial number:", result.serialNumber)
      }

      if (bytes.length > dataStart + 26) {
        const linkedDevices: string[] = []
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
        console.log("FSK Extended - Linked devices:", linkedDevices)
      }

      const linkedVehicleAxleGroups: Array<{ name: string; weight: number; weightQuality: number; fskRank?: number }> =
        []

      if (bytes.length > dataStart + 166) {
        for (let axle = 0; axle < 7; axle++) {
          const weightStartIndex = dataStart + 27 + axle * 4
          if (bytes.length > weightStartIndex + 3) {
            const weightBytes = bytes.slice(weightStartIndex, weightStartIndex + 4)
            const weight = this.parseBcdWeight4Bytes(weightBytes)
            if (weight > 0) {
              linkedVehicleAxleGroups.push({
                name: `Linked Vehicle 1 Axle ${axle + 1}`,
                weight,
                weightQuality: 5,
              })
            }
          }
        }

        for (let vehicle = 1; vehicle < 5; vehicle++) {
          for (let axle = 0; axle < 7; axle++) {
            const weightStartIndex = dataStart + 27 + 28 + (vehicle - 1) * 28 + axle * 4
            if (bytes.length > weightStartIndex + 3) {
              const weightBytes = bytes.slice(weightStartIndex, weightStartIndex + 4)
              const weight = this.parseBcdWeight4Bytes(weightBytes)
              if (weight > 0) {
                linkedVehicleAxleGroups.push({
                  name: `Linked Vehicle ${vehicle + 1} Axle ${axle + 1}`,
                  weight,
                  weightQuality: 5,
                })
              }
            }
          }
        }
      }

      if (bytes.length > dataStart + 201 && linkedVehicleAxleGroups.length > 0) {
        let rankIndex = 0
        for (let axle = 0; axle < 7 && rankIndex < linkedVehicleAxleGroups.length; axle++) {
          const rankByteIndex = dataStart + 167 + axle
          if (bytes.length > rankByteIndex) {
            const rank = bytes[rankByteIndex]
            if (linkedVehicleAxleGroups[rankIndex]) {
              linkedVehicleAxleGroups[rankIndex].fskRank = rank & 0x1f
            }
            rankIndex++
          }
        }

        for (let vehicle = 1; vehicle < 5; vehicle++) {
          for (let axle = 0; axle < 7 && rankIndex < linkedVehicleAxleGroups.length; axle++) {
            const rankByteIndex = dataStart + 167 + 7 + (vehicle - 1) * 7 + axle
            if (bytes.length > rankByteIndex) {
              const rank = bytes[rankByteIndex]
              if (linkedVehicleAxleGroups[rankIndex]) {
                linkedVehicleAxleGroups[rankIndex].fskRank = rank & 0x1f
              }
              rankIndex++
            }
          }
        }
      }

      if (bytes.length > dataStart + 217) {
        const friendlyNameBytes = bytes.slice(dataStart + 204, dataStart + 219)
        const friendlyName = this.parseStringBytes(friendlyNameBytes)
        if (friendlyName && friendlyName.trim()) {
          result.friendlyName = friendlyName.trim()
          console.log("FSK Extended - Friendly name:", result.friendlyName)
        }
      }

      result.axleGroups = linkedVehicleAxleGroups
      result.scaleType = "tractor"
      result.isConfigured = true
      result.fskCurrentlyConnected = result.linkedDevices?.length || 0

      console.log("FSK Extended - Parsed linked vehicle axle groups:", linkedVehicleAxleGroups.length)
      console.log("FSK Extended - Connected vehicles:", result.fskCurrentlyConnected)

      if (result.serialNumber && result.serialNumber.startsWith("004")) {
        result.supportsFsk = true
      }

      return result
    } catch (error) {
      console.error("Error parsing FSK extended advertisement:", error)
      return this.parseExtendedAdvertisement(bytes, dataStart)
    }
  }

  private static parseLegacyAdvertisement(bytes: number[], dataStart: number): AdvertisementData | null {
    console.log("Parsing iWeigh legacy advertisement, length:", bytes.length, "dataStart:", dataStart)

    try {
      if (bytes.length < dataStart + 8) {
        console.log("iWeigh legacy packet too short, need at least", dataStart + 8, "bytes")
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
      }

      const serialBytes = bytes.slice(dataStart + 3, dataStart + 7)
      result.serialNumber = this.parseBcdBytes(serialBytes)
      console.log("iWeigh Legacy - Serial number:", result.serialNumber)

      if (bytes.length >= dataStart + 11) {
        const gvwQuality = bytes[dataStart + 7]
        const gvwBytes = bytes.slice(dataStart + 8, dataStart + 11)
        result.gvw = this.parseBcdWeight3Bytes(gvwBytes)
        console.log("iWeigh Legacy - GVW:", result.gvw, "Quality:", gvwQuality)

        result.scaleStatus = bytes[dataStart + 11]
        result.isConfigured = (result.scaleStatus & 0x04) !== 0
        result.isFskEnabled = (result.scaleStatus & 0x20) !== 0
        result.trailerConnected = (result.scaleStatus & 0x10) !== 0
        console.log(
          "iWeigh Legacy - Scale status:",
          result.scaleStatus,
          "Configured:",
          result.isConfigured,
          "FSK:",
          result.isFskEnabled,
        )
      }

      if (bytes.length >= dataStart + 13) {
        result.sequenceNumber = bytes[dataStart + 12]
      }

      if (bytes.length >= dataStart + 17) {
        result.uptime =
          (bytes[dataStart + 13] << 24) |
          (bytes[dataStart + 14] << 16) |
          (bytes[dataStart + 15] << 8) |
          bytes[dataStart + 16]
      }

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
        console.log("iWeigh Legacy - Scale type:", result.scaleType)
      }

      result.gcw = 0

      console.log("Parsed iWeigh legacy advertisement:", result)

      if (result.serialNumber && result.serialNumber.startsWith("004")) {
        result.supportsFsk = true
      }

      return result
    } catch (error) {
      console.error("Error parsing iWeigh legacy advertisement:", error)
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
