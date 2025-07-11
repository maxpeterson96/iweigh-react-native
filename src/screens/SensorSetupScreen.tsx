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
import AppModal from "../components/AppModal"
import ModalOption from "../components/ModalOption"
import AxleGroupCard from "../components/AxleGroupCard"
import { useLazyGetDevicePortsQuery, useLazyGetDeviceLatestConfigurationQuery } from "../store/apiSlice"
import AuthenticationService from "../services/AuthenticationService"

// Types defined inline
interface SensorSetupData {
  deviceType: "truck" | "trailer" | "tractor"
  vin: string
  assetId: string
  axleGroups: AxleGroupConfig[]
}

interface AxleGroupConfig {
  groupNumber: number
  name: string
  sensors: SensorType[]
  sensorBitfield: number
}

type SensorType =
  | "all"
  | "air-port-1"
  | "air-port-2"
  | "air-port-3"
  | "mechanical-port-1"
  | "mechanical-port-2"
  | "mechanical-port-3"
  | "mechanical-port-4"

interface SensorOption {
  id: SensorType
  label: string
  bitfield: number
}

interface ApiPort {
  bitfield: number
  port_type: string
}

interface ApiPortsResponse {
  date_time: string
  device_id: string
  firmware_id: string
  id: string
  ports: ApiPort[]
  serial: string
  updated_at: string
}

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

  // Sort ports by bitfield to ensure consistent ordering
  const sortedPorts = [...apiPorts].sort((a, b) => a.bitfield - b.bitfield)

  // Track port counters for each type
  let airPortCounter = 1
  let mechPortCounter = 1

  for (const port of sortedPorts) {
    let sensorType: SensorType | null = null
    let label = ""

    // Map based on port type and assign sequential numbers
    if (port.port_type === "air") {
      if (airPortCounter <= 3) {
        sensorType = `air-port-${airPortCounter}` as SensorType
        label = `Air Sensor #${airPortCounter}`
        airPortCounter++
      }
    } else if (port.port_type === "mech") {
      if (mechPortCounter <= 4) {
        sensorType = `mechanical-port-${mechPortCounter}` as SensorType
        label = `Mechanical Sensor #${mechPortCounter}`
        mechPortCounter++
      }
    }

    if (sensorType && label) {
      sensorOptions.push({
        id: sensorType,
        label: label,
        bitfield: port.bitfield,
      })
      console.log(`Added sensor: ${label} with bitfield 0x${port.bitfield.toString(16).padStart(2, "0")}`)
    } else {
      console.warn(`Skipped unknown port type: ${port.port_type} with bitfield: ${port.bitfield}`)
    }
  }

  // Add "All" option if there are any sensors available
  if (sensorOptions.length > 0) {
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
const formatAxleGroupNameForDevice = (name: string, groupNumber: number): string => {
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

const AXLE_GROUP_NAMES = ["Steer", "Lift", "Pusher", "Drive", "Tag"]

type SensorSetupScreenRouteProp = RouteProp<RootStackParamList, "SensorSetup">
type SensorSetupScreenNavigationProp = StackNavigationProp<RootStackParamList, "SensorSetup">

type SetupStep = "type" | "vin" | "axleGroups" | "confirm"

const SensorSetupScreen = () => {
  const navigation = useNavigation<SensorSetupScreenNavigationProp>()
  const route = useRoute<SensorSetupScreenRouteProp>()
  const { device } = route.params || {}

  const [currentStep, setCurrentStep] = useState<SetupStep>("type")
  const [setupData, setSetupData] = useState<SensorSetupData>({
    deviceType: "truck",
    vin: "",
    assetId: "",
    axleGroups: [],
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
  const [showNumberDropdown, setShowNumberDropdown] = useState(false)
  const [showNameDropdown, setShowNameDropdown] = useState(false)
  const [showSensorDropdown, setShowSensorDropdown] = useState(false)
  const [availableSensorOptions, setAvailableSensorOptions] = useState<SensorOption[]>(DEFAULT_SENSOR_OPTIONS)
  const [sensorDataSource, setSensorDataSource] = useState<"api" | "default">("default")
  const [canEdit, setCanEdit] = useState(false)
  const [canRead, setCanRead] = useState(false)

  const [getDevicePorts] = useLazyGetDevicePortsQuery()
  const [getDeviceLatestConfig] = useLazyGetDeviceLatestConfigurationQuery()

  useEffect(() => {
    if (device) {
      setSetupData((prev) => ({
        ...prev,
        deviceType: device.scaleType === "truck" ? "truck" : device.scaleType === "trailer" ? "trailer" : "tractor",
        assetId: device.friendlyName || device.name || "",
        vin: device.vin || "",
      }))
    }
    return () => {
      if (device?.id) {
        BleManager.cancelDeviceOperations(device.id)
        BleManager.disconnect(device.id).catch(() => {})
      }
    }
  }, [device])

  useEffect(() => {
    if (currentStep === "axleGroups" && device && !hasLoadedDeviceData && !isLoading) {
      loadDeviceData()
    }
  }, [currentStep, device, hasLoadedDeviceData, isLoading])

  useEffect(() => {
    ;(async () => {
      const canEditPerm = await AuthenticationService.hasPermission("sensor_setup_edit", "iweigh")
      const canReadPerm = await AuthenticationService.hasPermission("sensor_setup_read", "iweigh")
      console.log("[SensorSetupScreen] Permissions from API:", {
        sensor_setup_edit: canEditPerm,
        sensor_setup_read: canReadPerm,
      })
      setCanEdit(canEditPerm)
      setCanRead(canReadPerm)
      if (!canReadPerm) {
        Alert.alert(
          "Permission Denied",
          "You do not have permission to view sensor setup. Please contact your administrator.",
          [
            {
              text: "OK",
              onPress: () => navigation.goBack(),
            },
          ],
          { cancelable: false },
        )
      }
    })()
  }, [])

  // Load device data and update setup state
  const loadDeviceData = async () => {
    if (!device) return
    try {
      setIsLoading(true)

      // Try to fetch device ports from API using RTK Query
      let apiPortsData: ApiPortsResponse | null = null
      try {
        console.log(`Fetching device ports for serial number: ${device.serialNumber}`)
        const portsResponse = await getDevicePorts(device.serialNumber).unwrap()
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

      await BleManager.connect(device.id)
      const details = await BleManager.readDeviceDetails(device.id)
      const existingAxleGroups: AxleGroupConfig[] = []
      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            device.id,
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
          const nameValue = await BleManager.readCharacteristic(device.id, BleConstants.IWEIGH_SERVICE_UUID, nameUuid)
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
        vin: prev.vin || details.vin || device.vin || "",
        axleGroups: existingAxleGroups,
      }))
      setHasLoadedDeviceData(true)
    } catch (error) {
      console.error("Failed to load device data:", error)
      setHasLoadedDeviceData(true)
    } finally {
      setIsLoading(false)
    }
  }

  const getStepIndex = (step: SetupStep): number => {
    const steps: SetupStep[] = ["type", "vin", "axleGroups", "confirm"]
    return steps.indexOf(step)
  }

  const canContinue = useCallback((): boolean => {
    switch (currentStep) {
      case "type":
        return !!setupData.deviceType
      case "vin":
        return setupData.vin.length > 0 && validateVIN(setupData.vin)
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
    const steps: SetupStep[] = ["type", "vin", "axleGroups", "confirm"]
    const currentIndex = getStepIndex(currentStep)
    if (currentIndex < steps.length - 1) {
      setCurrentStep(steps[currentIndex + 1])
    } else {
      handleSaveToDevice()
    }
  }

  const handleBack = () => {
    const steps: SetupStep[] = ["type", "vin", "axleGroups", "confirm"]
    const currentIndex = getStepIndex(currentStep)
    if (currentIndex > 0) {
      setCurrentStep(steps[currentIndex - 1])
    } else {
      navigation.goBack()
    }
  }

  // Save configuration to device
  const handleSaveToDevice = async () => {
    if (!device) {
      Alert.alert("Error", "No device selected")
      return
    }
    setIsSaving(true)
    try {
      console.log("Saving configuration to device:", {
        deviceType: setupData.deviceType,
        vin: setupData.vin,
        assetId: setupData.assetId,
        axleGroupsCount: setupData.axleGroups.length,
        axleGroups: setupData.axleGroups.map((ag) => ({
          number: ag.groupNumber,
          name: ag.name,
          deviceName: formatAxleGroupNameForDevice(ag.name, ag.groupNumber),
          sensorCount: ag.sensors.length,
          bitfield: `0x${ag.sensorBitfield.toString(16).padStart(2, "0")}`,
        })),
      })
      await BleManager.connect(device.id)

      // Write VIN, asset ID, and scale type
      if (setupData.vin && setupData.vin.trim()) {
        await BleManager.writeCharacteristic(
          device.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.VIN_UUID,
          setupData.vin.trim(),
        )
      }
      if (setupData.assetId && setupData.assetId.trim()) {
        const assetIdBytes = new TextEncoder().encode(setupData.assetId.padEnd(15, "\0").substring(0, 15))
        await BleManager.writeCharacteristic(
          device.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.FRIENDLY_NAME_UUID,
          assetIdBytes,
        )
      }
      const scaleTypeValue = setupData.deviceType === "truck" ? 0 : setupData.deviceType === "trailer" ? 1 : 2
      await BleManager.writeCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.SCALE_TYPE_UUID,
        new Uint8Array([scaleTypeValue]),
      )

      // Get current axle groups configured on the device
      const deviceAxleGroups = new Set<number>()
      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            device.id,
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
      for (const axleGroup of setupData.axleGroups) {
        const deviceName = formatAxleGroupNameForDevice(axleGroup.name, axleGroup.groupNumber)
        console.log(
          `Writing axle group ${axleGroup.groupNumber}: display name "${axleGroup.name}" -> device name "${deviceName}"`,
        )

        const nameUuid = BleConstants.getAxleGroupNameUuid(axleGroup.groupNumber)
        await BleManager.writeCharacteristic(device.id, BleConstants.IWEIGH_SERVICE_UUID, nameUuid, deviceName)

        const configUuid = BleConstants.getAxleGroupConfigUuid(axleGroup.groupNumber)
        await BleManager.writeCharacteristic(
          device.id,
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
          device.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          configUuid,
          new Uint8Array([0x00]),
        )
        const defaultName = `axle #${removedGroupNumber}`
        const nameUuid = BleConstants.getAxleGroupNameUuid(removedGroupNumber)
        await BleManager.writeCharacteristic(device.id, BleConstants.IWEIGH_SERVICE_UUID, nameUuid, defaultName)
      }

      const updatedDevice = {
        ...device,
        scaleType: setupData.deviceType,
        vin: setupData.vin.trim(),
        friendlyName: setupData.assetId.trim(),
        name: setupData.assetId.trim() || device.name,
        isConfigured: true,
      }
      await BleManager.updateDeviceInCache(device.id, updatedDevice)

      await BleManager.disconnect(device.id)
      Alert.alert("Configuration Saved", "Sensor setup has been saved to the device successfully.", [
        {
          text: "OK",
          onPress: () => {
            navigation.goBack()
          },
        },
      ])
    } catch (error) {
      try {
        await BleManager.disconnect(device.id)
      } catch {}
      Alert.alert(
        "Save Failed",
        `Failed to save configuration to device: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: () => handleSaveToDevice() },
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
    const usedNames = setupData.axleGroups
      .filter((ag) => (editingAxleGroup ? ag.groupNumber !== editingAxleGroup.groupNumber : true))
      .map((ag) => ag.name)
    const available = AXLE_GROUP_NAMES.filter((name) => !usedNames.includes(name))
    if (editingAxleGroup && !available.includes(editingAxleGroup.name)) {
      available.push(editingAxleGroup.name)
    }
    return available.length > 0 ? available : AXLE_GROUP_NAMES
  }

  const renderProgressBar = () => {
    const steps = ["Type", "VIN", "Axle Groups", "Confirm"]
    const currentIndex = getStepIndex(currentStep)
    return (
      <View style={styles.progressContainer}>
        {steps.map((step, index) => (
          <View key={step} style={styles.progressStep}>
            <TouchableOpacity
              style={[styles.progressCircle, index <= currentIndex && styles.progressCircleActive]}
              onPress={() => {
                if (index < currentIndex) {
                  const stepNames: SetupStep[] = ["type", "vin", "axleGroups", "confirm"]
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
            <TouchableOpacity style={styles.barcodeButton}>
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
                      Group {axleGroup.groupNumber}: {axleGroup.name}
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
    if (!device) return // Fetch latest config on mount
    ;(async () => {
      try {
        console.log(`Fetching latest configuration for device: ${device.serialNumber}`)
        const response = await getDeviceLatestConfig(device.serialNumber).unwrap()
        console.log("Fetched device config:", response)

        if (response) {
          // Prepare detailed config summary for alert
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
            `Device Type: ${response.device_type?.charAt(0).toUpperCase() + response.device_type?.slice(1) || "Not set"}\n` +
            `Baudrate: ${response.baudrate || "Not set"}\n` +
            `Weight Display: ${response.weight_display ? "Enabled" : "Disabled"}\n\n` +
            `Axle Groups (${response.groups?.length || 0}):\n${groupsSummary}\n\n` +
            `Last Updated: ${response.updated_at ? new Date(response.updated_at).toLocaleString() : "Unknown"}`

          Alert.alert(
            "Existing Configuration Found",
            `A configuration already exists for this device.\n\n${configSummary}\n\nDo you want to apply this configuration to the device?`,
            [
              {
                text: "No",
                style: "cancel",
                onPress: () => {
                  console.log("User chose not to apply existing configuration")
                },
              },
              {
                text: "Yes",
                style: "default",
                onPress: async () => {
                  console.log("User chose to apply existing configuration")
                  try {
                    // Map API config to setupData format
                    const axleGroups = (response.groups || []).map((g: any) => {
                      // Extract display name from API group name (remove numbers)
                      const displayName = formatApiAxleGroupNameForDisplay(g.group_name)

                      // Map sensor ports to sensor types and calculate bitfield
                      const sensors: SensorType[] = []
                      let sensorBitfield = 0

                      if (g.sensor_ports && Array.isArray(g.sensor_ports)) {
                        for (const sensorPort of g.sensor_ports) {
                          const { type, port } = sensorPort
                          let sensorType: SensorType | null = null
                          let bitfieldValue = 0

                          // Map API sensor type and port to our sensor type format using DEFAULT_SENSOR_OPTIONS mapping
                          if (type === "air") {
                            if (port === 0) {
                              sensorType = "air-port-1"
                              bitfieldValue = 0x01
                            } else if (port === 1) {
                              sensorType = "air-port-2"
                              bitfieldValue = 0x02
                            } else if (port === 2) {
                              sensorType = "air-port-3"
                              bitfieldValue = 0x04
                            }
                          } else if (type === "mech" || type === "mechanical") {
                            if (port === 0) {
                              sensorType = "mechanical-port-1"
                              bitfieldValue = 0x08
                            } else if (port === 1) {
                              sensorType = "mechanical-port-2"
                              bitfieldValue = 0x10
                            } else if (port === 2) {
                              sensorType = "mechanical-port-3"
                              bitfieldValue = 0x20
                            } else if (port === 3) {
                              sensorType = "mechanical-port-4"
                              bitfieldValue = 0x40
                            }
                          }

                          if (sensorType && bitfieldValue) {
                            sensors.push(sensorType)
                            sensorBitfield |= bitfieldValue
                          }
                        }
                      }

                      console.log(
                        `Mapping API group: "${g.group_name}" -> display: "${displayName}", sensors:`,
                        sensors,
                        `bitfield: 0x${sensorBitfield.toString(16).padStart(2, "0")}`,
                      )

                      return {
                        groupNumber: (g.group_number || 0) + 1, // API uses 0-based, we use 1-based
                        name: displayName,
                        sensors,
                        sensorBitfield,
                      }
                    })

                    console.log("Final mapped axle groups:", axleGroups)

                    // Update setup data with API configuration
                    setSetupData((prev) => ({
                      ...prev,
                      deviceType: response.device_type || "truck",
                      vin: response.vin || "",
                      assetId: response.asset_id || "",
                      axleGroups,
                    }))

                    

                    // Skip to confirmation step and save directly
                    setCurrentStep("confirm")

                    // Small delay to allow UI to update, then save
                    setTimeout(() => {
                      handleSaveToDevice()
                    }, 500)
                  } catch (error) {
                    console.error("Failed to apply existing configuration:", error)
                    Alert.alert(
                      "Configuration Error",
                      "Failed to apply the existing configuration. Please try manual setup.",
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
        console.log("Device configuration fetch result:", err)

        if (err?.status === 204) {
          // No config exists, proceed as usual
          console.log("No existing configuration found for device, proceeding with manual setup")
        } else if (err?.status === 400) {
          console.error("Bad request when fetching device configuration:", err)
          Alert.alert("Error", "Invalid device ID. Please try again.")
        } else if (err?.status === 401) {
          console.error("Unauthorized when fetching device configuration:", err)
          Alert.alert("Error", "Authentication failed. Please sign in again.")
        } else if (err?.status === 403) {
          console.error("Forbidden when fetching device configuration:", err)
          Alert.alert("Error", "You don't have permission to access device configurations.")
        } else if (err?.status >= 500) {
          console.error("Server error when fetching device configuration:", err)
          Alert.alert("Error", "Server error occurred. Please try again later.")
        } else if (err?.data?.errors && Array.isArray(err.data.errors)) {
          console.error("API errors when fetching device configuration:", err.data.errors)
          Alert.alert("Error", err.data.errors.join("\n"))
        } else {
          // Network error or other issues - don't show alert, just log
          console.log("Network or other error fetching device configuration, proceeding with manual setup:", err)
        }
      }
    })()
  }, [device, getDeviceLatestConfig])

  if (!canRead) {
    return null
  }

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
    </View>
  )
}

export default SensorSetupScreen
