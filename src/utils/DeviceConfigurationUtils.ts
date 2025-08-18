import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
import AxleGroupsService from "../services/AxleGroupsService"
import type { DeviceSettings, IWeighDevice } from "../types/Device"
import type { SensorSetupData } from "../types/SensorSetup"

/**
 * Converts display axle group name to device format
 */
export const formatAxleGroupNameForDevice = (
  name: string, 
  groupNumber: number, 
  deviceType: 'truck' | 'trailer' | 'tractor' = 'truck'
): string => {
  // First try to get the value from the AxleGroupsService
  const serviceValue = AxleGroupsService.getValueForDisplay(name, deviceType)
  if (serviceValue) {
    return serviceValue
  }
  
  // Fall back to legacy mapping for backward compatibility
  const nameMap: { [key: string]: string } = {
    Steer: "steer",
    Lift: "lift",
    Pusher: "pusher",
    Drive: "drive",
    Tag: "tag",
  }
  const baseName = nameMap[name] || name.toLowerCase()
  const paddedNumber = groupNumber.toString().padStart(2, "0")
  return `${baseName}${paddedNumber}`
}

/**
 * Converts API axle group name format to display format
 */
export const formatApiAxleGroupNameForDisplay = (apiName: string): string => {
  if (!apiName) return ""
  
  // First try to get the display name from the AxleGroupsService
  const serviceDisplay = AxleGroupsService.getDisplayForValue(apiName)
  if (serviceDisplay) {
    return serviceDisplay
  }
  
  // Fall back to legacy conversion for backward compatibility
  // Remove numbers from the end (e.g., "steer01" -> "steer", "lift02" -> "lift")
  const baseName = apiName.replace(/\d+$/, "").trim()
  // Convert to proper case
  const nameMap: { [key: string]: string } = {
    steer: "Steer",
    lift: "Lift",
    pusher: "Pusher",
    drive: "Drive",
    tag: "Tag",
  }
  return nameMap[baseName.toLowerCase()] || baseName.charAt(0).toUpperCase() + baseName.slice(1).toLowerCase()
}

/**
 * Reads device settings from GATT characteristics
 */
const readDeviceSettings = async (deviceId: string): Promise<{
  baudrate: "auto" | "250kbps" | "500kbps"
  weightDisplay: boolean
  dataStreamEnabled: boolean
}> => {
  let baudrate: "auto" | "250kbps" | "500kbps" = "auto"
  let weightDisplay = true
  let dataStreamEnabled = false

  try {
    // Read J1939 baudrate from device
    const baudrateValue = await BleManager.readCharacteristic(
      deviceId,
      BleConstants.IWEIGH_SERVICE_UUID,
      BleConstants.J1939_BAUDRATE_UUID
    )
    if (baudrateValue) {
      const baudrateBytes = BleManager.decodeBase64ToBytes(baudrateValue)
      if (baudrateBytes.length > 0) {
        switch (baudrateBytes[0]) {
          case 0:
            baudrate = "auto"
            break
          case 1:
            baudrate = "250kbps"
            break
          case 2:
            baudrate = "500kbps"
            break
          default:
            baudrate = "auto"
        }
      }
    }
  } catch (error) {
    console.warn("Failed to read baudrate, using default:", error)
  }

  try {
    // Read weight broadcast setting from device
    const weightBroadcastValue = await BleManager.readCharacteristic(
      deviceId,
      BleConstants.IWEIGH_SERVICE_UUID,
      BleConstants.WEIGHT_BROADCAST_UUID
    )
    if (weightBroadcastValue) {
      const weightBroadcastBytes = BleManager.decodeBase64ToBytes(weightBroadcastValue)
      if (weightBroadcastBytes.length > 0) {
        weightDisplay = weightBroadcastBytes[0] === 1
      }
    }
  } catch (error) {
    console.warn("Failed to read weight broadcast setting, using default:", error)
  }

  try {
    // Read datastream enabled setting from device
    const datastreamValue = await BleManager.readCharacteristic(
      deviceId,
      BleConstants.IWEIGH_SERVICE_UUID,
      BleConstants.DATASTREAM_ENABLED_UUID
    )
    if (datastreamValue) {
      const datastreamBytes = BleManager.decodeBase64ToBytes(datastreamValue)
      if (datastreamBytes.length > 0) {
        dataStreamEnabled = datastreamBytes[0] === 1
      }
    }
  } catch (error) {
    console.warn("Failed to read datastream enabled setting, using default:", error)
  }

  return { baudrate, weightDisplay, dataStreamEnabled }
}

/**
 * Reads current axle groups and sensors from device GATT characteristics
 */
const readAxleGroupsFromDevice = async (
  deviceId: string,
  deviceType: 'truck' | 'trailer' | 'tractor'
): Promise<{
  sensors: Array<{ type: string; port: number }>
  groups: Array<{ 
    group_name: string; 
    group_number: number; 
    sensor_ports: Array<{ type: string; port: number }> 
  }>
}> => {
  const sensors: Array<{ type: string; port: number }> = []
  const groups: Array<{ 
    group_name: string; 
    group_number: number; 
    sensor_ports: Array<{ type: string; port: number }> 
  }> = []

  try {
    // Read current axle group configurations from device
    for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
      try {
        // Read axle group configuration (sensor bitfield)
        const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
        const configValue = await BleManager.readCharacteristic(
          deviceId,
          BleConstants.IWEIGH_SERVICE_UUID,
          configUuid
        )
        
        if (configValue) {
          const configBytes = BleManager.decodeBase64ToBytes(configValue)
          const sensorBitfield = configBytes.length > 0 ? configBytes[0] : 0
          
          // Skip unconfigured axle groups
          if (sensorBitfield === 0) {
            continue
          }

          // Read axle group name
          const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
          const nameValue = await BleManager.readCharacteristic(
            deviceId,
            BleConstants.IWEIGH_SERVICE_UUID,
            nameUuid
          )
          
          let groupName = `axle #${groupNumber}`
          if (nameValue) {
            const nameBytes = BleManager.decodeBase64ToBytes(nameValue)
            const nullIndex = nameBytes.indexOf(0)
            const validBytes = nullIndex >= 0 ? nameBytes.slice(0, nullIndex) : nameBytes
            const deviceName = String.fromCharCode(...validBytes).trim()
            if (deviceName) {
              groupName = deviceName
            }
          }

          // Convert bitfield to individual sensors
          const groupSensors: Array<{ type: string; port: number }> = []
          for (let bit = 0; bit < 8; bit++) {
            if (sensorBitfield & (1 << bit)) {
              let sensorType = "air"
              let portNumber = bit
              
              // Map bitfield positions to sensor types and ports
              if (bit < 3) {
                sensorType = "air"
                portNumber = bit // Air ports 0, 1, 2
              } else {
                sensorType = "mech"
                portNumber = bit - 3 // Mechanical ports 0, 1, 2, 3
              }
              
              const sensor = { type: sensorType, port: portNumber }
              groupSensors.push(sensor)
              sensors.push(sensor)
            }
          }

          // Add group to API payload - use the raw device name since it's already in device format
          groups.push({
            group_name: groupName, // Don't format again - already in device format from GATT
            group_number: groupNumber - 1, // API uses 0-based indexing
            sensor_ports: groupSensors
          })
        }
      } catch (error) {
        console.warn(`Failed to read axle group ${groupNumber} configuration:`, error)
      }
    }
  } catch (error) {
    console.warn("Failed to read axle group configurations from device:", error)
  }

  return { sensors, groups }
}

/**
 * Transforms SensorSetupData to API configuration format
 */
export const transformSensorSetupToApiConfiguration = async (
  data: SensorSetupData, 
  deviceSerial: string, 
  deviceId: string
): Promise<{ serial: string; configuration: any }> => {
  // Convert sensor bitfields to individual sensors
  const sensors: Array<{ type: string; port: number }> = []
  const groups: Array<{ 
    group_name: string; 
    group_number: number; 
    sensor_ports: Array<{ type: string; port: number }> 
  }> = []

  // Process each axle group
  data.axleGroups.forEach((axleGroup) => {
    const groupSensors: Array<{ type: string; port: number }> = []
    
    // Convert bitfield to individual sensors
    for (let bit = 0; bit < 8; bit++) {
      if (axleGroup.sensorBitfield & (1 << bit)) {
        let sensorType = "air"
        let portNumber = bit
        
        // Map bitfield positions to sensor types and ports
        if (bit < 3) {
          sensorType = "air"
          portNumber = bit // Air ports 0, 1, 2
        } else {
          sensorType = "mech"
          portNumber = bit - 3 // Mechanical ports 0, 1, 2, 3
        }
        
        const sensor = { type: sensorType, port: portNumber }
        groupSensors.push(sensor)
        sensors.push(sensor)
      }
    }
    
    // Get the device value for the axle group name
    const groupDeviceName = formatAxleGroupNameForDevice(axleGroup.name, axleGroup.groupNumber, data.deviceType)
    
    groups.push({
      group_name: groupDeviceName,
      group_number: axleGroup.groupNumber - 1, // API uses 0-based indexing
      sensor_ports: groupSensors
    })
  })

  // Read actual device values for settings
  const deviceSettings = await readDeviceSettings(deviceId)

  const configuration = {
    device_type: data.deviceType,
    vin: data.vin || undefined,
    asset_id: data.assetId || undefined,
    baudrate: deviceSettings.baudrate,
    weight_display: deviceSettings.weightDisplay,
    sensors,
    groups,
    enw086: deviceSerial.substring(0, 3), // First 3 digits of serial number
    fsk_enabled: data.fskEnabled,
    data_stream_enabled: deviceSettings.dataStreamEnabled
  }

  return { serial: deviceSerial, configuration }
}

/**
 * Transforms SettingsScreen data to API configuration format
 */
export const transformSettingsToApiConfiguration = async (
  settings: DeviceSettings,
  deviceSerial: string,
  deviceId: string,
  activeDevice: IWeighDevice
): Promise<{ serial: string; configuration: any }> => {
  // Get device type - ensure we have a valid device type
  const deviceType: 'truck' | 'trailer' | 'tractor' = activeDevice.isConfigured 
    ? (activeDevice.scaleType as 'truck' | 'trailer' | 'tractor' || "truck") 
    : "truck"

  // Read actual device values for data_stream_enabled from GATT
  let dataStreamEnabled = false

  try {
    // Read datastream enabled setting from device
    const datastreamValue = await BleManager.readCharacteristic(
      deviceId,
      BleConstants.IWEIGH_SERVICE_UUID,
      BleConstants.DATASTREAM_ENABLED_UUID
    )
    if (datastreamValue) {
      const datastreamBytes = BleManager.decodeBase64ToBytes(datastreamValue)
      if (datastreamBytes.length > 0) {
        dataStreamEnabled = datastreamBytes[0] === 1
      }
    }
  } catch (error) {
    console.warn("Failed to read datastream enabled setting from device, using current settings value:", error)
    dataStreamEnabled = settings.datastreamEnabled || false
  }

  // Read current axle groups and sensors from device
  const { sensors, groups } = await readAxleGroupsFromDevice(deviceId, deviceType)

  const configuration = {
    device_type: deviceType,
    vin: activeDevice.vin,
    asset_id: settings.assetId,
    baudrate: settings.j1939Baudrate,
    weight_display: settings.weightBroadcast,
    sensors,
    groups,
    enw086: deviceSerial.substring(0, 3), // First 3 digits of serial number
    fsk_enabled: settings.fskEnabled,
    data_stream_enabled: dataStreamEnabled
  }

  return { serial: deviceSerial, configuration }
}

/**
 * Transforms calibration data from device format to API format
 */
export const transformCalibrationDataToApiFormat = (
  calibrationData: any,
  activeDevice: any
): Array<{
  axle_group_name: string
  axle_group_number: number
  sensor_calibrations: Array<{
    sensor_port: number
    empty_weight?: number
    empty_adc?: number
    heavy_weight?: number
    heavy_adc?: number
  }>
}> => {
  // Transform the data to match the API format
  const apiData = calibrationData.axleGroups.map((group: any) => {
    // Use AxleGroupsService to get the API format name
    let axleGroupName = group.name
    if (group.name && group.name !== `Axle ${group.groupNumber}`) {
      // Default to 'truck' if scaleType is not available or unknown
      const deviceType = (activeDevice.scaleType as 'truck' | 'trailer' | 'tractor') || 'truck'
      const apiName = AxleGroupsService.getValueForDisplay(group.name, deviceType)
      if (apiName) {
        axleGroupName = apiName
      }
    }

    return {
      axle_group_name: axleGroupName,
      axle_group_number: group.groupNumber - 1, // Convert from 1-indexed to 0-indexed for API
      sensor_calibrations: group.sensors.map((sensor: any) => ({
        sensor_port: sensor.sensorPort - 1, // Convert from 1-indexed to 0-indexed for API
        empty_weight: sensor.emptyWeight,
        empty_adc: sensor.emptyAdc,
        heavy_weight: sensor.heavyWeight,
        heavy_adc: sensor.heavyAdc,
      }))
    }
  })

  return apiData
}
