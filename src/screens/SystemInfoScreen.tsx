"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import { View, Text, ScrollView, TouchableOpacity, Dimensions } from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
import { FavoriteManager } from "../services/FavoriteManager"
import { DeviceDetails } from "../types/Device"
import { SensorInfo } from "../types/ScreenInterfaces"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/SystemInfoStyle"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"
import InfoRow from "../components/InfoRow"
import SensorCard from "../components/SensorCard"
import CustomAlert from "../components/CustomAlert"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import AxleGroupsService from "../services/AxleGroupsService"
import { useUnregisterDeviceMutation } from "../store/apiSlice"

type SystemInfoScreenRouteProp = RouteProp<RootStackParamList, "SystemInfo">
type SystemInfoNavigationProp = StackNavigationProp<RootStackParamList, "SystemInfo">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

const SystemInfoScreen = () => {
  const route = useRoute<SystemInfoScreenRouteProp>()
  const navigation = useNavigation<SystemInfoNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)

  // Use shared device connection (not as owner - DeviceDetailsScreen owns it)
  const {
    device,
    isConnected,
    refresh,
  } = useDeviceConnection(initialDevice, {
    isOwner: false,
    autoConnect: false,
    autoDisconnect: false,
  })

  // Use the connected device or fallback to initial device
  const activeDevice = device || initialDevice

  const [deviceDetails, setDeviceDetails] = useState<DeviceDetails | null>(null)
  const [systemInfo, setSystemInfo] = useState<{
    firmwareVersion?: string
    vin?: string
    friendlyName?: string
    scaleType?: string
    weightBroadcast?: boolean
    isFskEnabled?: boolean
    isConfigured?: boolean
  } | null>(null)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [sensorInfo, setSensorInfo] = useState<SensorInfo[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isResetting, setIsResetting] = useState(false)

  // Custom alert state
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean
    title: string
    message?: string
    buttons?: Array<{
      text: string
      onPress?: () => void
      style?: "default" | "cancel" | "destructive"
    }>
  }>({
    visible: false,
    title: "",
    message: "",
    buttons: [],
  })

  // Permissions using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // API mutation for unregistering device
  const [unregisterDevice, { isLoading: isUnregistering }] = useUnregisterDeviceMutation()

  // Helper function to show custom alert
  const showCustomAlert = (
    title: string,
    message?: string,
    buttons?: Array<{
      text: string
      onPress?: () => void
      style?: "default" | "cancel" | "destructive"
    }>
  ) => {
    setAlertConfig({
      visible: true,
      title,
      message,
      buttons: buttons || [{ text: "OK" }],
    })
  }

  const hideCustomAlert = () => {
    setAlertConfig(prev => ({ ...prev, visible: false }))
  }

  // Focus/unfocus handling
  useFocusEffect(
    useCallback(() => {
      console.log(`SystemInfoScreen focused for device ${activeDevice.name}`)
      return () => {
        console.log(`SystemInfoScreen unfocused for device ${activeDevice.name}`)
      }
    }, [activeDevice.id, activeDevice.name]),
  )

  useEffect(() => {
    loadSystemInfoData()

    return () => {
      isMountedRef.current = false
      if (activeDevice?.id) {
        console.log(`SystemInfoScreen unmounting, cancelling operations for device: ${activeDevice.name}`)
        BleManager.cancelDeviceOperations(activeDevice.id)
      }
    }
  }, [activeDevice?.id])

  // Check permissions on component mount
  useEffect(() => {
    console.log("[SystemInfoScreen] Current permissions:", permissions)
    console.log("[SystemInfoScreen] configurationProfilesRead:", permissions.configurationProfilesRead)
    console.log("[SystemInfoScreen] permissionsLoading:", permissionsLoading)
    
    // Only check permissions after they've finished loading
    if (!permissionsLoading) {
      if (!permissions.configurationProfilesRead) {
        console.log("[SystemInfoScreen] Permission denied - showing alert")
        showCustomAlert(
          "Permission Denied",
          getPermissionErrorMessage("configurationProfilesRead"),
          [
            {
              text: "OK",
              onPress: () => navigation.goBack(),
            },
          ]
        )
      } else {
        console.log("[SystemInfoScreen] Permission granted - access allowed")
      }
    }
  }, [permissions.configurationProfilesRead, permissionsLoading])

  // Load system information from shared device connection
  const loadSystemInfoData = async () => {
    setConnectionState("connecting")
    setConnectionProgress("Waiting for device connection...")

    try {
      // Wait for shared connection to be established (don't trigger new connection)
      let retryCount = 0
      const maxRetries = 10 // Wait up to 5 seconds (500ms * 10)
      
      while (!isConnected && retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 500))
        retryCount++
        setConnectionProgress(`Waiting for connection... (${retryCount}/${maxRetries})`)
      }

      if (!isConnected) {
        setConnectionState("failed")
        setConnectionProgress("Connection failed")
        throw new Error("Device connection not available. Please ensure device is connected from Device Details screen.")
      }

      setConnectionState("connected")
      setConnectionProgress("Connection ready")

      await loadSystemInformation()
    } catch (error) {
      console.error("Connection error:", error)
      setConnectionState("failed")
      setConnectionProgress("Connection failed")
      if (isMountedRef.current) {
        const errorMessage = error instanceof Error ? error.message : "Unknown error"
        const isTimeoutError = errorMessage.includes("Device connection not available")
        
        showCustomAlert(
          "Connection Error", 
          isTimeoutError 
            ? "Unable to access device connection. Please return to the Device Details screen and ensure the device is connected, then try again."
            : "Failed to access device connection. Please ensure the device is connected and try again.",
          [
            {
              text: "Go Back",
              onPress: () => navigation.goBack()
            },
            {
              text: "Retry",
              onPress: () => loadSystemInfoData()
            }
          ]
        )
      }
    } finally {
      setIsLoading(false)
    }
  }

  const loadSystemInformation = async () => {
    try {
      setConnectionProgress("Loading system information...")

      const systemInfoData = await BleManager.readSystemInfoData(activeDevice.id, (message, attempt) => {
        setConnectionProgress(`${message}`)
      })

      // Store the fresh system info data
      setSystemInfo({
        firmwareVersion: systemInfoData.firmwareVersion,
        vin: systemInfoData.vin,
        friendlyName: systemInfoData.friendlyName,
        scaleType: systemInfoData.scaleType,
        weightBroadcast: systemInfoData.weightBroadcast,
        isFskEnabled: systemInfoData.isFskEnabled,
        isConfigured: systemInfoData.isConfigured,
      })

      // Set device details with the retrieved system info (legacy compatibility)
      setDeviceDetails({
        firmwareVersion: systemInfoData.firmwareVersion || "",
        vin: systemInfoData.vin || "",
        gvw: 0, // Not needed for SystemInfo display
        gcw: 0, // Not needed for SystemInfo display
        scaleStatus: 0, // Not needed for SystemInfo display
        sequenceNumber: 0, // Not needed for SystemInfo display
        uptime: 0, // Not needed for SystemInfo display
        weightBroadcast: systemInfoData.weightBroadcast || false,
        axleGroups: [], // Not used in this context
        linkedDevices: [], // Not needed for SystemInfo display
      })

      // Process sensor configuration from the axle group configurations
      const sensorConfigs: SensorInfo[] = []

      for (const axleGroupConfig of systemInfoData.axleGroupConfigs) {
        if (axleGroupConfig.sensorBitfield === 0) {
          continue
        }

        let axleName = `Axle ${axleGroupConfig.groupNumber}`
        
        // Get display name from AxleGroupsService using the raw name
        if (axleGroupConfig.name && axleGroupConfig.name.trim()) {
          const displayName = AxleGroupsService.getDisplayForValue(axleGroupConfig.name)
          if (displayName) {
            axleName = displayName
          } else {
            // Fall back to the existing logic for backward compatibility
            const cleanName = axleGroupConfig.name.replace(/\d+$/, "").trim()
            if (cleanName && cleanName !== "axle" && !cleanName.match(/^axle #\d*$/i)) {
              axleName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
            }
          }
        }

        const sensors = decodeSensorBitfield(axleGroupConfig.sensorBitfield)

        sensorConfigs.push({
          groupNumber: axleGroupConfig.groupNumber,
          name: axleName,
          sensors,
          sensorBitfield: axleGroupConfig.sensorBitfield,
        })

        console.log(
          `Loaded sensor config for group ${axleGroupConfig.groupNumber}: ${axleName} with sensors: ${sensors.join(", ")} (bitfield: 0x${axleGroupConfig.sensorBitfield.toString(16).padStart(2, "0")})`,
        )
      }

      setSensorInfo(sensorConfigs)

      setConnectionProgress("System information loaded successfully")
    } catch (error) {
      console.error("Failed to load system information:", error)
      if (isMountedRef.current) {
        showCustomAlert("Error", "Failed to load system information")
      }
    }
  }

  // Decode sensor bitfield to readable names
  const decodeSensorBitfield = (bitfield: number): string[] => {
    const sensors: string[] = []

    if (bitfield === 0x7f) {
      return ["All Sensors"]
    }

    if (bitfield & 0x01) sensors.push("Air Sensor #1")
    if (bitfield & 0x02) sensors.push("Air Sensor #2")
    if (bitfield & 0x04) sensors.push("Air Sensor #3")
    if (bitfield & 0x08) sensors.push("Mechanical Sensor #1")
    if (bitfield & 0x10) sensors.push("Mechanical Sensor #2")
    if (bitfield & 0x20) sensors.push("Mechanical Sensor #3")
    if (bitfield & 0x40) sensors.push("Mechanical Sensor #4")

    return sensors
  }

  // Handle diagnostics navigation
  const handleDiagnostics = () => {
    console.log(`[SystemInfoScreen] User clicked diagnostics button for device: ${activeDevice.name} (${activeDevice.id})`)
    console.log(`[SystemInfoScreen] Device connection state: ${connectionState}`)
    console.log(`[SystemInfoScreen] Device serial: ${activeDevice.serialNumber}`)
    console.log(`[SystemInfoScreen] Configured sensor info: ${JSON.stringify(sensorInfo.map(s => ({ group: s.groupNumber, name: s.name, sensors: s.sensors.length })))}`)
    console.log(`[SystemInfoScreen] Navigating to diagnostics screen with device:`, {
      id: activeDevice.id,
      name: activeDevice.name,
      serialNumber: activeDevice.serialNumber,
      rssi: activeDevice.rssi,
      vin: activeDevice.vin,
      isConfigured: activeDevice.isConfigured
    })
    navigation.navigate("Diagnostics", { device: activeDevice })
  }

  // Handle factory reset action and confirmation
  const handleFactoryReset = async () => {
    if (!permissions.configurationProfilesEdit) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("configurationProfilesEdit"))
      return
    }

    if (connectionState !== "connected") {
      showCustomAlert("Error", "Device not connected. Please reconnect and try again.")
      return
    }

    setIsResetting(true)

    try {
      // Step 1: Call API to unregister device
      console.log(`Calling API to unregister device: ${activeDevice.serialNumber}`)
      
      try {
        await unregisterDevice(activeDevice.serialNumber).unwrap()
        console.log(`Successfully unregistered device from server: ${activeDevice.serialNumber}`)
      } catch (apiError: any) {
        console.error("Failed to unregister device from server:", apiError)
        
        // Show error with retry option
        const errorMessage = apiError?.data?.message || apiError?.message || "Unknown server error"
        
        showCustomAlert(
          "Server Communication Error",
          `Failed to communicate with our servers: ${errorMessage}\n\nPlease check your internet connection and try again.`,
          [
            { text: "Cancel", style: "cancel", onPress: () => setIsResetting(false) },
            { text: "Retry", onPress: () => handleFactoryReset() },
          ]
        )
        return
      }

      // Step 2: Proceed with device factory reset after successful API call
      console.log(`Proceeding with device factory reset for: ${activeDevice.name} (${activeDevice.id})`)

      const factoryResetBytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef])

      await BleManager.writeCharacteristic(
        activeDevice.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.FACTORY_RESET_UUID,
        factoryResetBytes,
        (message, attempt) => {
          console.log(`Factory reset attempt ${attempt}: ${message}`)
        },
      )

      // COMPREHENSIVE CACHE CLEARING FOR FACTORY RESET
      // Factory reset clears ALL device configuration, so we need to clear all cached data
      
      // First, clear all BLE-related device caches
      BleManager.clearDeviceFromCache(activeDevice.id)
      console.log(`Cleared BLE cache for device: ${activeDevice.name}`)
      
      // Cancel any ongoing operations for this device before proceeding
      BleManager.cancelDeviceOperations(activeDevice.id)
      console.log(`Cancelled ongoing operations for device: ${activeDevice.name}`)

      // Update device cache with factory reset marker, then clear it
      // This ensures the device is marked as reset before cache clearing
      const factoryResetDevice = { 
        ...activeDevice,
        // Mark device as factory reset to indicate it needs reconfiguration
        isFactoryReset: true,
        lastFactoryReset: Date.now(),
        // Clear all configuration-related properties since device will be reset
        isConfigured: false,
        friendlyName: undefined,
        vin: undefined,
        weightBroadcastEnabled: undefined,
        isFskEnabled: undefined,
        fskCurrentlyConnected: 0, // Number, not boolean
        trailerConnected: false,
        axleGroups: [],
        linkedDevices: [],
      }
      
      try {
        // Update device in cache with reset state
        await BleManager.updateDeviceInCache(activeDevice.id, factoryResetDevice)
        
        // Force refresh of all devices to ensure UI reflects the reset state
        await BleManager.refreshDevices()
        console.log(`Refreshed device list after factory reset`)
      } catch (refreshError) {
        console.warn("Failed to refresh device after factory reset:", refreshError)
      }
      
      // Refresh the shared device connection before proceeding
      // This ensures DeviceDetailsScreen has updated data when user navigates back
      try {
        if (refresh) {
          await refresh()
          console.log("Shared device connection refreshed after factory reset")
        }
      } catch (refreshError) {
        console.warn("Failed to refresh shared connection:", refreshError)
      }

      // Cancel any ongoing operations for this device
      BleManager.cancelDeviceOperations(activeDevice.id)
      console.log(`Cancelled ongoing operations for device: ${activeDevice.name}`)

      // Remove this device from favorites since it will lose all configuration
      // After factory reset, the device returns to default state and cached settings are invalid
      if (FavoriteManager.isFavorite(activeDevice.id)) {
        await FavoriteManager.removeFavorite(activeDevice.id)
        console.log(`Removed device ${activeDevice.name} from favorites after factory reset`)
      }

      showCustomAlert(
        "Factory Reset Completed",
        "The device has been successfully unregistered from our servers and reset to factory settings. The device will restart and all configuration will be lost.",
        [
          {
            text: "OK",
            onPress: () => navigation.navigate("Home"),
          },
        ]
      )
    } catch (error) {
      console.error("Factory reset error:", error)
      showCustomAlert(
        "Reset Failed",
        `Failed to perform factory reset: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: () => handleFactoryReset() },
        ]
      )
    } finally {
      setIsResetting(false)
    }
  }

  const handleFinalFactoryResetConfirmation = () => {
    showCustomAlert(
      "Final Confirmation",
      `You are about to perform a factory reset on:\n${activeDevice.name} (S/N: ${activeDevice.serialNumber})\n\nThis will permanently erase ALL data and cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset Device",
          style: "destructive",
          onPress: handleFactoryReset,
        },
      ]
    )
  }

  const confirmFactoryReset = () => {
    if (!permissions.configurationProfilesEdit) {
      showCustomAlert("Permission Denied", getPermissionErrorMessage("configurationProfilesEdit"))
      return
    }

    showCustomAlert(
      "Confirm Factory Reset",
      "This will reset the device to factory settings and erase ALL configuration data including:\n\n• Axle group configurations\n• Calibration data\n• Device settings\n• VIN and asset information\n\nThis action cannot be undone. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset Device",
          style: "destructive",
          onPress: () => {
            // Close current alert first, then show final confirmation
            hideCustomAlert()
            setTimeout(() => handleFinalFactoryResetConfirmation(), 100)
          },
        },
      ]
    )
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

  const isOnline = activeDevice.isOnline !== false

  if (isLoading) {
    return (
      <LoadingScreen
        loadingText="Loading system information..."
        subtext={connectionProgress}
        containerStyle={styles.loadingContainer}
        textStyle={styles.loadingText}
        subtextStyle={styles.loadingSubtext}
        indicatorColor="#1D4185"
      />
    )
  }

  if (isResetting || isUnregistering) {
    const loadingText = isUnregistering ? "Unregistering device..." : "Performing factory reset..."
    const subtext = isUnregistering 
      ? "Communicating with our servers to unregister the device." 
      : "This may take a few moments. Please do not disconnect the device."
    
    return (
      <LoadingScreen
        loadingText={loadingText}
        subtext={subtext}
        containerStyle={styles.loadingContainer}
        textStyle={styles.loadingText}
        subtextStyle={styles.loadingSubtext}
        indicatorColor="#1D4185"
      />
    )
  }

  // Render loading, device info, sensor config, and actions
  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Math.max(20, insets.bottom + 20),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <StatusCard
          connectionState={connectionState}
          deviceName={activeDevice.name}
          deviceSerial={activeDevice.serialNumber}
          connectionProgress={connectionProgress}
          styles={styles}
        />

        {connectionState === "connected" && (
          <>
            <View style={styles.infoCard}>
              <Text style={styles.cardTitle}>Device Information</Text>

              <InfoRow label="Asset ID" value={systemInfo?.friendlyName || activeDevice.name} rowStyle={styles.infoRow} labelStyle={styles.infoLabel} valueStyle={styles.infoValue} />
              <InfoRow label="Serial Number" value={activeDevice.serialNumber} rowStyle={styles.infoRow} labelStyle={styles.infoLabel} valueStyle={styles.infoValue} />
              <InfoRow label="Scale Type" value={systemInfo?.scaleType?.toUpperCase() || "UNKNOWN"} rowStyle={styles.infoRow} labelStyle={styles.infoLabel} valueStyle={styles.infoValue} />
              {systemInfo?.firmwareVersion && (
                <InfoRow label="Firmware Version" value={systemInfo.firmwareVersion} rowStyle={styles.infoRow} labelStyle={styles.infoLabel} valueStyle={styles.infoValue} />
              )}
              {systemInfo?.vin && (
                <InfoRow label="VIN" value={systemInfo.vin} rowStyle={styles.infoRow} labelStyle={styles.infoLabel} valueStyle={styles.infoValue} />
              )}
            </View>

            <View style={styles.actionsCard}>
              <Text style={styles.cardTitle}>System Actions</Text>

              <TouchableOpacity style={styles.primaryButton} onPress={handleDiagnostics}>
                <View style={styles.primaryButtonContent}>
                  <View style={styles.primaryButtonTextContainer}>
                    <Text style={styles.primaryButtonTitle}>Diagnostics</Text>
                    <Text style={styles.primaryButtonSubtitle}>View real-time sensor diagnostics and ADC values</Text>
                  </View>
                </View>
              </TouchableOpacity>

              <TouchableOpacity style={styles.dangerButton} onPress={confirmFactoryReset}>
                <View style={styles.dangerButtonContent}>
                  <View style={styles.dangerButtonTextContainer}>
                    <Text style={styles.dangerButtonTitle}>Factory Reset</Text>
                    <Text style={styles.dangerButtonSubtitle}>Reset device to factory settings</Text>
                  </View>
                </View>
              </TouchableOpacity>

            </View>
          </>
        )}

      </ScrollView>
      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onRequestClose={hideCustomAlert}
      />
    </View>
  )
}

export default SystemInfoScreen