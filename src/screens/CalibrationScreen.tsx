"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  Modal,
  Dimensions,
} from "react-native"
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import type { RootStackParamList } from "../../App"
import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
import { styles } from "./styles/CalibrationStyle"
import { CalibrationType, AxleGroupCalibration } from "../types/ScreenInterfaces"
import { IWeighDevice } from "../types/Device"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"
import CalibrationCard from "../components/CalibrationCard"
import AxleGroupListItem from "../components/AxleGroupListItem"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useConnection } from "../context/ConnectionContext"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import { useWeightFormatter } from "../hooks/useWeightFormatter"
import AxleGroupsService from "../services/AxleGroupsService"

// CalibrationScreen: Handles calibration of axle groups for a device
// NOTE: This screen relies on the shared device connection from DeviceDetailsScreen
// and does not attempt independent connections. It uses useDeviceConnection with
// isOwner: false to access the shared connection state.

// Types for navigation and axle group calibration
type CalibrationScreenRouteProp = RouteProp<RootStackParamList, "Calibration">
type CalibrationScreenNavigationProp = StackNavigationProp<RootStackParamList, "Calibration">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const { width: screenWidth, height: screenHeight } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

// Main functional component for calibration
const CalibrationScreen = () => {
  // Navigation and route hooks
  const navigation = useNavigation<CalibrationScreenNavigationProp>()
  const route = useRoute<CalibrationScreenRouteProp>()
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
    isOwner: false, // CalibrationScreen is not the owner
    autoConnect: false, // Don't auto-connect, rely on DeviceDetailsScreen
    autoDisconnect: false, // Don't disconnect when unmounting
  })

  // State for axle groups, calibration, and UI
  const [axleGroups, setAxleGroups] = useState<AxleGroupCalibration[]>([])
  const [selectedAxleGroup, setSelectedAxleGroup] = useState<AxleGroupCalibration | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [localConnectionState, setLocalConnectionState] = useState<ConnectionState>("disconnected")
  const [activeCalibrationType, setActiveCalibrationType] = useState<CalibrationType>(null)
  const [calibratingGroupNumber, setCalibratingGroupNumber] = useState<number | null>(null)
  const [calibrationWeight, setCalibrationWeight] = useState("")
  const [showCalibrationModal, setShowCalibrationModal] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [showGroupDropdown, setShowGroupDropdown] = useState(false)
  
  // Permissions using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Weight formatting hook
  const { formatWeight, getUnitSymbol, convertFromKg, convertToKg } = useWeightFormatter()

  // Connection context to check for ongoing reconnections
  const { 
    isDeviceReconnecting
  } = useConnection()

  // Ref to track component mount status
  const isMountedRef = useRef(true)

  // Use the connected device or fallback to initial device
  const activeDevice = device || initialDevice

  // Helper function to get display name for axle group using shared AxleGroupsService
  const getAxleGroupDisplayName = (axleGroup: AxleGroupCalibration): string => {
    if (!axleGroup.name?.trim()) return `Axle ${axleGroup.groupNumber}`
    
    // Use the shared AxleGroupsService method
    const displayName = AxleGroupsService.getDisplayForValue(axleGroup.name.trim())
    return displayName || axleGroup.name // Fall back to stored name if service doesn't have mapping
  }

  useEffect(() => {
    // Load axle group and calibration data when device is available and connected
    if (activeDevice && isConnected) {
      setLocalConnectionState("connected")
      loadAxleGroupsAndCalibration()
    } else if (activeDevice && !isConnected) {
      // If device is available but not connected (including reconnecting state), trigger loading
      // This will show the proper "waiting for connection" message instead of Redux messages
      console.log(`CalibrationScreen: Device not connected (state: ${connectionState}), starting connection wait for ${activeDevice.name}`)
      setLocalConnectionState("connecting")
      setIsLoading(true)
      setConnectionProgress("Waiting for device connection...")
      
      // Automatically attempt to reload when connection becomes available
      const checkConnection = async () => {
        let retryCount = 0
        const maxRetries = 10 // Wait up to 5 seconds (500ms * 10)
        
        console.log(`CalibrationScreen: Starting connection check for ${activeDevice.name}`)
        
        while (!isConnected && retryCount < maxRetries && isMountedRef.current) {
          await new Promise(resolve => setTimeout(resolve, 500))
          retryCount++
          if (isMountedRef.current) {
            const progressMsg = `Waiting for connection... (${retryCount}/${maxRetries})`
            console.log(`CalibrationScreen: ${progressMsg}`)
            setConnectionProgress(progressMsg)
          }
        }

        if (!isConnected && isMountedRef.current) {
          // Connection timeout - show alert like other screens
          console.log(`CalibrationScreen: Connection timeout after ${maxRetries} attempts`)
          setLocalConnectionState("failed")
          setConnectionProgress("Connection failed")
          setIsLoading(false) // Stop loading to show main screen behind alert
          Alert.alert(
            "Connection Error", 
            "Unable to access device connection. Please return to the Device Details screen and ensure the device is connected, then try again.",
            [
              {
                text: "Go Back",
                onPress: () => navigation.goBack()
              },
              {
                text: "Retry",
                onPress: () => {
                  // Restart the connection waiting process, don't call loadAxleGroupsAndCalibration directly
                  setLocalConnectionState("connecting")
                  setConnectionProgress("Waiting for device connection...")
                  checkConnection()
                }
              }
            ]
          )
        }
      }
      
      checkConnection()
    }

    // Clean up BLE operations on unmount
    return () => {
      isMountedRef.current = false
      if (activeDevice?.id) {
        console.log(`CalibrationScreen unmounting, cancelling operations for device: ${activeDevice.name}`)
        BleManager.cancelDeviceOperations(activeDevice.id)
      }
    }
  }, [activeDevice, isConnected, connectionState])

  useEffect(() => {
    // Check permissions and redirect if no read access
    if (!permissionsLoading && !permissions.calibrationRead) {
      Alert.alert(
        "Permission Denied",
        getPermissionErrorMessage("calibrationRead"),
        [
          {
            text: "OK",
            onPress: () => navigation.goBack(),
          },
        ],
        { cancelable: false }
      )
    }
  }, [permissions.calibrationRead, permissionsLoading])

  useFocusEffect(
    useCallback(() => {
      console.log(`CalibrationScreen focused for device ${activeDevice?.name}`)
      return () => {
        console.log(`CalibrationScreen unfocused for device ${activeDevice?.name}`)
      }
    }, [activeDevice]),
  )

  // Load axle group configuration and calibration data from device
  const loadAxleGroupsAndCalibration = async () => {
    if (!activeDevice) return

    setLocalConnectionState("connecting")
    setIsLoading(true)
    setConnectionProgress("Loading calibration data...")
    
    try {
      // Check if we have a shared connection available
      if (!isConnected) {
        throw new Error("Device connection not available. Please ensure device is connected from Device Details screen.")
      }

      setLocalConnectionState("connected")
      setConnectionProgress("Connection ready")
      setConnectionProgress("Loading calibration data...")

      const configuredAxleGroups: AxleGroupCalibration[] = []

      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          setConnectionProgress(`Reading axle group ${groupNumber} configuration...`)
          
          // Read sensor bitfield to check if group is configured
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            activeDevice.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            configUuid,
            (message, attempt) => {
              setConnectionProgress(`${message}`)
            },
          )

          let sensorBitfield = 0
          if (configValue) {
            const bytes = BleManager.decodeBase64ToBytes(configValue)
            if (bytes.length > 0) {
              sensorBitfield = bytes[0]
            }
          }

          const isConfigured = sensorBitfield !== 0
          if (!isConfigured) continue

          // Read axle group name
          const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
          const nameValue = await BleManager.readCharacteristic(
            activeDevice.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            nameUuid,
            (message, attempt) => {
              setConnectionProgress(`${message}`)
            },
          )

          let axleName = `Axle ${groupNumber}`
          if (nameValue) {
            const bytes = BleManager.decodeBase64ToBytes(nameValue)
            const rawName = String.fromCharCode(...bytes.filter((b) => b > 0 && b < 127)).trim()
            if (rawName && rawName.length > 0) {
              // First try to get display name from AxleGroupsService using the raw name
              const displayName = AxleGroupsService.getDisplayForValue(rawName)
              if (displayName) {
                axleName = displayName
              } else {
                // Fall back to the existing logic for backward compatibility
                const cleanName = rawName.replace(/\d+$/, "").trim()
                if (cleanName && cleanName !== "axle" && !cleanName.match(/^axle #\d*$/i)) {
                  axleName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
                }
              }
            }
          }

          // Read calibration data
          let heavyWeight = 0
          let emptyWeight = 0

          try {
            setConnectionProgress(`Reading calibration data for ${axleName}...`)
            
            const heavyCalUuid = BleConstants.getAxleGroupHeavyCalUuid(groupNumber)
            const heavyCalValue = await BleManager.readCharacteristic(
              activeDevice.id,
              BleConstants.IWEIGH_SERVICE_UUID,
              heavyCalUuid,
              (message, attempt) => {
                setConnectionProgress(`${message}`)
              },
            )

            if (heavyCalValue) {
              const bytes = BleManager.decodeBase64ToBytes(heavyCalValue)
              if (bytes.length >= 3) {
                heavyWeight = (bytes[0] << 16) | (bytes[1] << 8) | bytes[2]
              }
            }

            const emptyCalUuid = BleConstants.getAxleGroupEmptyCalUuid(groupNumber)
            const emptyCalValue = await BleManager.readCharacteristic(
              activeDevice.id,
              BleConstants.IWEIGH_SERVICE_UUID,
              emptyCalUuid,
              (message, attempt) => {
                setConnectionProgress(`${message}`)
              },
            )

            if (emptyCalValue) {
              const bytes = BleManager.decodeBase64ToBytes(emptyCalValue)
              if (bytes.length >= 3) {
                emptyWeight = (bytes[0] << 16) | (bytes[1] << 8) | bytes[2]
              }
            }
          } catch (error) {
            console.warn(`Failed to read calibration for axle group ${groupNumber}:`, error)
          }

          configuredAxleGroups.push({
            groupNumber,
            name: axleName,
            heavyWeight,
            emptyWeight,
            isCalibrating: false,
            isConfigured: true,
          })

          console.log(`Loaded axle group ${groupNumber}: ${axleName} - heavy=${heavyWeight}kg, empty=${emptyWeight}kg`)
        } catch (error) {
          console.warn(`Failed to read axle group ${groupNumber}:`, error)
        }
      }

      if (configuredAxleGroups.length === 0) {
        setConnectionProgress("No axle groups configured")
        if (isMountedRef.current) {
          Alert.alert(
            "No Axle Groups Configured",
            "You need to configure axle groups before calibrating. Please set up axle groups first using the device configuration.",
            [{ text: "OK", style: "cancel", onPress: () => navigation.goBack() }],
          )
        }
        return
      }

      setAxleGroups(configuredAxleGroups)
      setSelectedAxleGroup(configuredAxleGroups[0])
      setConnectionProgress("Calibration data loaded successfully")
      console.log(`Loaded ${configuredAxleGroups.length} configured axle groups for calibration`)
    } catch (error) {
      console.error("Failed to load axle groups and calibration:", error)
      setLocalConnectionState("failed")
      setConnectionProgress("Connection failed")
      if (isMountedRef.current) {
        const errorMessage = error instanceof Error ? error.message : "Unknown error"
        const isTimeoutError = errorMessage.includes("Device connection not available")
        
        Alert.alert(
          "Connection Error", 
          isTimeoutError 
            ? "Unable to access device connection. Please return to the Device Details screen and ensure the device is connected, then try again."
            : "Failed to load calibration data. Please ensure the device is connected and try again.",
          [
            {
              text: "Go Back",
              onPress: () => navigation.goBack()
            },
            {
              text: "Retry",
              onPress: () => loadAxleGroupsAndCalibration()
            }
          ]
        )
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

  // Start calibration for selected axle group and type
  const startCalibration = (type: CalibrationType) => {
    if (!selectedAxleGroup) return

    if (activeCalibrationType && activeCalibrationType !== type) {
      Alert.alert(
        "Calibration in Progress",
        `You are currently calibrating ${activeCalibrationType} weights. Please finish or cancel the current calibration before starting a new one.`,
      )
      return
    }

    setActiveCalibrationType(type)
    setCalibratingGroupNumber(selectedAxleGroup.groupNumber)
    
    // Convert the current weight from kg to user's preferred unit for display
    const currentWeightInKg = type === "heavy" ? selectedAxleGroup.heavyWeight : selectedAxleGroup.emptyWeight
    const currentWeightInUserUnit = convertFromKg(currentWeightInKg)
    setCalibrationWeight(currentWeightInUserUnit.toString())
    
    setShowCalibrationModal(true)

    setAxleGroups((prev) =>
      prev.map((g) => (g.groupNumber === selectedAxleGroup.groupNumber ? { ...g, isCalibrating: true } : g)),
    )
    setSelectedAxleGroup((prev) => (prev ? { ...prev, isCalibrating: true } : null))
  }

  // Cancel calibration and reset state
  const cancelCalibration = () => {
    setShowCalibrationModal(false)
    setActiveCalibrationType(null)
    setCalibratingGroupNumber(null)
    setCalibrationWeight("")

    setAxleGroups((prev) => prev.map((g) => ({ ...g, isCalibrating: false })))
    setSelectedAxleGroup((prev) => (prev ? { ...prev, isCalibrating: false } : null))
  }

  // Save calibration value to device
  const saveCalibration = async () => {
    if (!activeDevice || !activeCalibrationType || calibratingGroupNumber === null) return

    // Ensure we have a valid connection through shared connection
    if (!isConnected) {
      Alert.alert("Connection Error", "Device is not connected. Please ensure the device is connected and try again.")
      return
    }

    // Parse user input and convert to kg for device storage
    const weightInUserUnit = Number.parseFloat(calibrationWeight)
    if (isNaN(weightInUserUnit) || weightInUserUnit < 0) {
      Alert.alert("Invalid Weight", `Please enter a valid weight greater than or equal to 0 ${getUnitSymbol()}.`)
      return
    }
    
    // Convert from user's preferred unit to kg for device storage
    const weightInKg = Math.round(convertToKg(weightInUserUnit))
    if (weightInKg > 16777215) {
      Alert.alert("Invalid Weight", `Weight is too large. Please enter a weight less than ${formatWeight(16777215, { showUnit: true })}.`)
      return
    }

    setIsSaving(true)
    try {
      const weightBytes = new Uint8Array(3)
      weightBytes[0] = (weightInKg >> 16) & 0xff
      weightBytes[1] = (weightInKg >> 8) & 0xff
      weightBytes[2] = weightInKg & 0xff

      const uuid =
        activeCalibrationType === "heavy"
          ? BleConstants.getAxleGroupHeavyCalUuid(calibratingGroupNumber)
          : BleConstants.getAxleGroupEmptyCalUuid(calibratingGroupNumber)

      await BleManager.writeCharacteristic(
        activeDevice.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        uuid,
        weightBytes,
        (message, attempt) => {
          console.log(`Writing calibration attempt ${attempt}: ${message}`)
        },
      )

      const updatedGroups = axleGroups.map((g) =>
        g.groupNumber === calibratingGroupNumber
          ? {
              ...g,
              [activeCalibrationType === "heavy" ? "heavyWeight" : "emptyWeight"]: weightInKg,
              isCalibrating: false,
            }
          : g,
      )

      setAxleGroups(updatedGroups)

      const updatedSelected = updatedGroups.find((g) => g.groupNumber === calibratingGroupNumber)
      if (updatedSelected) {
        setSelectedAxleGroup(updatedSelected)
      }

      console.log(`Saved ${activeCalibrationType} calibration for group ${calibratingGroupNumber}: ${weightInKg}kg`)

      // Update device cache to ensure other screens get updated data
      try {
        // Also refresh the global device list for scan screen
        await BleManager.refreshDevices()
        console.log("Device cache updated after calibration save")
      } catch (refreshError) {
        console.warn("Failed to refresh device after calibration save:", refreshError)
      }
      
      // Refresh the shared device connection before showing the alert
      // This ensures DeviceDetailsScreen has updated data when user navigates back
      try {
        if (refresh) {
          await refresh()
          console.log("Shared device connection refreshed after calibration save")
        }
      } catch (refreshError) {
        console.warn("Failed to refresh shared connection:", refreshError)
      }

      setShowCalibrationModal(false)
      setActiveCalibrationType(null)
      setCalibratingGroupNumber(null)
      setCalibrationWeight("")

      Alert.alert("Calibration Saved", `${activeCalibrationType} weight calibration has been saved successfully.`)
    } catch (error) {
      console.error("Failed to save calibration:", error)
      Alert.alert(
        "Save Failed",
        `Failed to save calibration: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: () => saveCalibration() },
        ],
      )
    } finally {
      setIsSaving(false)
    }
  }

  // Get calibration status string for a group
  const getCalibrationStatus = (group: AxleGroupCalibration): string => {
    if (group.heavyWeight === 0 && group.emptyWeight === 0) return "Not Calibrated"
    if (group.heavyWeight === 0) return "Empty Only"
    if (group.emptyWeight === 0) return "Heavy Only"
    return "Fully Calibrated"
  }

  // Get color for calibration status
  const getCalibrationStatusColor = (group: AxleGroupCalibration): string => {
    if (group.heavyWeight === 0 && group.emptyWeight === 0) return "#FF4444"
    if (group.heavyWeight === 0 || group.emptyWeight === 0) return "#d9a322"
    return "#41851d"
  }

  // Handle selection of an axle group from the list
  const handleAxleGroupSelect = (group: AxleGroupCalibration) => {
    if (activeCalibrationType) {
      Alert.alert(
        "Calibration in Progress",
        "Please finish or cancel the current calibration before selecting a different axle group.",
      )
      return
    }
    setSelectedAxleGroup(group)
    setShowGroupDropdown(false)
  }



  // Show loading screen while fetching data
  if (isLoading || isInitialLoading) {
    return (
      <LoadingScreen
        loadingText="Loading calibration data..."
        subtext={connectionProgress || "Connecting to device..."}
        containerStyle={styles.loadingContainer}
        textStyle={styles.loadingText}
        subtextStyle={styles.loadingSubtext}
        indicatorColor="#1D4185"
      />
    )
  }

  if (!permissions.calibrationRead) {
    return null
  }

  // Map Redux connection state to component expected state
  const mapConnectionState = (state: typeof connectionState): "disconnected" | "connecting" | "connected" | "failed" => {
    switch (state) {
      case "reconnecting":
        return "connecting"
      default:
        return state as "disconnected" | "connecting" | "connected" | "failed"
    }
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Connection status card for device */}
        <StatusCard
          connectionState={localConnectionState}
          deviceName={activeDevice?.name || "Unknown Device"}
          deviceSerial={activeDevice?.serialNumber || "Unknown"}
          connectionProgress={connectionProgress || "Ready"}
          styles={styles}
        />

        {/* Main content: axle group selection and calibration controls */}
        {isConnected && (
          <View style={[styles.mainContent, isSmallScreen && styles.mainContentSmall]}>
            {/* Small screen: dropdown for axle group selection */}
            {isSmallScreen ? (
              <View style={styles.smallScreenLayout}>
                {/* Dropdown for selecting axle group */}
                <View style={styles.dropdownContainer}>
                  <Text style={styles.dropdownLabel}>Select Axle Group</Text>
                  <TouchableOpacity
                    style={styles.dropdownButton}
                    onPress={() => setShowGroupDropdown(!showGroupDropdown)}
                    disabled={activeCalibrationType !== null}
                  >
                    <View style={styles.dropdownButtonContent}>
                      <View style={styles.dropdownButtonLeft}>
                        <Text style={styles.dropdownButtonText}>
                          {selectedAxleGroup
                            ? `Group ${selectedAxleGroup.groupNumber}: ${getAxleGroupDisplayName(selectedAxleGroup)}`
                            : "Select an axle group"}
                        </Text>
                        {selectedAxleGroup && (
                          <View style={styles.dropdownStatus}>
                            <View
                              style={[
                                styles.statusDot,
                                { backgroundColor: getCalibrationStatusColor(selectedAxleGroup) },
                              ]}
                            />
                            <Text style={styles.dropdownStatusText}>{getCalibrationStatus(selectedAxleGroup)}</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.dropdownArrow}>{showGroupDropdown ? "▲" : "▼"}</Text>
                    </View>
                  </TouchableOpacity>

                  {showGroupDropdown && (
                    <View style={styles.dropdownList}>
                      {axleGroups.map((group) => (
                        <TouchableOpacity
                          key={group.groupNumber}
                          style={[
                            styles.dropdownListItem,
                            selectedAxleGroup?.groupNumber === group.groupNumber && styles.dropdownListItemSelected,
                          ]}
                          onPress={() => handleAxleGroupSelect(group)}
                        >
                          <View style={styles.dropdownListItemContent}>
                            <View style={styles.dropdownListItemLeft}>
                              <Text style={styles.dropdownListItemTitle}>Group {group.groupNumber}</Text>
                              <Text style={styles.dropdownListItemName}>{group.name}</Text>
                            </View>
                            <View style={styles.dropdownListItemRight}>
                              <View style={[styles.statusDot, { backgroundColor: getCalibrationStatusColor(group) }]} />
                              <Text style={styles.dropdownListItemStatus}>{getCalibrationStatus(group)}</Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>

                {/* Calibration panel for selected axle group */}
                {selectedAxleGroup && (
                  <View style={styles.fullWidthCalibrationPanel}>
                    {/* Calibration header and status */}
                    <View style={styles.calibrationHeader}>
                      <Text style={styles.calibrationTitle}>
                        Group {selectedAxleGroup.groupNumber}: {getAxleGroupDisplayName(selectedAxleGroup)}
                      </Text>
                      <View style={styles.calibrationStatus}>
                        <View
                          style={[
                            styles.statusDot,
                            { backgroundColor: getCalibrationStatusColor(selectedAxleGroup) },
                          ]}
                        />
                        <Text style={styles.statusText}>{getCalibrationStatus(selectedAxleGroup)}</Text>
                      </View>
                    </View>

                    {/* Calibration controls for heavy and empty weights */}
                    <View style={styles.calibrationControls}>
                      <CalibrationCard
                        title="Heavy Weight"
                        value={selectedAxleGroup.heavyWeight > 0 ? formatWeight(selectedAxleGroup.heavyWeight, { showUnit: true }) : "Not Set"}
                        onPress={() => startCalibration("heavy")}
                        disabled={activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating}
                        buttonText={selectedAxleGroup.heavyWeight > 0 ? "Recalibrate" : "Calibrate"}
                        buttonStyle={[
                          styles.calibrateButton,
                          (activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating) && styles.calibrateButtonDisabled,
                        ]}
                        buttonTextStyle={styles.calibrateButtonText}
                        isCalibrating={selectedAxleGroup.isCalibrating && activeCalibrationType === "heavy"}
                        styles={styles}
                      />
                      <CalibrationCard
                        title="Empty Weight"
                        value={selectedAxleGroup.emptyWeight > 0 ? formatWeight(selectedAxleGroup.emptyWeight, { showUnit: true }) : "Not Set"}
                        onPress={() => startCalibration("empty")}
                        disabled={activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating}
                        buttonText={selectedAxleGroup.emptyWeight > 0 ? "Recalibrate" : "Calibrate"}
                        buttonStyle={[
                          styles.calibrateButton,
                          (activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating) && styles.calibrateButtonDisabled,
                        ]}
                        buttonTextStyle={styles.calibrateButtonText}
                        isCalibrating={selectedAxleGroup.isCalibrating && activeCalibrationType === "empty"}
                        styles={styles}
                      />
                    </View>

                    {/* Warning if calibration is in progress */}
                    {activeCalibrationType && (
                      <View style={styles.activeCalibrationWarning}>
                        <Text style={styles.activeCalibrationText}>
                          Currently calibrating {activeCalibrationType} weights. Complete or cancel before starting
                          another calibration.
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </View>
            ) : (
              <>
                {/* Left panel: list of axle groups */}
                <View style={styles.leftPanel}>
                  <Text style={styles.panelTitle}>Axle Groups</Text>
                  <View style={styles.groupSection}>
                    <Text style={styles.sectionTitle}>Configured ({axleGroups.length})</Text>
                    <ScrollView style={styles.groupList} showsVerticalScrollIndicator={false}>
                      {axleGroups.map((group) => (
                        <AxleGroupListItem
                          key={group.groupNumber}
                          group={group}
                          selected={selectedAxleGroup?.groupNumber === group.groupNumber}
                          onPress={() => handleAxleGroupSelect(group)}
                          disabled={activeCalibrationType !== null}
                          getCalibrationStatus={getCalibrationStatus}
                          getCalibrationStatusColor={getCalibrationStatusColor}
                          styles={styles}
                        />
                      ))}
                    </ScrollView>
                  </View>
                </View>

                {/* Right panel: calibration controls for selected group */}
                <View style={styles.rightPanel}>
                  {selectedAxleGroup ? (
                    <View style={styles.calibrationPanel}>
                      <View style={styles.calibrationHeader}>
                        <Text style={styles.calibrationTitle}>
                          Group {selectedAxleGroup.groupNumber}: {getAxleGroupDisplayName(selectedAxleGroup)}
                        </Text>
                        <View style={styles.calibrationStatus}>
                          <View
                            style={[
                              styles.statusDot,
                              { backgroundColor: getCalibrationStatusColor(selectedAxleGroup) },
                            ]}
                          />
                          <Text style={styles.statusText}>{getCalibrationStatus(selectedAxleGroup)}</Text>
                        </View>
                      </View>

                      <View style={styles.calibrationControls}>
                        <CalibrationCard
                          title="Heavy Weight"
                          value={selectedAxleGroup.heavyWeight > 0 ? formatWeight(selectedAxleGroup.heavyWeight, { showUnit: true }) : "Not Set"}
                          onPress={() => startCalibration("heavy")}
                          disabled={activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating}
                          buttonText={selectedAxleGroup.heavyWeight > 0 ? "Recalibrate" : "Calibrate"}
                          buttonStyle={[
                            styles.calibrateButton,
                            (activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating) && styles.calibrateButtonDisabled,
                          ]}
                          buttonTextStyle={styles.calibrateButtonText}
                          isCalibrating={selectedAxleGroup.isCalibrating && activeCalibrationType === "heavy"}
                          styles={styles}
                        />
                        <CalibrationCard
                          title="Empty Weight"
                          value={selectedAxleGroup.emptyWeight > 0 ? formatWeight(selectedAxleGroup.emptyWeight, { showUnit: true }) : "Not Set"}
                          onPress={() => startCalibration("empty")}
                          disabled={activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating}
                          buttonText={selectedAxleGroup.emptyWeight > 0 ? "Recalibrate" : "Calibrate"}
                          buttonStyle={[
                            styles.calibrateButton,
                            (activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating) && styles.calibrateButtonDisabled,
                          ]}
                          buttonTextStyle={styles.calibrateButtonText}
                          isCalibrating={selectedAxleGroup.isCalibrating && activeCalibrationType === "empty"}
                          styles={styles}
                        />
                      </View>

                      {/* Warning if calibration is in progress */}
                      {activeCalibrationType && (
                        <View style={styles.activeCalibrationWarning}>
                          <Text style={styles.activeCalibrationText}>
                            Currently calibrating {activeCalibrationType} weights. Complete or cancel before starting
                            another calibration.
                          </Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={styles.noSelectionPanel}>
                      <Text style={styles.noSelectionTitle}>Select an Axle Group</Text>
                      <Text style={styles.noSelectionMessage}>
                        Choose an axle group from the left to view calibration options.
                      </Text>
                    </View>
                  )}
                </View>
              </>
            )}
          </View>
        )}

      </ScrollView>

      {/* Calibration modal for entering weight */}
      <Modal visible={showCalibrationModal} transparent animationType="slide" onRequestClose={cancelCalibration}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {activeCalibrationType === "heavy" ? "Heavy" : "Empty"} Weight Calibration
              </Text>
              <TouchableOpacity style={styles.modalClose} onPress={cancelCalibration}>
                <Text style={styles.modalCloseText}>×</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.modalDescription}>
                Enter the {activeCalibrationType} weight for {selectedAxleGroup ? getAxleGroupDisplayName(selectedAxleGroup) : ''} in {getUnitSymbol()}:
              </Text>

              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.weightInput}
                  value={calibrationWeight}
                  onChangeText={setCalibrationWeight}
                  placeholder={`Enter weight in ${getUnitSymbol()}`}
                  placeholderTextColor="#6A7283"
                  keyboardType="numeric"
                  selectTextOnFocus
                />
                <Text style={styles.inputUnit}>{getUnitSymbol()}</Text>
              </View>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelButton} onPress={cancelCalibration}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
                onPress={saveCalibration}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveButtonText}>Save Calibration</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

export default CalibrationScreen