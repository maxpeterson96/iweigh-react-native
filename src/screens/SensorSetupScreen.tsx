"use client"
import { useState, useCallback, useEffect } from "react"
import type React from "react"
import { View, Text, ScrollView, TouchableOpacity, Modal, TextInput, Alert, ActivityIndicator } from "react-native"
import { useNavigation, useRoute } from "@react-navigation/native"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import type { RootStackParamList } from "../../App"
import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { styles } from "./styles/SensorSetupStyle"
import { styles as settingStyles } from "./styles/SettingStyle"
import AppModal from "../components/AppModal"
import ModalOption from "../components/ModalOption"
import AxleGroupCard from "../components/AxleGroupCard"
import SettingSwitch from "../components/SettingSwitch"
import VinScanner from "../components/VinScanner"
import LoadingScreen from "../components/LoadingScreen"
import { useLazyGetDevicePortsQuery, useCreateDeviceConfigurationMutation } from "../store/apiSlice"
import AxleGroupsService from "../services/AxleGroupsService"
// DEPRECATED: useLazyGetDeviceLatestConfigurationQuery - commenting out existing configuration API
// import { useLazyGetDevicePortsQuery, useLazyGetDeviceLatestConfigurationQuery } from "../store/apiSlice"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useConnection } from "../context/ConnectionContext"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import {
  SensorSetupData,
  AxleGroupConfig,
  SensorOption,
  ApiPort,
  ApiPortsResponse,
  SensorType,
} from "../types/SensorSetup"

// Types defined inline
const DEFAULT_SENSOR_OPTIONS: SensorOption[] = [
  { id: "all", label: "All", bitfield: 0x7f },
  { id: "air-port-1", label: "Air Sensor #1", bitfield: 0x01 },
  { id: "air-port-2", label: "Air Sensor #2", bitfield: 0x02 },
  { id: "air-port-3", label: "Air Sensor #3", bitfield: 0x04 },
  { id: "mechanical-port-1", label: "Mechanical Sensor #1", bitfield: 0x08 },
  { id: "mechanical-port-2", label: "Mechanical Sensor #2", bitfield: 0x10 },
  { id: "mechanical-port-3", label: "Mechanical Sensor #3", bitfield: 0x20 },
  { id: "mechanical-port-4", label: "Mechanical Sensor #4", bitfield: 0x40 },
]

// Helper function to create sensor options from API ports
const createSensorOptionsFromApiPorts = (apiPorts: ApiPort[]): SensorOption[] => {
  const sensorOptions: SensorOption[] = []
  console.log("Creating sensor options from API ports:", apiPorts)
  // Separate air and mechanical ports
  const airPorts = apiPorts.filter((port) => port.port_type === "air").sort((a, b) => a.bitfield - b.bitfield)
  const mechPorts = apiPorts.filter((port) => port.port_type === "mech").sort((a, b) => a.bitfield - b.bitfield)
  // Define mapping for air sensors
  const airSensorMappings: { id: SensorType; label: string; bitfield: number }[] = [
    { id: "air-port-1", label: "Air Sensor #1", bitfield: 0x01 },
    { id: "air-port-2", label: "Air Sensor #2", bitfield: 0x02 },
    { id: "air-port-3", label: "Air Sensor #3", bitfield: 0x04 },
  ]
  // Define mapping for mechanical sensors
  const mechSensorMappings: { id: SensorType; label: string; bitfield: number }[] = [
    { id: "mechanical-port-1", label: "Mechanical Sensor #1", bitfield: 0x08 },
    { id: "mechanical-port-2", label: "Mechanical Sensor #2", bitfield: 0x10 },
    { id: "mechanical-port-3", label: "Mechanical Sensor #3", bitfield: 0x20 },
    { id: "mechanical-port-4", label: "Mechanical Sensor #4", bitfield: 0x40 },
  ]
  // Map air ports
  airPorts.forEach((port, index) => {
    if (index < airSensorMappings.length) {
      const mapping = airSensorMappings[index]
      sensorOptions.push({
        id: mapping.id,
        label: mapping.label,
        bitfield: mapping.bitfield,
      })
      console.log(`Added sensor: ${mapping.label} with bitfield 0x${mapping.bitfield.toString(16).padStart(2, "0")}`)
    } else {
      console.warn(`Skipped air port: index=${index}, bitfield=${port.bitfield} (exceeds available air sensors)`)
    }
  })
  // Map mechanical ports
  mechPorts.forEach((port, index) => {
    if (index < mechSensorMappings.length) {
      const mapping = mechSensorMappings[index]
      sensorOptions.push({
        id: mapping.id,
        label: mapping.label,
        bitfield: mapping.bitfield,
      })
      console.log(`Added sensor: ${mapping.label} with bitfield 0x${mapping.bitfield.toString(16).padStart(2, "0")}`)
    } else {
      console.warn(
        `Skipped mech port: index=${index}, bitfield=${port.bitfield} (exceeds available mechanical sensors)`,
      )
    }
  })
  // Add "All" option only if there are multiple sensors available to avoid ambiguity
  if (sensorOptions.length > 1) {
    const allBitfield = sensorOptions.reduce((acc, sensor) => acc | sensor.bitfield, 0)
    sensorOptions.unshift({
      id: "all",
      label: "All",
      bitfield: allBitfield,
    })
    console.log(`Added "All" option with combined bitfield: 0x${allBitfield.toString(16).padStart(2, "0")}`)
  }
  console.log("Final sensor options created:", sensorOptions)
  return sensorOptions
}

// Decodes a sensor bitfield into an array of sensor types
const decodeSensorBitfield = (bitfield: number, availableSensorOptions: SensorOption[]): SensorType[] => {
  const sensors: SensorType[] = []
  const allOption = availableSensorOptions.find((opt) => opt.id === "all")
  if (allOption && bitfield === allOption.bitfield) {
    return ["all"]
  }
  for (const option of availableSensorOptions) {
    if (option.id !== "all" && bitfield & option.bitfield) {
      sensors.push(option.id)
    }
  }
  return sensors
}

// VIN validation function
const validateVIN = (vin: string): boolean => {
  const cleanVin = vin.replace(/\s/g, "").toUpperCase()
  if (cleanVin.length !== 17) return false
  const invalidChars = /[IOQ]/
  if (invalidChars.test(cleanVin)) return false
  const validChars = /^[A-HJ-NPR-Z0-9]{17}$/
  if (!validChars.test(cleanVin)) return false
  const weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]
  const transliteration = {
    A: 1,
    B: 2,
    C: 3,
    D: 4,
    E: 5,
    F: 6,
    G: 7,
    H: 8,
    J: 1,
    K: 2,
    L: 3,
    M: 4,
    N: 5,
    P: 7,
    R: 9,
    S: 2,
    T: 3,
    U: 4,
    V: 5,
    W: 6,
    X: 7,
    Y: 8,
    Z: 9,
  }
  let sum = 0
  for (let i = 0; i < 17; i++) {
    const char = cleanVin[i]
    let value: number
    if (char >= "0" && char <= "9") {
      value = Number.parseInt(char)
    } else {
      value = transliteration[char as keyof typeof transliteration] || 0
    }
    sum += value * weights[i]
  }
  const checkDigit = sum % 11
  const expectedCheckDigit = checkDigit === 10 ? "X" : checkDigit.toString()
  return cleanVin[8] === expectedCheckDigit
}

const getVINValidationMessage = (vin: string): string => {
  if (!vin) return ""
  const cleanVin = vin.replace(/\s/g, "").toUpperCase()
  if (cleanVin.length === 0) return ""
  if (cleanVin.length < 17) return `VIN must be 17 characters (currently ${cleanVin.length})`
  if (cleanVin.length > 17) return "VIN cannot be more than 17 characters"
  const invalidChars = /[IOQ]/
  if (invalidChars.test(cleanVin)) return "VIN cannot contain letters I, O, or Q"
  const validChars = /^[A-HJ-NPR-Z0-9]{17}$/
  if (!validChars.test(cleanVin)) return "VIN can only contain letters A-H, J-N, P-R, S-Z and numbers 0-9"
  if (!validateVIN(vin)) return "Invalid VIN check digit"
  return ""
}

// Converts display axle group name to device format
const formatAxleGroupNameForDevice = (name: string, groupNumber: number, deviceType: 'truck' | 'trailer' | 'tractor' = 'truck'): string => {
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

// Converts API axle group name format to display format
const formatApiAxleGroupNameForDisplay = (apiName: string): string => {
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

// Helper function to transform SensorSetupData to API format
const transformToApiConfiguration = async (data: SensorSetupData, deviceSerial: string, deviceId: string): Promise<{ 
  serial: string; 
  configuration: any 
}> => {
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

  // Read actual device values instead of using hardcoded defaults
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

  const configuration = {
    device_type: data.deviceType,
    vin: data.vin || undefined,
    asset_id: data.assetId || undefined,
    baudrate,
    weight_display: weightDisplay,
    sensors,
    groups,
    enw086: deviceSerial.substring(0, 3), // First 3 digits of serial number
    fsk_enabled: data.fskEnabled,
    data_stream_enabled: dataStreamEnabled
  }

  return { serial: deviceSerial, configuration }
}

const AXLE_GROUP_NAMES = ["Steer", "Lift", "Pusher", "Drive", "Tag"]
type SensorSetupScreenRouteProp = RouteProp<RootStackParamList, "SensorSetup">
type SensorSetupScreenNavigationProp = StackNavigationProp<RootStackParamList, "SensorSetup">
type SetupStep = "type" | "vin" | "fsk" | "axleGroups" | "confirm"

const SensorSetupScreen = () => {
  const navigation = useNavigation<SensorSetupScreenNavigationProp>()
  const route = useRoute<SensorSetupScreenRouteProp>()
  const { device: initialDevice } = route.params || {}

  // Use shared device connection (not as owner - DeviceDetailsScreen owns it)
  const {
    device,
    deviceDetails,
    connectionState,
    connectionMessage,
    error,
    isInitialLoading,
    connect,
    refresh,
    isConnected,
    isConnecting,
  } = useDeviceConnection(initialDevice, {
    isOwner: false, // SensorSetupScreen is not the owner
    autoConnect: false, // Don't auto-connect, rely on DeviceDetailsScreen
    autoDisconnect: false, // Don't disconnect when unmounting
  })

  // Use the connected device or fallback to initial device
  const activeDevice = device || initialDevice

  const [currentStep, setCurrentStep] = useState<SetupStep>("type")
  const [setupData, setSetupData] = useState<SensorSetupData>({
    deviceType: "truck",
    vin: "",
    assetId: "",
    axleGroups: [],
    fskEnabled: false,
  })
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isAddingAxleGroup, setIsAddingAxleGroup] = useState(false)
  const [showAxleGroupBottomSheet, setShowAxleGroupBottomSheet] = useState(false)
  const [showDeviceTypeModal, setShowDeviceTypeModal] = useState(false)
  const [editingAxleGroup, setEditingAxleGroup] = useState<AxleGroupConfig | null>(null)
  const [selectedAxleNumber, setSelectedAxleNumber] = useState<number>(1)
  const [selectedAxleName, setSelectedAxleName] = useState<string>("")
  const [selectedSensors, setSelectedSensors] = useState<SensorType[]>([])
  const [hasLoadedDeviceData, setHasLoadedDeviceData] = useState(false)
  const [hasLoadedFskData, setHasLoadedFskData] = useState(false)
  const [showNumberDropdown, setShowNumberDropdown] = useState(false)
  const [showNameDropdown, setShowNameDropdown] = useState(false)
  const [showSensorDropdown, setShowSensorDropdown] = useState(false)
  const [availableSensorOptions, setAvailableSensorOptions] = useState<SensorOption[]>(DEFAULT_SENSOR_OPTIONS)
  const [sensorDataSource, setSensorDataSource] = useState<"api" | "default">("default")
  
  // Permissions using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Connection context to check for ongoing reconnections
  const { isDeviceReconnecting } = useConnection()

  const [showVinScanner, setShowVinScanner] = useState(false)
  const [isPreconfigLoading, setIsPreconfigLoading] = useState(false)
  const [getDevicePorts] = useLazyGetDevicePortsQuery()
  const [createDeviceConfiguration] = useCreateDeviceConfigurationMutation()

  // DEPRECATED: Commenting out existing configuration API hook
  // const [getDeviceLatestConfig] = useLazyGetDeviceLatestConfigurationQuery()

  useEffect(() => {
    if (activeDevice) {
      setSetupData((prev) => ({
        ...prev,
        deviceType: activeDevice.scaleType === "truck" ? "truck" : activeDevice.scaleType === "trailer" ? "trailer" : "tractor",
        assetId: activeDevice.friendlyName || activeDevice.name || "",
        vin: activeDevice.vin || "",
      }))
      // Reset loading flags when device changes
      setHasLoadedFskData(false)
    }
    return () => {
      if (activeDevice?.id) {
        console.log(`SensorSetupScreen unmounting, cancelling operations for device: ${activeDevice.name}`)
        BleManager.cancelDeviceOperations(activeDevice.id)
      }
    }
  }, [activeDevice])

  useEffect(() => {
    if (currentStep === "axleGroups" && activeDevice && !hasLoadedDeviceData && !isLoading) {
      loadDeviceData()
    }
    if (currentStep === "fsk" && activeDevice?.supportsFsk && !hasLoadedFskData && !isLoading) {
      loadFskSettings()
    }
  }, [currentStep, activeDevice, hasLoadedDeviceData, hasLoadedFskData])

  // Load FSK settings from device
  const loadFskSettings = async () => {
    if (!activeDevice?.supportsFsk) return
    
    try {
      setIsLoading(true)
      
      // Wait for shared connection to be established (don't trigger new connection)
      let retryCount = 0
      const maxRetries = 10 // Wait up to 5 seconds (500ms * 10)
      
      while (!isConnected && retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 500))
        retryCount++
      }

      if (!isConnected) {
        throw new Error("Device connection not available. Please ensure device is connected from Device Details screen.")
      }
      
      const fskSettings = await BleManager.readFskSettings(activeDevice.id)
      
      if (fskSettings) {
        setSetupData((prev) => ({
          ...prev,
          fskEnabled: fskSettings.fskEnabled,
        }))
      }
      setHasLoadedFskData(true)
    } catch (error) {
      console.error("Failed to load FSK settings:", error)
      const errorMessage = error instanceof Error ? error.message : "Unknown error"
      const isTimeoutError = errorMessage.includes("Device connection not available")
      
      if (isTimeoutError) {
        Alert.alert(
          "Connection Error", 
          "Unable to access device connection. Please return to the Device Details screen and ensure the device is connected, then try again.",
          [
            {
              text: "Go Back",
              onPress: () => navigation.goBack()
            },
            {
              text: "Continue with Defaults",
              onPress: () => setHasLoadedFskData(true)
            }
          ]
        )
      } else {
        // Continue with default FSK settings for other errors
        setHasLoadedFskData(true)
      }
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    console.log("[SensorSetupScreen] Current permissions:", permissions)
    console.log("[SensorSetupScreen] sensorSetupRead:", permissions.sensorSetupRead)
    console.log("[SensorSetupScreen] permissionsLoading:", permissionsLoading)
    
    // Only check permissions after they've finished loading
    if (!permissionsLoading) {
      // Check permissions and redirect if no read access
      if (!permissions.sensorSetupRead) {
        console.log("[SensorSetupScreen] Permission denied - showing alert")
        Alert.alert(
          "Permission Denied",
          getPermissionErrorMessage("sensorSetupRead"),
          [
            {
              text: "OK",
              onPress: () => navigation.goBack(),
            },
          ],
          { cancelable: false },
        )
      } else {
        console.log("[SensorSetupScreen] Permission granted - access allowed")
      }
    }
  }, [permissions.sensorSetupRead, permissionsLoading])

  // Load device data and update setup state
  const loadDeviceData = async () => {
    if (!activeDevice) return
    try {
      setIsLoading(true)
      // Try to fetch device ports from API using RTK Query
      let apiPortsData: ApiPortsResponse | null = null
      try {
        console.log(`Fetching device ports for serial number: ${activeDevice.serialNumber}`)
        const portsResponse = await getDevicePorts(activeDevice.serialNumber).unwrap()
        if (portsResponse) {
          apiPortsData = portsResponse
          console.log("Successfully fetched device ports from API:", apiPortsData)
          if (apiPortsData && apiPortsData.ports && apiPortsData.ports.length > 0) {
            const apiSensorOptions = createSensorOptionsFromApiPorts(apiPortsData.ports)
            if (apiSensorOptions.length > 1) {
              console.log("Using API-based sensor options:", apiSensorOptions)
              setAvailableSensorOptions(apiSensorOptions)
              setSensorDataSource("api")
            } else {
              console.log("No valid sensor options created from API ports, using default sensors")
              setAvailableSensorOptions(DEFAULT_SENSOR_OPTIONS)
              setSensorDataSource("default")
            }
          } else {
            console.log("No ports found in API response, using default sensors")
            setAvailableSensorOptions(DEFAULT_SENSOR_OPTIONS)
            setSensorDataSource("default")
          }
        } else {
          console.log("No data returned from API, using default sensors")
          setAvailableSensorOptions(DEFAULT_SENSOR_OPTIONS)
          setSensorDataSource("default")
        }
      } catch (error) {
        console.error("Failed to fetch device ports from API:", error)
        console.log("Falling back to default sensor options due to API failure")
        setAvailableSensorOptions(DEFAULT_SENSOR_OPTIONS)
        setSensorDataSource("default")
      }
      
      // Wait for shared connection to be established (don't trigger new connection)
      let retryCount = 0
      const maxRetries = 10 // Wait up to 5 seconds (500ms * 10)
      
      while (!isConnected && retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 500))
        retryCount++
      }

      if (!isConnected) {
        throw new Error("Device connection not available. Please ensure device is connected from Device Details screen.")
      }
      
      const details = await BleManager.readDeviceDetails(activeDevice.id)
      const existingAxleGroups: AxleGroupConfig[] = []
      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            activeDevice.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            configUuid,
          )
          let sensorBitfield = 0
          if (configValue) {
            const bytes = BleManager.decodeBase64ToBytes(configValue)
            if (bytes.length > 0) {
              sensorBitfield = bytes[0]
            }
          }
          if (sensorBitfield === 0) continue
          const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
          const nameValue = await BleManager.readCharacteristic(activeDevice.id, BleConstants.IWEIGH_SERVICE_UUID, nameUuid)
          let axleName = `Axle ${groupNumber}`
          if (nameValue) {
            const bytes = BleManager.decodeBase64ToBytes(nameValue)
            const rawName = String.fromCharCode(...bytes.filter((b) => b > 0 && b < 127)).trim()
            if (rawName && rawName.length > 0) {
              const cleanName = rawName.replace(/\d+$/, "").trim()
              axleName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
            }
          }
          const isConfiguredName =
            axleName &&
            axleName.trim() &&
            axleName !== `Axle ${groupNumber}` &&
            axleName !== "Axle" &&
            !axleName.match(/^axle #\d*$/i) &&
            axleName.length > 0
          if (isConfiguredName) {
            const sensors = decodeSensorBitfield(sensorBitfield, availableSensorOptions)
            existingAxleGroups.push({
              groupNumber,
              name: axleName,
              sensors,
              sensorBitfield,
            })
          }
        } catch (error) {
          console.error(`Error reading axle group ${groupNumber}:`, error)
        }
      }
      setSetupData((prev) => ({
        ...prev,
        vin: prev.vin || details.vin || activeDevice.vin || "",
        axleGroups: existingAxleGroups,
      }))
      setHasLoadedDeviceData(true
      )
    } catch (error) {
      console.error("Failed to load device data:", error)
      const errorMessage = error instanceof Error ? error.message : "Unknown error"
      const isTimeoutError = errorMessage.includes("Device connection not available")
      
      if (isTimeoutError) {
        Alert.alert(
          "Connection Error", 
          "Unable to access device connection. Please return to the Device Details screen and ensure the device is connected, then try again.",
          [
            {
              text: "Go Back",
              onPress: () => navigation.goBack()
            },
            {
              text: "Continue without Data",
              onPress: () => setHasLoadedDeviceData(true)
            }
          ]
        )
      } else {
        // For other errors, continue without existing data
        setHasLoadedDeviceData(true)
      }
    } finally {
      setIsLoading(false)
    }
  }

  // Helper function to check if connection is available through shared connection
  const ensureConnection = async (): Promise<boolean> => {
    if (!activeDevice?.id) return false
    
    // Only check if connected through shared connection - don't attempt independent connections
    if (!isConnected) {
      console.log(`Device ${activeDevice.name} not connected through shared connection`)
      return false
    }
    
    return true
  }

  const getStepIndex = (step: SetupStep): number => {
    // Dynamic steps based on device FSK support
    const steps: SetupStep[] = activeDevice?.supportsFsk 
      ? ["type", "vin", "fsk", "axleGroups", "confirm"]
      : ["type", "vin", "axleGroups", "confirm"]
    return steps.indexOf(step)
  }

  const canContinue = useCallback((): boolean => {
    switch (currentStep) {
      case "type":
        return !!setupData.deviceType
      case "vin":
        return setupData.vin.length > 0 && validateVIN(setupData.vin)
      case "fsk":
        return !isLoading // FSK step should wait for loading to complete
      case "axleGroups":
        return !isLoading && hasLoadedDeviceData
      case "confirm":
        return true
      default:
        return false
    }
  }, [currentStep, setupData, isLoading, hasLoadedDeviceData])

  const canGoBack = useCallback((): boolean => {
    return getStepIndex(currentStep) > 0
  }, [currentStep])

  const handleContinue = () => {
    const steps: SetupStep[] = device?.supportsFsk 
      ? ["type", "vin", "fsk", "axleGroups", "confirm"]
      : ["type", "vin", "axleGroups", "confirm"]
    const currentIndex = getStepIndex(currentStep)
    if (currentIndex < steps.length - 1) {
      setCurrentStep(steps[currentIndex + 1])
    } else {
      handleSaveToDevice()
    }
  }

  const handleBack = () => {
    const steps: SetupStep[] = device?.supportsFsk 
      ? ["type", "vin", "fsk", "axleGroups", "confirm"]
      : ["type", "vin", "axleGroups", "confirm"]
    const currentIndex = getStepIndex(currentStep)
    if (currentIndex > 0) {
      setCurrentStep(steps[currentIndex - 1])
    } else {
      navigation.goBack()
    }
  }

  // Handle VIN scanner
  const handleOpenVinScanner = () => {
    setShowVinScanner(true)
  }

  const handleVinScanned = (scannedVin: string) => {
    setSetupData((prev: SensorSetupData) => ({ ...prev, vin: scannedVin }))
    setShowVinScanner(false)
  }

  const handleCloseVinScanner = () => {
    setShowVinScanner(false)
  }

  // Save configuration to device
  const handleSaveToDevice = async (dataToSave?: SensorSetupData) => {
    const data = dataToSave || setupData
    if (!activeDevice) {
      Alert.alert("Error", "No device selected")
      return
    }

    setIsSaving(true)
    try {
      console.log("Saving configuration to device:", {
        deviceType: data.deviceType,
        vin: data.vin,
        assetId: data.assetId,
        axleGroupsCount: data.axleGroups.length,
        axleGroups: data.axleGroups.map((ag) => ({
          number: ag.groupNumber,
          name: ag.name,
          deviceName: formatAxleGroupNameForDevice(ag.name, ag.groupNumber),
          sensorCount: ag.sensors.length,
          bitfield: `0x${ag.sensorBitfield.toString(16).padStart(2, "0")}`,
        })),
      })
      
      // First, save configuration to API
      console.log("Saving configuration to API...")
      const apiPayload = await transformToApiConfiguration(data, activeDevice.serialNumber || activeDevice.id, activeDevice.id)
      console.log("API payload:", JSON.stringify(apiPayload, null, 2))
      
      try {
        const apiResult = await createDeviceConfiguration(apiPayload).unwrap()
        console.log("Configuration saved to API successfully:", apiResult)
      } catch (apiError) {
        console.error("Failed to save configuration to API:", apiError)
        throw new Error(`Failed to save configuration to server: ${apiError instanceof Error ? apiError.message : "Unknown error"}`)
      }
      
      // Only proceed to save to device if API call was successful
      console.log("API save successful, proceeding to save to device...")
      
      // Wait for shared connection to be established (don't trigger new connection)
      let retryCount = 0
      const maxRetries = 10 // Wait up to 5 seconds (500ms * 10)
      
      while (!isConnected && retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 500))
        retryCount++
      }

      if (!isConnected) {
        throw new Error("Device connection not available. Please ensure device is connected from Device Details screen.")
      }
      
      // Write VIN, asset ID, and scale type
      if (data.vin && data.vin.trim()) {
        await BleManager.writeCharacteristic(
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.VIN_UUID,
          data.vin.trim(),
        )
      }
      if (data.assetId && data.assetId.trim()) {
        const assetIdBytes = new TextEncoder().encode(data.assetId.padEnd(15, "\0").substring(0, 15))
        await BleManager.writeCharacteristic(
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.FRIENDLY_NAME_UUID,
          assetIdBytes,
        )
      }
      const scaleTypeValue = data.deviceType === "truck" ? 0 : data.deviceType === "trailer" ? 1 : 2
      await BleManager.writeCharacteristic(
        activeDevice.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.SCALE_TYPE_UUID,
        new Uint8Array([scaleTypeValue]),
      )

      // Write FSK settings if device supports FSK
      if (activeDevice.supportsFsk && data.fskEnabled !== undefined) {
        const fskEnabledBytes = new Uint8Array([data.fskEnabled ? 1 : 0])
        await BleManager.writeCharacteristic(
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.FSK_ENABLED_UUID,
          fskEnabledBytes,
        )
      }
      // Get current axle groups configured on the device
      const deviceAxleGroups = new Set<number>()
      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            activeDevice.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            configUuid,
          )
          let sensorBitfield = 0
          if (configValue) {
            const bytes = BleManager.decodeBase64ToBytes(configValue)
            if (bytes.length > 0) {
              sensorBitfield = bytes[0]
            }
          }
          if (sensorBitfield !== 0) {
            deviceAxleGroups.add(groupNumber)
          }
        } catch (error) {
          console.error(`Error reading axle group ${groupNumber} config:`, error)
        }
      }
      // Write current axle group configurations
      for (const axleGroup of data.axleGroups) {
        // Convert display name to device name for writing to device
        const deviceName = formatAxleGroupNameForDevice(axleGroup.name, axleGroup.groupNumber)
        console.log(
          `Writing axle group ${axleGroup.groupNumber}: display name "${axleGroup.name}" -> device name "${deviceName}"`,
        )
        const nameUuid = BleConstants.getAxleGroupNameUuid(axleGroup.groupNumber)
        await BleManager.writeCharacteristic(activeDevice.id, BleConstants.IWEIGH_SERVICE_UUID, nameUuid, deviceName)
        const configUuid = BleConstants.getAxleGroupConfigUuid(axleGroup.groupNumber)
        await BleManager.writeCharacteristic(
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          configUuid,
          new Uint8Array([axleGroup.sensorBitfield]),
        )
        deviceAxleGroups.delete(axleGroup.groupNumber)
      }
      // Clear configurations for removed axle groups
      for (const removedGroupNumber of deviceAxleGroups) {
        const configUuid = BleConstants.getAxleGroupConfigUuid(removedGroupNumber)
        await BleManager.writeCharacteristic(
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          configUuid,
          new Uint8Array([0x00]),
        )
        const defaultName = `axle #${removedGroupNumber}`
        const nameUuid = BleConstants.getAxleGroupNameUuid(removedGroupNumber)
        await BleManager.writeCharacteristic(activeDevice.id, BleConstants.IWEIGH_SERVICE_UUID, nameUuid, defaultName)
      }
      const updatedDevice = {
        ...activeDevice,
        scaleType: data.deviceType,
        vin: data.vin.trim(),
        friendlyName: data.assetId.trim(),
        name: data.assetId.trim() || activeDevice.name,
        isConfigured: true,
      }
      
      // Update device cache and refresh global device list
      await BleManager.updateDeviceInCache(activeDevice.id, updatedDevice)
      
      try {
        // Also refresh the global device list for scan screen
        await BleManager.refreshDevices()
        console.log("Device cache updated after sensor setup save")
      } catch (refreshError) {
        console.warn("Failed to refresh device after sensor setup save:", refreshError)
      }
      
      // Refresh the shared device connection before showing the alert
      // This ensures DeviceDetailsScreen has updated data when user navigates back
      try {
        if (refresh) {
          await refresh()
          console.log("Shared device connection refreshed after sensor setup save")
        }
      } catch (refreshError) {
        console.warn("Failed to refresh shared connection:", refreshError)
      }
      
      Alert.alert("Configuration Saved", "Sensor setup has been saved to the device successfully.", [
        {
          text: "OK",
          onPress: () => {
            navigation.goBack()
          },
        },
      ])
    } catch (error) {
      console.error("Save to device failed:", error)
      Alert.alert(
        "Save Failed",
        `Failed to save configuration: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: () => handleSaveToDevice(data) },
        ],
      )
    } finally {
      setIsSaving(false)
    }
  }

  const addAxleGroup = async () => {
    setIsAddingAxleGroup(true)
    await new Promise((resolve) => setTimeout(resolve, 300))
    const usedNumbers = setupData.axleGroups.map((ag) => ag.groupNumber)
    const nextNumber = Array.from({ length: 7 }, (_, i) => i + 1).find((n) => !usedNumbers.includes(n)) || 1
    setSelectedAxleNumber(nextNumber)
    setSelectedAxleName("")
    setSelectedSensors([])
    setEditingAxleGroup(null)
    setIsAddingAxleGroup(false)
    setShowAxleGroupBottomSheet(true)
  }

  const editAxleGroup = (axleGroup: AxleGroupConfig) => {
    setSelectedAxleNumber(axleGroup.groupNumber)
    // Use the display name from the axle group for editing
    setSelectedAxleName(axleGroup.name)
    setSelectedSensors(axleGroup.sensors)
    setEditingAxleGroup(axleGroup)
    setShowAxleGroupBottomSheet(true)
  }

  const saveAxleGroup = () => {
    if (!selectedAxleName || selectedSensors.length === 0) {
      Alert.alert("Error", "Please select an axle group name and at least one sensor.")
      return
    }
    const sensorBitfield = selectedSensors.reduce((bitfield, sensorType) => {
      const sensor = availableSensorOptions.find((s: SensorOption) => s.id === sensorType)
      return bitfield | (sensor?.bitfield || 0)
    }, 0)
    const newAxleGroup: AxleGroupConfig = {
      groupNumber: selectedAxleNumber,
      name: selectedAxleName,
      sensors: selectedSensors,
      sensorBitfield,
    }
    if (editingAxleGroup) {
      setSetupData((prev: SensorSetupData) => ({
        ...prev,
        axleGroups: prev.axleGroups.map((ag: AxleGroupConfig) =>
          ag.groupNumber === editingAxleGroup.groupNumber ? newAxleGroup : ag,
        ),
      }))
    } else {
      setSetupData((prev: SensorSetupData) => ({
        ...prev,
        axleGroups: [...prev.axleGroups, newAxleGroup],
      }))
    }
    setShowAxleGroupBottomSheet(false)
  }

  const removeAxleGroup = (groupNumber: number) => {
    Alert.alert("Remove Axle Group", "Are you sure you want to remove this axle group?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          setSetupData((prev: SensorSetupData) => ({
            ...prev,
            axleGroups: prev.axleGroups.filter((ag: AxleGroupConfig) => ag.groupNumber !== groupNumber),
          }))
        },
      },
    ])
  }

  const toggleSensor = (sensorType: SensorType) => {
    if (sensorType === "all") {
      if (selectedSensors.includes("all")) {
        setSelectedSensors([])
      } else {
        setSelectedSensors(["all"])
      }
    } else {
      const newSensors = selectedSensors.filter((s: SensorType) => s !== "all")
      if (newSensors.includes(sensorType)) {
        setSelectedSensors(newSensors.filter((s: SensorType) => s !== sensorType))
      } else {
        setSelectedSensors([...newSensors, sensorType])
      }
    }
  }

  const getSensorDisplayText = (sensors: SensorType[]): string => {
    if (sensors.includes("all")) {
      return "All"
    }
    return sensors
      .filter((sensorType) => sensorType !== "all")
      .map((sensorType) => availableSensorOptions.find((s: SensorOption) => s.id === sensorType)?.label)
      .filter(Boolean)
      .join(", ")
  }

  const getAvailableAxleNumbers = (): number[] => {
    const usedNumbers = setupData.axleGroups
      .filter((ag) => (editingAxleGroup ? ag.groupNumber !== editingAxleGroup.groupNumber : true))
      .map((ag) => ag.groupNumber)
    const available = Array.from({ length: 7 }, (_, i) => i + 1).filter((n) => !usedNumbers.includes(n))
    if (available.length === 0 && editingAxleGroup) {
      return [editingAxleGroup.groupNumber]
    }
    return available.length > 0 ? available : []
  }

  const getAvailableAxleNames = (): string[] => {
    // Get axle groups from the service based on device type
    const deviceType = setupData.deviceType || 'truck'
    const availableAxleGroups = AxleGroupsService.getDisplayNamesForDeviceType(deviceType)
    
    // If no data from service, fall back to hardcoded names for backward compatibility
    const allAvailableNames = availableAxleGroups.length > 0 ? availableAxleGroups : AXLE_GROUP_NAMES
    
    const usedNames = setupData.axleGroups
      .filter((ag) => (editingAxleGroup ? ag.groupNumber !== editingAxleGroup.groupNumber : true))
      .map((ag) => ag.name)
    const available = allAvailableNames.filter((name) => !usedNames.includes(name))
    // If editing, ensure the current name is available for selection
    if (editingAxleGroup && !available.includes(editingAxleGroup.name)) {
      available.push(editingAxleGroup.name)
    }
    return available.length > 0 ? available : allAvailableNames
  }

  const renderProgressBar = () => {
    // Dynamic steps based on device FSK support
    const steps = device?.supportsFsk 
      ? ["Type", "VIN", "FSK", "Axle Groups", "Confirm"]
      : ["Type", "VIN", "Axle Groups", "Confirm"]
    const currentIndex = getStepIndex(currentStep)
    return (
      <View style={styles.progressContainer}>
        {steps.map((step, index) => (
          <View key={step} style={styles.progressStep}>
            <TouchableOpacity
              style={[styles.progressCircle, index <= currentIndex && styles.progressCircleActive]}
              onPress={() => {
                if (index < currentIndex) {
                  const stepNames: SetupStep[] = device?.supportsFsk 
                    ? ["type", "vin", "fsk", "axleGroups", "confirm"]
                    : ["type", "vin", "axleGroups", "confirm"]
                  setCurrentStep(stepNames[index])
                }
              }}
              disabled={index > currentIndex}
            >
              {index < currentIndex ? (
                <Text style={styles.progressCheckmark}>✓</Text>
              ) : (
                <Text style={[styles.progressNumber, index <= currentIndex && styles.progressNumberActive]}>
                  {index + 1}
                </Text>
              )}
            </TouchableOpacity>
            <Text style={[styles.progressLabel, index <= currentIndex && styles.progressLabelActive]}>{step}</Text>
            {index < steps.length - 1 && (
              <View style={[styles.progressLine, index < currentIndex && styles.progressLineActive]} />
            )}
          </View>
        ))}
      </View>
    )
  }

  const renderCard = (title: string, children: React.ReactNode) => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  )

  const renderTypeStep = () => (
    <ScrollView style={styles.stepContainer} showsVerticalScrollIndicator={false}>
      {renderCard(
        "Device Type",
        <>
          <Text style={styles.cardDescription}>Select the type of vehicle this device will be installed on.</Text>
          <TouchableOpacity style={styles.selectionButton} onPress={() => setShowDeviceTypeModal(true)}>
            <View style={styles.selectionButtonContent}>
              <Text style={styles.selectionButtonText}>
                {setupData.deviceType
                  ? setupData.deviceType.charAt(0).toUpperCase() + setupData.deviceType.slice(1)
                  : "Select device type"}
              </Text>
              <Text style={styles.selectionButtonArrow}>▼</Text>
            </View>
          </TouchableOpacity>
          {setupData.deviceType && (
            <View style={styles.infoBox}>
              <Text style={styles.infoBoxText}>
                {setupData.deviceType === "truck" && "Truck: Single vehicle configuration"}
                {setupData.deviceType === "trailer" && "Trailer: Can be linked to tractor units"}
                {setupData.deviceType === "tractor" && "Tractor: Can pull multiple trailers"}
              </Text>
            </View>
          )}
        </>,
      )}
      <AppModal
        visible={showDeviceTypeModal}
        onRequestClose={() => setShowDeviceTypeModal(false)}
        overlayStyle={styles.modalOverlay}
        contentStyle={styles.modalContent}
      >
        <Text style={styles.modalTitle}>Select Device Type</Text>
        {["truck", "trailer", "tractor"].map((type) => (
          <ModalOption
            key={type}
            label={type.charAt(0).toUpperCase() + type.slice(1)}
            selected={setupData.deviceType === type}
            onPress={() => {
              setSetupData((prev: SensorSetupData) => ({
                ...prev,
                deviceType: type as "truck" | "trailer" | "tractor",
              }))
              setShowDeviceTypeModal(false)
            }}
            optionStyle={styles.modalOption}
            optionTextStyle={styles.modalOptionText}
          />
        ))}
      </AppModal>
    </ScrollView>
  )

  const renderVinStep = () => (
    <ScrollView style={styles.stepContainer} showsVerticalScrollIndicator={false}>
      {renderCard(
        "Vehicle Information",
        <>
          <Text style={styles.fieldLabel}>Vehicle VIN</Text>
          <View style={styles.inputContainer}>
            <TextInput
              style={[
                styles.textInput,
                setupData.vin.length > 0 && !validateVIN(setupData.vin) && styles.textInputError,
              ]}
              value={setupData.vin}
              onChangeText={(text) => setSetupData((prev: SensorSetupData) => ({ ...prev, vin: text }))}
              placeholder="Enter VIN..."
              placeholderTextColor="#6A7283"
              maxLength={17}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <TouchableOpacity style={styles.barcodeButton} onPress={handleOpenVinScanner}>
              <Text style={styles.barcodeIcon}>𝄃𝄃𝄂𝄂𝄀𝄁𝄃𝄂𝄂𝄃</Text>
            </TouchableOpacity>
          </View>
          {setupData.vin.length > 0 && (
            <Text
              style={[
                styles.fieldHelper,
                validateVIN(setupData.vin) ? styles.fieldHelperSuccess : styles.fieldHelperError,
              ]}
            >
              {validateVIN(setupData.vin)
                ? "✓ Valid VIN"
                : getVINValidationMessage(setupData.vin) || "Enter the 17-character vehicle identification number"}
            </Text>
          )}
          {setupData.vin.length === 0 && (
            <Text style={styles.fieldHelper}>Enter the 17-character vehicle identification number</Text>
          )}
          <Text style={styles.fieldLabel}>Asset Identifier</Text>
          <TextInput
            style={styles.textInput}
            value={setupData.assetId}
            onChangeText={(text) => setSetupData((prev: SensorSetupData) => ({ ...prev, assetId: text }))}
            placeholder="Enter friendly name..."
            placeholderTextColor="#6A7283"
            maxLength={20}
            autoCorrect={false}
          />
          <Text style={styles.fieldHelper}>Optional friendly name to help identify this vehicle in the app</Text>
        </>,
      )}
    </ScrollView>
  )

  const renderFskStep = () => (
    <ScrollView style={styles.stepContainer} showsVerticalScrollIndicator={false}>
      {renderCard(
        "FSK Settings",
        <>
          <Text style={styles.cardDescription}>
            Configure FSK (Frequency Shift Keying) settings for this iWeigh device. FSK enables wireless communication between tractor and trailer units.
          </Text>
          {isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#1D4185" />
              <Text style={styles.loadingText}>Loading FSK settings...</Text>
              <Text style={styles.loadingSubtext}>Reading current FSK configuration from device</Text>
            </View>
          ) : (
            <>
              <SettingSwitch
                label="Enable FSK Communication"
                description="Enable FSK radio communication between vehicles"
                value={!!setupData.fskEnabled}
                onValueChange={(value) => 
                  setSetupData((prev: SensorSetupData) => ({ 
                    ...prev, 
                    fskEnabled: value 
                  }))
                }
                trackColor={{ false: "#E5E5E5", true: "#41851d" }}
                thumbColor="#FFFFFF"
                styles={settingStyles}
              />
            </>
          )}
        </>,
      )}
    </ScrollView>
  )

  const renderAxleGroupsStep = () => (
    <ScrollView style={styles.stepContainer} showsVerticalScrollIndicator={false}>
      {renderCard(
        "Axle Groups Configuration",
        <>
          <Text style={styles.cardDescription}>
            Configure axle groups and their associated sensors. Each group represents a set of axles with similar
            characteristics.
          </Text>
          {isLoading && !hasLoadedDeviceData && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#1D4185" />
              <Text style={styles.loadingText}>Loading device configuration...</Text>
              <Text style={styles.loadingSubtext}>Reading existing axle group settings from device</Text>
            </View>
          )}
          {hasLoadedDeviceData && (
            <>
              {setupData.axleGroups.length === 0 && (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyStateText}>No axle groups configured</Text>
                  <Text style={styles.emptyStateSubtext}>Add your first axle group to get started</Text>
                </View>
              )}
              {setupData.axleGroups
                .sort((a, b) => a.groupNumber - b.groupNumber)
                .map((axleGroup: AxleGroupConfig) => (
                  <AxleGroupCard
                    key={axleGroup.groupNumber}
                    axleGroup={axleGroup}
                    onEdit={() => editAxleGroup(axleGroup)}
                    onRemove={() => removeAxleGroup(axleGroup.groupNumber)}
                    getSensorDisplayText={getSensorDisplayText}
                    styles={styles}
                  />
                ))}
              <TouchableOpacity
                style={[styles.addAxleButton, isAddingAxleGroup && styles.addAxleButtonDisabled]}
                onPress={addAxleGroup}
                disabled={isAddingAxleGroup || getAvailableAxleNumbers().length === 0}
              >
                {isAddingAxleGroup ? (
                  <>
                    <ActivityIndicator size="small" color="#1D4185" style={{ marginRight: 8 }} />
                    <Text style={styles.addAxleButtonText}>Loading...</Text>
                  </>
                ) : getAvailableAxleNumbers().length === 0 ? (
                  <>
                    <Text style={styles.addAxleButtonText}>All Axle Groups Configured</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.addAxleButtonIcon}>+</Text>
                    <Text style={styles.addAxleButtonText}>Add Axle Group</Text>
                  </>
                )}
              </TouchableOpacity>
            </>
          )}
        </>,
      )}
      <Modal
        visible={showAxleGroupBottomSheet}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAxleGroupBottomSheet(false)}
      >
        <View style={styles.bottomSheetOverlay}>
          <View style={styles.bottomSheet}>
            <View style={styles.bottomSheetHeader}>
              <Text style={styles.bottomSheetTitle}>{editingAxleGroup ? "Edit Axle Group" : "Add Axle Group"}</Text>
              <TouchableOpacity style={styles.bottomSheetClose} onPress={() => closeBottomSheet()}>
                <Text style={styles.bottomSheetCloseText}>×</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.bottomSheetContent}>
              <View style={styles.dropdownSection}>
                <Text style={styles.dropdownLabel}>Axle Group Number</Text>
                <TouchableOpacity
                  style={styles.dropdownButton}
                  onPress={() => setShowNumberDropdown(!showNumberDropdown)}
                >
                  <Text style={styles.dropdownButtonText}>
                    {selectedAxleNumber ? `Group ${selectedAxleNumber}` : "Select group number"}
                  </Text>
                  <Text style={styles.dropdownArrow}>{showNumberDropdown ? "▲" : "▼"}</Text>
                </TouchableOpacity>
                {showNumberDropdown && (
                  <ScrollView style={styles.dropdownList} nestedScrollEnabled={true}>
                    {getAvailableAxleNumbers().map((number) => (
                      <TouchableOpacity
                        key={number}
                        style={[
                          styles.dropdownListItem,
                          selectedAxleNumber === number && styles.dropdownListItemSelected,
                        ]}
                        onPress={() => {
                          setSelectedAxleNumber(number)
                          setShowNumberDropdown(false)
                        }}
                      >
                        <Text
                          style={[
                            styles.dropdownListItemText,
                            selectedAxleNumber === number && styles.dropdownListItemTextSelected,
                          ]}
                        >
                          Group {number}
                        </Text>
                        {selectedAxleNumber === number && <Text style={styles.dropdownCheckmark}>✓</Text>}
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </View>
              <View style={styles.dropdownSection}>
                <Text style={styles.dropdownLabel}>Axle Group Name</Text>
                <TouchableOpacity style={styles.dropdownButton} onPress={() => setShowNameDropdown(!showNameDropdown)}>
                  <Text style={styles.dropdownButtonText}>{selectedAxleName || "Select group name"}</Text>
                  <Text style={styles.dropdownArrow}>{showNameDropdown ? "▲" : "▼"}</Text>
                </TouchableOpacity>
                {showNameDropdown && (
                  <ScrollView style={styles.dropdownList} nestedScrollEnabled={true}>
                    {getAvailableAxleNames().map((name) => (
                      <TouchableOpacity
                        key={name}
                        style={[styles.dropdownListItem, selectedAxleName === name && styles.dropdownListItemSelected]}
                        onPress={() => {
                          setSelectedAxleName(name)
                          setShowNameDropdown(false)
                        }}
                      >
                        <Text
                          style={[
                            styles.dropdownListItemText,
                            selectedAxleName === name && styles.dropdownListItemTextSelected,
                          ]}
                        >
                          {name}
                        </Text>
                        {selectedAxleName === name && <Text style={styles.dropdownCheckmark}>✓</Text>}
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </View>
              <View style={styles.dropdownSection}>
                <Text style={styles.dropdownLabel}>Sensors</Text>
                <TouchableOpacity
                  style={styles.dropdownButton}
                  onPress={() => setShowSensorDropdown(!showSensorDropdown)}
                >
                  <Text style={styles.dropdownButtonText}>
                    {selectedSensors.length > 0
                      ? `${selectedSensors.length} sensor${selectedSensors.length === 1 ? "" : "s"} selected`
                      : "Select sensors"}
                  </Text>
                  <Text style={styles.dropdownArrow}>{showSensorDropdown ? "▲" : "▼"}</Text>
                </TouchableOpacity>
                {showSensorDropdown && (
                  <ScrollView style={styles.dropdownList} nestedScrollEnabled={true}>
                    {availableSensorOptions.map((sensor) => (
                      <TouchableOpacity
                        key={sensor.id}
                        style={[
                          styles.dropdownListItem,
                          selectedSensors.includes(sensor.id) && styles.dropdownListItemSelected,
                        ]}
                        onPress={() => toggleSensor(sensor.id)}
                      >
                        <View style={styles.sensorDropdownContent}>
                          <View style={styles.sensorDropdownLeft}>
                            <View
                              style={[
                                styles.sensorCheckbox,
                                selectedSensors.includes(sensor.id) && styles.sensorCheckboxSelected,
                              ]}
                            >
                              {selectedSensors.includes(sensor.id) && <Text style={styles.sensorCheckmark}>✓</Text>}
                            </View>
                            <Text
                              style={[
                                styles.dropdownListItemText,
                                selectedSensors.includes(sensor.id) && styles.dropdownListItemTextSelected,
                              ]}
                            >
                              {sensor.label}
                            </Text>
                          </View>
                          <Text style={styles.sensorBitfieldText}>
                            (0x{sensor.bitfield.toString(16).padStart(2, "0")})
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </View>
              {selectedSensors.length > 0 && (
                <View style={styles.selectedSensorsSummary}>
                  <Text style={styles.selectedSensorsTitle}>Selected Sensors:</Text>
                  <Text style={styles.selectedSensorsText}>{getSensorDisplayText(selectedSensors)}</Text>
                </View>
              )}
            </ScrollView>
            <TouchableOpacity
              style={[
                styles.bottomSheetSaveButton,
                (!selectedAxleName || selectedSensors.length === 0) && styles.bottomSheetSaveButtonDisabled,
              ]}
              onPress={saveAxleGroup}
              disabled={!selectedAxleName || selectedSensors.length === 0}
            >
              <Text style={styles.bottomSheetSaveButtonText}>
                {editingAxleGroup ? "Update Axle Group" : "Add Axle Group"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  )

  const renderConfirmStep = () => (
    <ScrollView style={styles.stepContainer} showsVerticalScrollIndicator={false}>
      {renderCard(
        "Configuration Summary",
        <>
          <Text style={styles.cardDescription}>Review your configuration before saving to the device.</Text>
          <View style={styles.summarySection}>
            <Text style={styles.summaryLabel}>Device Type</Text>
            <Text style={styles.summaryValue}>
              {setupData.deviceType.charAt(0).toUpperCase() + setupData.deviceType.slice(1)}
            </Text>
          </View>
          <View style={styles.summarySection}>
            <Text style={styles.summaryLabel}>Vehicle VIN</Text>
            <Text style={styles.summaryValue}>{setupData.vin || "Not specified"}</Text>
          </View>
          {setupData.assetId && (
            <View style={styles.summarySection}>
              <Text style={styles.summaryLabel}>Asset Identifier</Text>
              <Text style={styles.summaryValue}>{setupData.assetId}</Text>
            </View>
          )}
          {device?.supportsFsk && (
            <View style={styles.summarySection}>
              <Text style={styles.summaryLabel}>FSK Communication</Text>
              <Text style={styles.summaryValue}>
                {setupData.fskEnabled ? "Enabled" : "Disabled"}
              </Text>
            </View>
          )}
          <View style={styles.summarySection}>
            <Text style={styles.summaryLabel}>Axle Groups ({setupData.axleGroups.length})</Text>
            {setupData.axleGroups.length === 0 ? (
              <Text style={styles.summaryValue}>No axle groups configured</Text>
            ) : (
              setupData.axleGroups
                .sort((a, b) => a.groupNumber - b.groupNumber)
                .map((axleGroup: AxleGroupConfig) => (
                  <View key={axleGroup.groupNumber} style={styles.summaryAxleGroup}>
                    <Text style={styles.summaryAxleTitle}>
                      Group {axleGroup.groupNumber}: {AxleGroupsService.getDisplayForValue(axleGroup.name) || axleGroup.name}
                    </Text>
                    <Text style={styles.summaryAxleSensors}>
                      {getSensorDisplayText(axleGroup.sensors)} (0x
                      {axleGroup.sensorBitfield.toString(16).padStart(2, "0")})
                    </Text>
                  </View>
                ))
            )}
          </View>
          <View style={styles.summarySection}>
            <Text style={styles.summaryLabel}>Sensor Configuration</Text>
            <Text style={styles.summaryValue}>
              {sensorDataSource === "api"
                ? `Device-specific sensors (${availableSensorOptions.length - 1} available)`
                : "Default sensor configuration"}
            </Text>
          </View>
        </>,
      )}
      {device && (
        <View style={styles.deviceInfo}>
          <Text style={styles.deviceInfoTitle}>Target Device</Text>
          <Text style={styles.deviceInfoText}>{device.name}</Text>
          <Text style={styles.deviceInfoSerial}>S/N: {device.serialNumber}</Text>
        </View>
      )}
    </ScrollView>
  )

  const renderCurrentStep = () => {
    switch (currentStep) {
      case "type":
        return renderTypeStep()
      case "vin":
        return renderVinStep()
      case "fsk":
        return renderFskStep()
      case "axleGroups":
        return renderAxleGroupsStep()
      case "confirm":
        return renderConfirmStep()
      default:
        return null
    }
  }

  const closeBottomSheet = () => {
    setShowAxleGroupBottomSheet(false)
    setShowNumberDropdown(false)
    setShowNameDropdown(false)
    setShowSensorDropdown(false)
  }

  const insets = useSafeAreaInsets()

  useEffect(() => {
    if (!device) return
    ;(async () => {
      // DEPRECATED: Removed preconfig loading since we're no longer fetching existing configuration
      // setIsPreconfigLoading(true)
      let finalSensorOptions = DEFAULT_SENSOR_OPTIONS
      let sensorSource: "api" | "default" = "default"

      // Step 1: Fetch device ports to establish available sensors. This is crucial for correctly interpreting the config.
      try {
        console.log(`[Config] Fetching device ports for S/N: ${device.serialNumber}`)
        const portsResponse = await getDevicePorts(device.serialNumber).unwrap()
        if (portsResponse && portsResponse.ports && portsResponse.ports.length > 0) {
          const apiSensorOptions = createSensorOptionsFromApiPorts(portsResponse.ports)
          if (apiSensorOptions.length > 1) {
            console.log("[Config] Using API-based sensor options:", apiSensorOptions)
            finalSensorOptions = apiSensorOptions
            sensorSource = "api"
          } else {
            console.log("[Config] No valid sensor options from API ports, using default.")
          }
        } else {
          console.log("[Config] No ports data from API, using default sensor options.")
        }
      } catch (error) {
        console.error("[Config] Failed to fetch device ports, using default options:", error)
      }

      // Update state for the rest of the component to use these options
      setAvailableSensorOptions(finalSensorOptions)
      setSensorDataSource(sensorSource)

      // Step 2: DEPRECATED - Fetch the latest configuration from the cloud (commented out)
      // This entire block is deprecated and should be removed in future versions
      /*
      try {
        console.log(`[Config] Fetching latest configuration for S/N: ${device.serialNumber}`)
        const response = await getDeviceLatestConfig(device.serialNumber).unwrap()
        console.log("[Config] Fetched device config:", response)

        if (response) {
          // Prepare a detailed summary for the user to review.
          const groupsSummary =
            response.groups
              ?.map(
                (g: any) =>
                  `• ${formatApiAxleGroupNameForDisplay(g.group_name)} (Group #${g.group_number + 1}): ${
                    g.sensor_ports
                      ?.map((p: any) => `${p.type.charAt(0).toUpperCase() + p.type.slice(1)} Port ${p.port + 1}`)
                      .join(", ") || "No sensors"
                  }`,
              )
              .join("\n") || "No groups configured"

          const configSummary =
            `Asset ID: ${response.asset_id || "Not set"}\n` +
            `VIN: ${response.vin || "Not set"}\n` +
            `Device Type: ${response.device_type?.charAt(0).toUpperCase() + response.device_type?.slice(1) || "Not set"}\n\n` +
            `Axle Groups (${response.groups?.length || 0}):\n${groupsSummary}\n\n` +
            `Last Updated: ${response.updated_at ? new Date(new Date(response.updated_at).getTime()).toLocaleString() : "Unknown"}`

          Alert.alert(
            "Configuration Available",
            `An existing configuration was found for this device in the cloud.\n\n${configSummary}\n\nDo you want to apply this configuration to the device?`,
            [
              {
                text: "No, setup manually",
                style: "cancel",
                onPress: () => console.log("[Config] User chose not to apply existing configuration."),
              },
              {
                text: "Yes, apply this config",
                style: "default",
                onPress: async () => {
                  console.log("[Config] User chose to apply existing configuration.")
                  try {
                    // This is the corrected mapping logic.
                    // It interprets the 'port' from the config as an index into the available sensors of that type.
                    const axleGroups = (response.groups || []).map((g: any) => {
                      const displayName = formatApiAxleGroupNameForDisplay(g.group_name)
                      const sensors: SensorType[] = []
                      let sensorBitfield = 0

                      if (g.sensor_ports && Array.isArray(g.sensor_ports)) {
                        // Get available sensors, sorted to ensure consistent indexing.
                        const availableAirSensors = finalSensorOptions
                          .filter((opt) => opt.id.startsWith("air-port-"))
                          .sort((a, b) => a.bitfield - b.bitfield)
                        const availableMechSensors = finalSensorOptions
                          .filter((opt) => opt.id.startsWith("mechanical-port-"))
                          .sort((a, b) => a.bitfield - b.bitfield)

                        for (const sensorPort of g.sensor_ports) {
                          const { type, port } = sensorPort // 'port' is the 0-based index
                          let targetSensor: SensorOption | undefined

                          if (type === "air") {
                            if (port >= 0 && port < availableAirSensors.length) {
                              targetSensor = availableAirSensors[port]
                            }
                          } else if (type === "mech" || type === "mechanical") {
                            if (port >= 0 && port < availableMechSensors.length) {
                              targetSensor = availableMechSensors[port]
                            }
                          }

                          if (targetSensor) {
                            sensors.push(targetSensor.id)
                            sensorBitfield |= targetSensor.bitfield
                          } else {
                            console.warn(
                              `[Config] Could not map sensor port from config: type=${type}, port_index=${port}. It may not be available on this device or the index is out of bounds.`,
                            )
                          }
                        }
                      }

                      console.log(
                        `[Config] Mapped API group: "${g.group_name}" -> display: "${displayName}", sensors:`,
                        sensors,
                        `bitfield: 0x${sensorBitfield.toString(16).padStart(2, "0")}`,
                      )

                      return {
                        groupNumber: (g.group_number || 0) + 1, // API is 0-based, app is 1-based
                        name: displayName,
                        sensors,
                        sensorBitfield,
                      }
                    })

                    console.log("[Config] Final mapped axle groups:", axleGroups)

                    // Create the full new state object
                    const newSetupData = {
                      ...setupData, // Use current setupData as a base
                      deviceType: response.device_type || "truck",
                      vin: response.vin || "",
                      assetId: response.asset_id || "",
                      axleGroups: axleGroups,
                    }

                    // Update the main setup data state
                    setSetupData(newSetupData)

                    // Skip to the confirmation step and trigger the save operation with the new data
                    setCurrentStep("confirm")
                    setTimeout(() => {
                      handleSaveToDevice(newSetupData) // Pass new data directly
                    }, 500)
                  } catch (error) {
                    console.error("[Config] Failed to process and apply existing configuration:", error)
                    Alert.alert(
                      "Configuration Error",
                      "Failed to apply the existing configuration. Please proceed with manual setup.",
                      [{ text: "OK" }],
                    )
                  }
                },
              },
            ],
            { cancelable: false },
          )
        }
      } catch (err: any) {
        // This block handles errors from getDeviceLatestConfig
        if (err?.status === 204) {
          console.log("[Config] No existing configuration found for device, proceeding with manual setup.")
        } else {
          // Log other errors but don't block the user from manual setup
          console.error("[Config] Error fetching device configuration:", err)
        }
      }
      */
      // DEPRECATED: Removed preconfig loading state since we're no longer fetching existing configuration
      // setIsPreconfigLoading(false)
    })()
  }, [device, getDevicePorts]) // DEPRECATED: removed getDeviceLatestConfig from dependencies

  if (!permissions.sensorSetupRead) {
    return null
  }

  // DEPRECATED: Commented out preconfig loading screen since we're no longer fetching existing configuration
  /*
  if (isPreconfigLoading) {
    return (
      <View style={styles.container}>
        <View style={[styles.content, { justifyContent: 'center', alignItems: 'center' }]}>
          <LoadingScreen
            loadingText="Loading device configuration..."
            subtext="Checking for existing preconfig data"
            containerStyle={styles.loadingContainer}
            textStyle={styles.loadingText}
            subtextStyle={styles.loadingSubtext}
            indicatorColor="#1D4185"
          />
        </View>
      </View>
    )
  }
  */

  return (
    <View style={styles.container}>
      {renderProgressBar()}
      <View style={styles.content}>{renderCurrentStep()}</View>
      <View style={[styles.navigationContainer, { paddingBottom: Math.max(20, insets.bottom + 20) }]}>
        {canGoBack() && (
          <TouchableOpacity style={styles.backButton} onPress={handleBack}>
            <Text style={styles.backButtonText}>← BACK</Text>
          </TouchableOpacity>
        )}
        <View style={styles.spacer} />
        <TouchableOpacity
          style={[styles.continueButton, (!canContinue() || isSaving) && styles.continueButtonDisabled]}
          onPress={handleContinue}
          disabled={!canContinue() || isSaving}
        >
          {isSaving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.continueButtonText}>{currentStep === "confirm" ? "SAVE TO DEVICE" : "CONTINUE →"}</Text>
          )}
        </TouchableOpacity>
      </View>
      <VinScanner
        isVisible={showVinScanner}
        onVinScanned={handleVinScanned}
        onClose={handleCloseVinScanner}
      />
    </View>
  )
}

/*
 * FSK Step Implementation:
 * - Added FSK settings step for iWeigh devices that support FSK (device.supportsFsk === true)
 * - The FSK step appears between VIN and Axle Groups steps
 * - Loads current FSK settings from device using BleManager.readFskSettings()
 * - Allows users to enable/disable FSK communication
 * - Saves FSK settings to device using BleManager.writeCharacteristic()
 * - Updates progress bar to include FSK step dynamically
 * - Shows FSK settings in confirmation step
 */

export default SensorSetupScreen
