/*
 * DeviceDetailsScreen - GATT-Only Data Screen
 * 
 * This screen reads ALL device data from GATT characteristics, NOT from advertisement data.
 * Advertisement data is used ONLY in ScanScreen for device discovery and basic listing.
 * 
 * Data Source Separation:
 * - ScanScreen: Uses advertisement data for discovery, device cards, and real-time weight display
 * - DeviceDetailsScreen: Uses GATT characteristics for ALL device information and configuration
 * 
 * Connection Flow:
 * 1. On mount: Connect to device using only basic ID/name from scan screen
 * 2. Read ALL device details from GATT characteristics (serial, name, weights, config, etc.)
 * 3. Start continuous GATT polling (every 2 seconds) with fresh reads (NO CACHE)
 * 4. Other screens do only one-time GATT reads when needed
 * 5. On unmount: Disconnect and stop GATT polling
 * 
 * Key Features:
 * - All GATT reads are fresh from device (no caching)
 * - Uses ConnectionContext to track reconnection state
 * - Only this screen maintains persistent connection and continuous polling
 * - Advertisement data is completely ignored once connected
 */

"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import { View, Text, ScrollView, Alert, RefreshControl, TouchableOpacity, Modal, findNodeHandle, Dimensions } from "react-native"
import { useRoute, useFocusEffect, useNavigation } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useConnection } from "../context/ConnectionContext"
import LoadingScreen from "../components/LoadingScreen"
import ReconnectionIndicator from "../components/ReconnectionIndicator"
import type { DeviceDetails, IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/DeviceDetailsStyle"
import DropdownMenu from "../components/DropdownMenu"
import { View as RNView } from "react-native"
import AxleWeightItem from "../components/AxleWeightItem"

type DeviceDetailsScreenRouteProp = RouteProp<RootStackParamList, "DeviceDetails">
type DeviceDetailsNavigationProp = StackNavigationProp<RootStackParamList, "DeviceDetails">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const DeviceDetailsScreen = () => {
  // Navigation and route hooks
  const route = useRoute<DeviceDetailsScreenRouteProp>()
  const navigation = useNavigation<DeviceDetailsNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params

  // State for device, connection, dropdown, etc.
  // Initialize with ONLY the essential data needed for connection (id, name)
  // ALL device details and weights will be read from GATT characteristics, not advertisement data
  const [device, setDevice] = useState<IWeighDevice>({
    id: initialDevice.id,
    name: initialDevice.name || "Unknown Device",
    rssi: initialDevice.rssi || -100,
    isOnline: true, // Assume online if we can navigate to it
    lastSeen: Date.now(),
    // Everything else will be populated from GATT reads
    serialNumber: "Loading...",
    scaleType: "Loading...",
    gvw: 0,
    gcw: undefined,
    friendlyName: undefined,
    vin: undefined,
    axleGroups: [],
    isConfigured: false,
    weightBroadcastEnabled: undefined,
  })
  const [deviceDetails, setDeviceDetails] = useState<DeviceDetails | null>(null)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [refreshing, setRefreshing] = useState(false)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [connectionMessage, setConnectionMessage] = useState<string>("")
  const [lastWeightUpdate, setLastWeightUpdate] = useState<Date>(new Date())
  const [showDropdownMenu, setShowDropdownMenu] = useState(false)
  const menuButtonRef = useRef<RNView | null>(null)
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left?: number } | null>(null)
  const connectionMonitorCleanupRef = useRef<(() => void) | null>(null)
  const gattPollingCleanupRef = useRef<(() => void) | null>(null)
  const isMountedRef = useRef(true)

  // Permission state using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Connection context for coordinating reconnection across screens
  const { 
    setReconnecting, 
    clearReconnecting, 
    isDeviceReconnecting
  } = useConnection()

  const DROPDOWN_MENU_WIDTH = 200

  // Start GATT polling on focus
  useFocusEffect(
    useCallback(() => {
      console.log(`DeviceDetailsScreen focused for device ${device.name}`)

      // Start GATT polling for real-time updates
      startGattPolling()

      return () => {
        console.log(`DeviceDetailsScreen unfocused for device ${device.name}`)
        stopGattPolling()
      }
    }, [device.id, device.name]),
  )

  useEffect(() => {
    // Establish persistent connection on mount and maintain it
    establishPersistentConnection()

    // Cleanup function to disconnect when component unmounts
    return () => {
      // Mark component as unmounted
      isMountedRef.current = false
      
      // Stop GATT polling
      stopGattPolling()
      
      // Clean up connection monitoring
      if (connectionMonitorCleanupRef.current) {
        connectionMonitorCleanupRef.current()
        connectionMonitorCleanupRef.current = null
      }
      
      if (device?.id) {
        console.log(`DeviceDetailsScreen unmounting, disconnecting from device: ${device.name}`)
        // Cancel any pending operations first
        BleManager.cancelDeviceOperations(device.id)
        // Then disconnect from the device
        BleManager.disconnect(device.id).catch((error) => {
          console.warn(`Failed to disconnect from ${device.name} on unmount:`, error)
        })
      }
    }
  }, [])

  // Establish and maintain persistent connection
  const establishPersistentConnection = async () => {
    if (!device?.id || !isMountedRef.current) {
      if (isMountedRef.current) {
        // Show alert if device ID is missing and navigate back
        Alert.alert(
          "Device Error", 
          "Device information is missing. Please try again.",
          [
            {
              text: "OK",
              onPress: () => navigation.goBack()
            }
          ]
        )
      }
      return
    }

    // Declare timeout variable outside try-catch for access in both blocks
    let connectionTimeout: NodeJS.Timeout | null = null

    try {
      if (!isMountedRef.current) return
      setConnectionState("connecting")
      setConnectionMessage("Connecting to Device...")
      console.log(`Establishing persistent connection to ${device.name}...`)

      // Set a timeout to prevent infinite loading
      connectionTimeout = setTimeout(() => {
        if (!isMountedRef.current) return
        console.warn(`Connection timeout for ${device.name}, failed to load device data`)
        
        // Show alert and navigate back on timeout
        Alert.alert(
          "Connection Timeout", 
          `Failed to connect and read data from ${device.name || "device"} within 30 seconds. Please try again.`,
          [
            {
              text: "OK",
              onPress: () => {
                if (isMountedRef.current) {
                  navigation.goBack()
                }
              }
            }
          ]
        )
      }, 30000) // 30 second timeout (increased from 15s to allow more time for data loading)

      const isConnected = await BleManager.isDeviceConnected(device.id)
      if (!isConnected && isMountedRef.current) {
        // Use progress callback to update connection messages
        await BleManager.connect(device.id, (message: string, attempt: number) => {
          if (isMountedRef.current) {
            setConnectionMessage(message)
          }
        })
      }

      if (!isMountedRef.current) return
      
      setConnectionState("connected")
      setConnectionMessage("Connected successfully")
      console.log(`Persistent connection established to ${device.name}`)

      // Load initial device details using direct GATT reads (no advertisement data used)
      if (isMountedRef.current) {
        setConnectionMessage("Reading device information from GATT...")
        console.log(`DeviceDetailsScreen: Reading ALL device data from GATT characteristics for ${device.id} (ignoring advertisement data)`)
        
        // Double-check connection before attempting GATT read
        const stillConnected = await BleManager.isDeviceConnected(device.id)
        if (!stillConnected) {
          throw new Error("Device disconnected before reading GATT data")
        }
        
        // This will throw an error if it fails after retries, which will be caught by our catch block
        const gattData = await BleManager.readDeviceDetailsScreenData(device.id)
        
        // Debug: Log the GATT data to see what we're receiving
        console.log(`DeviceDetailsScreen: GATT data received:`, {
          serialNumber: gattData.serialNumber,
          friendlyName: gattData.friendlyName,
          firmwareVersion: gattData.firmwareVersion,
          vin: gattData.vin,
          scaleType: gattData.scaleType,
          gvw: gattData.gvw,
          gcw: gattData.gcw
        })
        
        // Validate that we received essential data - if not, throw an error
        if (!gattData || (gattData.gvw === undefined && !gattData.serialNumber && !gattData.friendlyName)) {
          throw new Error("Failed to read essential device data from GATT characteristics")
        }
        
        if (isMountedRef.current) {
          // Replace ALL device data with GATT readings - advertisement data is ignored
          const updatedDevice: IWeighDevice = {
            // Preserve only connection-essential fields
            id: device.id,
            rssi: device.rssi,
            isOnline: device.isOnline,
            lastSeen: device.lastSeen,
            // Replace everything else with GATT data
            name: gattData.friendlyName || gattData.serialNumber || "Unknown Device",
            serialNumber: gattData.serialNumber || "Unknown",
            friendlyName: gattData.friendlyName,
            vin: gattData.vin,
            scaleType: gattData.scaleType || "iWeigh",
            gvw: gattData.gvw,
            gcw: gattData.gcw,
            weightBroadcastEnabled: gattData.weightBroadcast,
            axleGroups: gattData.axleGroups,
            isConfigured: (gattData.scaleStatus && (gattData.scaleStatus & 0x04) !== 0) || false,
          }
          setDevice(updatedDevice)

          const initialDetails: DeviceDetails = {
            firmwareVersion: gattData.firmwareVersion || "",
            vin: gattData.vin || "",
            gvw: gattData.gvw,
            gcw: gattData.gcw || 0,
            scaleStatus: gattData.scaleStatus || 0,
            sequenceNumber: gattData.sequenceNumber || 0,
            uptime: 0,
            weightBroadcast: gattData.weightBroadcast || false,
            axleGroups: gattData.axleGroups,
            linkedDevices: [],
          }
          setDeviceDetails(initialDetails)
          
          // Clear the connection timeout since we successfully loaded data
          if (connectionTimeout) {
            clearTimeout(connectionTimeout)
            connectionTimeout = null
          }
          
          // Data successfully loaded - stop showing loading screen
          setIsInitialLoading(false)
          console.log(`DeviceDetailsScreen: Initial data load complete for ${device.id}`)
        }
      }

      // Start monitoring connection health and GATT polling
      if (isMountedRef.current) {
        startConnectionMonitoring()
        startGattPolling()
      }
    } catch (error) {
      console.error("Failed to establish persistent connection or read device data:", error)
      if (!isMountedRef.current) return
      
      // Clear the timeout since we're handling the error
      if (connectionTimeout) {
        clearTimeout(connectionTimeout)
        connectionTimeout = null
      }
      
      // Show alert and navigate back instead of showing incomplete screen
      const errorMessage = error instanceof Error ? error.message : "Unknown error"
      const isConnectionError = errorMessage.includes("not connected") || errorMessage.includes("disconnected")
      
      Alert.alert(
        isConnectionError ? "Connection Failed" : "Reading Failed", 
        isConnectionError 
          ? `Failed to connect to ${device.name || "device"}. Please try again.`
          : `Failed to read device data from ${device.name || "device"}. ${errorMessage}`,
        [
          {
            text: "OK",
            onPress: () => {
              if (isMountedRef.current) {
                navigation.goBack()
              }
            }
          }
        ]
      )
    }
    // Note: Removed finally block - loading only stops when data is successfully loaded
  }

  // Monitor connection health and silently reconnect if needed
  const startConnectionMonitoring = () => {
    // Clear any existing monitoring
    if (connectionMonitorCleanupRef.current) {
      connectionMonitorCleanupRef.current()
    }

    const connectionCheckInterval = setInterval(async () => {
      if (!device?.id || !isMountedRef.current) {
        clearInterval(connectionCheckInterval)
        return
      }

      try {
        const isConnected = await BleManager.isDeviceConnected(device.id)
        if (!isConnected && connectionState === "connected" && isMountedRef.current) {
          console.log(`Connection lost to ${device.name}, attempting silent reconnection...`)
          setConnectionState("connecting")
          
          // Set reconnection state in context to show floating indicator
          setReconnecting(device.id, "Trying to reconnect...")
          
          await BleManager.connect(device.id)
          if (isMountedRef.current) {
            setConnectionState("connected")
            console.log(`Silent reconnection successful to ${device.name}`)
            
            // Clear reconnection state from context
            clearReconnecting()
          }
        }
      } catch (error) {
        console.warn("Connection monitoring check failed:", error)
        
        // Clear reconnection state on error
        clearReconnecting()
        
        if (connectionState === "connected" && isMountedRef.current) {
          setConnectionState("failed")
          // Retry establishing connection using silent reconnection only if still mounted
          setTimeout(() => {
            if (isMountedRef.current) {
              attemptSilentReconnection()
            }
          }, 5000)
        }
      }
    }, 10000) // Check every 10 seconds

    // Store cleanup function
    connectionMonitorCleanupRef.current = () => clearInterval(connectionCheckInterval)
  }

  // Silent reconnection without affecting loading state
  const attemptSilentReconnection = async () => {
    if (!device?.id || !isMountedRef.current) return

    try {
      if (!isMountedRef.current) return
      setConnectionState("connecting")
      console.log(`Attempting silent reconnection to ${device.name}...`)

      // Set reconnection state in context to show floating indicator
      setReconnecting(device.id, "Trying to reconnect...")

      const isConnected = await BleManager.isDeviceConnected(device.id)
      if (!isConnected && isMountedRef.current) {
        await BleManager.connect(device.id)
      }

      if (!isMountedRef.current) return
      setConnectionState("connected")
      console.log(`Silent reconnection successful to ${device.name}`)

      // Clear reconnection state from context
      clearReconnecting()

      // Load device details using GATT characteristics only (no advertisement data)
      if (!deviceDetails && isMountedRef.current) {
        const gattData = await BleManager.readDeviceDetailsScreenData(device.id)
        
        if (isMountedRef.current) {
          const initialDetails: DeviceDetails = {
            firmwareVersion: gattData.firmwareVersion || "",
            vin: gattData.vin || "",
            gvw: gattData.gvw,
            gcw: gattData.gcw || 0,
            scaleStatus: gattData.scaleStatus || 0,
            sequenceNumber: gattData.sequenceNumber || 0,
            uptime: 0,
            weightBroadcast: gattData.weightBroadcast || false,
            axleGroups: gattData.axleGroups,
            linkedDevices: [],
          }
          setDeviceDetails(initialDetails)
        }
      }

      // Restart monitoring connection health and GATT polling
      if (isMountedRef.current) {
        startConnectionMonitoring()
        startGattPolling()
      }
    } catch (error) {
      console.error("Silent reconnection failed:", error)
      
      // Clear reconnection state on error
      clearReconnecting()
      
      if (!isMountedRef.current) return
      
      setConnectionState("failed")
      // Retry connection after delay only if still mounted
      setTimeout(() => {
        if (isMountedRef.current) {
          attemptSilentReconnection()
        }
      }, 5000)
    }
  }

  // GATT polling for real-time device data updates - NO CACHE, ALWAYS READ FRESH FROM DEVICE
  const startGattPolling = () => {
    // Clear any existing polling
    stopGattPolling()

    const pollingInterval = setInterval(async () => {
      if (!device?.id || !isMountedRef.current || connectionState !== "connected") {
        return
      }

      try {
        // Direct GATT read - always fresh data from device, no advertisement data or caching
        const gattData = await BleManager.readDeviceDetailsScreenData(device.id)
        
        if (!isMountedRef.current) return

        // Update device state with fresh GATT data only (no advertisement data fallbacks)
        const updatedDevice: IWeighDevice = {
          // Preserve connection metadata
          id: device.id,
          rssi: device.rssi,
          isOnline: device.isOnline,
          lastSeen: Date.now(),
          // All device data from GATT characteristics
          gvw: gattData.gvw,
          gcw: gattData.gcw,
          serialNumber: gattData.serialNumber || "Unknown",
          friendlyName: gattData.friendlyName,
          name: gattData.friendlyName || gattData.serialNumber || "Unknown Device",
          scaleType: gattData.scaleType || "iWeigh",
          vin: gattData.vin,
          weightBroadcastEnabled: gattData.weightBroadcast,
          axleGroups: gattData.axleGroups,
          isConfigured: (gattData.scaleStatus && (gattData.scaleStatus & 0x04) !== 0) || false,
        }

        setDevice(updatedDevice)
        setLastWeightUpdate(new Date())

        // Update device details with fresh GATT data (no cache)
        const updatedDetails: DeviceDetails = {
          firmwareVersion: gattData.firmwareVersion || deviceDetails?.firmwareVersion || "",
          vin: gattData.vin || deviceDetails?.vin || "",
          gvw: gattData.gvw,
          gcw: gattData.gcw || 0,
          scaleStatus: gattData.scaleStatus || 0,
          sequenceNumber: gattData.sequenceNumber || 0,
          uptime: deviceDetails?.uptime || 0,
          weightBroadcast: gattData.weightBroadcast || false,
          axleGroups: gattData.axleGroups,
          linkedDevices: deviceDetails?.linkedDevices || [],
        }

        setDeviceDetails(updatedDetails)

        console.log(`GATT polling update for ${device.name}: GVW=${gattData.gvw}kg, axles=${gattData.axleGroups.length} [FRESH GATT READ - NO ADVERTISEMENT DATA]`)
      } catch (error) {
        console.warn("GATT polling failed:", error)
        // Don't stop polling on single failures, just log the error
      }
    }, 2000) // Poll every 2 seconds for real-time weight updates

    // Store cleanup function
    gattPollingCleanupRef.current = () => clearInterval(pollingInterval)
  }

  const stopGattPolling = () => {
    if (gattPollingCleanupRef.current) {
      gattPollingCleanupRef.current()
      gattPollingCleanupRef.current = null
    }
  }

  // Pull-to-refresh handler - reads fresh data from GATT characteristics only
  const onRefresh = async () => {
    setRefreshing(true)
    try {
      if (connectionState === "connected") {
        // Read fresh device data from GATT characteristics (no advertisement data)
        const gattData = await BleManager.readDeviceDetailsScreenData(device.id)
        
        // Update device state with fresh GATT data only
        const updatedDevice: IWeighDevice = {
          // Preserve connection metadata
          id: device.id,
          rssi: device.rssi,
          isOnline: device.isOnline,
          lastSeen: Date.now(),
          // All device data from GATT characteristics
          gvw: gattData.gvw,
          gcw: gattData.gcw,
          serialNumber: gattData.serialNumber || "Unknown",
          friendlyName: gattData.friendlyName,
          name: gattData.friendlyName || gattData.serialNumber || "Unknown Device",
          scaleType: gattData.scaleType || "iWeigh",
          vin: gattData.vin,
          weightBroadcastEnabled: gattData.weightBroadcast,
          axleGroups: gattData.axleGroups,
          isConfigured: (gattData.scaleStatus && (gattData.scaleStatus & 0x04) !== 0) || false,
        }

        setDevice(updatedDevice)

        // Update device details with fresh GATT data
        const updatedDetails: DeviceDetails = {
          firmwareVersion: gattData.firmwareVersion || deviceDetails?.firmwareVersion || "",
          vin: gattData.vin || deviceDetails?.vin || "",
          gvw: gattData.gvw,
          gcw: gattData.gcw || 0,
          scaleStatus: gattData.scaleStatus || 0,
          sequenceNumber: gattData.sequenceNumber || 0,
          uptime: deviceDetails?.uptime || 0,
          weightBroadcast: gattData.weightBroadcast || false,
          axleGroups: gattData.axleGroups,
          linkedDevices: deviceDetails?.linkedDevices || [],
        }

        setDeviceDetails(updatedDetails)
      } else {
        // Try to re-establish connection if not connected (using silent reconnection)
        await attemptSilentReconnection()
      }
    } catch (error) {
      console.error("Refresh error:", error)
      Alert.alert("Refresh Error", "Failed to refresh device data")
    } finally {
      setRefreshing(false)
    }
  }

  // Prefer connected data, fallback to broadcast
  const displayName = device.name || "Unknown"
  const displayGvw = deviceDetails?.gvw ?? device.gvw
  const displayGcw = deviceDetails?.gcw ?? device.gcw
  const displayAxleGroups = deviceDetails?.axleGroups?.length ? deviceDetails.axleGroups : device.axleGroups

  // Utility: color for weight value
  const getWeightStatusColor = (weight: number) => {
    if (weight === 0) return "#6A7283"
    if (weight > 0) return "#1D4185"
    return "#FF4444"
  }

  // Utility: color for signal strength
  const getSignalColor = (rssi: number) => {
    if (rssi > -50) return "#41851d"
    if (rssi > -70) return "#d9a322"
    return "#FF0000"
  }

  // Utility: signal bars for RSSI
  const getSignalBars = (rssi: number) => {
    if (rssi > -50) return [true, true, true, true]
    if (rssi > -60) return [true, true, true, false]
    if (rssi > -70) return [true, true, false, false]
    if (rssi > -80) return [true, false, false, false]
    return [false, false, false, false]
  }

  // Is the device currently online?
  const isOnline = device.isOnline !== false

  // Navigation handlers for dropdown menu actions
  const handleConfigureSensors = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.sensorSetupRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("sensorSetupRead"))
      return
    }
    navigation.navigate("SensorSetup", { device })
  }

  const handleSetupDevice = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.sensorSetupRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("sensorSetupRead"))
      return
    }
    navigation.navigate("SensorSetup", { device })
  }

  const handleCalibrate = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.calibrationRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("calibrationRead"))
      return
    }
    navigation.navigate("Calibration", { device })
  }

  const handleDeviceSettings = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.preferencesRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("preferencesRead"))
      return
    }
    navigation.navigate("Settings", { device })
  }

  const handleSystemInfo = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.configurationProfilesRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("configurationProfilesRead"))
      return
    }
    navigation.navigate("SystemInfo", { device })
  }

  const handleLinkedVehicles = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.linkedAssetsRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("linkedAssetsRead"))
      return
    }
    navigation.navigate("LinkedVehicles", { device })
  }

  // Open the dropdown menu below the hamburger button
  const openDropdownMenu = () => {
    if (menuButtonRef.current) {
      menuButtonRef.current?.measureInWindow((x: number, y: number, width: number, height: number) => {
        const windowWidth = Dimensions.get("window").width
        let left = x
        if (x + DROPDOWN_MENU_WIDTH > windowWidth) {
          left = windowWidth - DROPDOWN_MENU_WIDTH - 8 // 8px margin from right
        }
        setDropdownPosition({ top: y + height, left: Math.max(0, left) })
        setShowDropdownMenu(true)
      })
    } else {
      setShowDropdownMenu(true)
    }
  }

  // Utility: convert kg to lbs
  const kgToLbs = (kg: number) => Math.round(kg * 2.20462)

  // Show loading screen while establishing initial connection and loading data
  if (isInitialLoading) {
    return (
      <View style={styles.container}>
        <LoadingScreen
          loadingText="Loading Device Data"
          subtext={connectionMessage || `Connecting and reading device information...`}
          containerStyle={styles.loadingContainer}
          textStyle={styles.loadingText}
          subtextStyle={styles.loadingSubtext}
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <ReconnectionIndicator />
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Math.max(20, insets.bottom + 20),
          },
      ]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Show warning if device is not configured */}
      {!device.isConfigured && (
        <TouchableOpacity style={styles.warningCard} onPress={handleSetupDevice}>
          <View style={styles.warningIcon}>
            <Text style={styles.warningIconText}>⚠️</Text>
          </View>
          <View style={styles.warningContent}>
            <Text style={styles.warningTitle}>Device Not Configured</Text>
            <Text style={styles.warningMessage}>
              This device needs to be configured before it can provide accurate weight data. Tap to configure now.
            </Text>
          </View>
          <View style={styles.warningArrow}>
            <Text style={styles.warningArrowText}>→</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Main device card with header and axle weights */}
      <View style={[styles.deviceCard, !isOnline && styles.deviceCardOffline]}>
        {/* Device header with asset info and hamburger menu */}
        <View style={[styles.deviceHeader, !isOnline && styles.deviceHeaderOffline]}>
          <View style={styles.deviceHeaderContent}>
            <View style={styles.deviceHeaderLeft}>
              {/* Asset ID: Always show serial number (S/N) */}
              <Text style={styles.assetIdLabel}>
                Asset ID: <Text style={styles.assetIdValue}>{device.serialNumber || "S/N: Unknown"}</Text>
              </Text>
              {/* Device: Show friendly name if available, otherwise device name */}
              <Text style={styles.deviceLabel}>
                Device: <Text style={styles.deviceValue}>{device.friendlyName || displayName}</Text>
              </Text>
              <Text style={styles.assetTypeLabel}>
                Asset Type: <Text style={styles.assetTypeValue}>
                  {device.isConfigured ? device.scaleType.toUpperCase() : "UNCONFIGURED"}
                </Text>
              </Text>
              <Text style={styles.registrationLabel}>
                Registration:{" "}
                <Text style={styles.registrationValue}>{device.isConfigured ? "REGISTERED" : "UNREGISTERED"}</Text>
              </Text>
              {/* Only show weights if weight broadcast is enabled */}
              {device.weightBroadcastEnabled === false ? (
                <View style={[styles.statusBadge, styles.unconfiguredBadge, { marginTop: 8 }]}> 
                  <Text style={styles.statusBadgeText}>Weight broadcast disabled</Text>
                </View>
              ) : (
                <>
                  {isOnline && displayGvw !== undefined && (
                    <Text style={styles.gvwLabel}>
                      GVW: <Text style={styles.gvwValue}>{displayGvw.toLocaleString()} kg</Text>
                    </Text>
                  )}
                  {isOnline && displayGcw !== undefined && displayGcw !== null && (
                    <Text style={styles.gvwLabel}>
                      GCW: <Text style={styles.gvwValue}>{displayGcw.toLocaleString()} kg</Text>
                    </Text>
                  )}
                </>
              )}
            </View>
            <View style={styles.deviceHeaderRight}>
              <TouchableOpacity
                ref={menuButtonRef}
                style={styles.menuButton}
                onPress={openDropdownMenu}
              >
                <View style={styles.menuButtonContainer}>
                  <Text style={styles.menuIcon}>☰</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Axle weights section, only if online and data available and weight broadcast is enabled */}
        {device.weightBroadcastEnabled !== false && isOnline && displayAxleGroups && displayAxleGroups.length > 0 && (
          <>
            {/* Axle Weights Header - Gray Section */}
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>

            {/* Axle Weights List - White Section */}
            <View style={styles.axleWeightsList}>
              {(() => {
                // Filter to only show configured axle groups (not default "Axle X" or "axle #X" names)
                const configuredAxleGroups = displayAxleGroups.filter(
                  (axleGroup) =>
                    axleGroup.name &&
                    axleGroup.name.trim() &&
                    !axleGroup.name.match(/^Axle \d+$/i) &&
                    !axleGroup.name.match(/^axle #\d*$/i),
                )
                if (configuredAxleGroups.length === 0) {
                  return (
                    <AxleWeightItem
                      name="No configured axles"
                      value="0 kg"
                      styles={styles}
                    />
                  )
                }
                return configuredAxleGroups.map((axleGroup, index) => {
                  const axleName =
                    axleGroup.name?.trim()
                      ? axleGroup.name.charAt(0).toUpperCase() + axleGroup.name.slice(1)
                      : `Axle ${index + 1}`
                  return (
                    <AxleWeightItem
                      key={`${device.id}-axle-${index}`}
                      name={axleName}
                      value={`${axleGroup.weight.toLocaleString()} kg`}
                      valueColor={getWeightStatusColor(axleGroup.weight)}
                      styles={styles}
                    />
                  )
                })
              })()}
            </View>
          </>
        )}

        {/* Show message if no axle data available and weight broadcast is enabled */}
        {device.weightBroadcastEnabled !== false && isOnline && (!displayAxleGroups || displayAxleGroups.length === 0) && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>
            <View style={styles.axleWeightsList}>
              <AxleWeightItem
                name="No axle data available"
                value="0 kg"
                styles={styles}
              />
            </View>
          </>
        )}
        {/* If weight broadcast is disabled, show a message instead of axle weights */}
        {device.weightBroadcastEnabled === false && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>
            <View style={styles.axleWeightsList}>
              <AxleWeightItem
                name="Weight broadcast disabled"
                value={"-"}
                styles={styles}
              />
            </View>
          </>
        )}

        {/* Dropdown menu for device actions */}
        <DropdownMenu
          visible={showDropdownMenu}
          onRequestClose={() => setShowDropdownMenu(false)}
          overlayStyle={styles.modalOverlay}
          menuStyle={[
            styles.dropdownMenu,
            dropdownPosition && {
              position: "absolute",
              top: dropdownPosition.top,
              left: dropdownPosition.left,
            },
          ]}
        >
          <TouchableOpacity style={styles.dropdownItem} onPress={handleConfigureSensors}>
            <Text style={styles.dropdownItemText}>Configure Sensors</Text>
          </TouchableOpacity>
          {device.scaleType === "truck" && (
            <TouchableOpacity style={styles.dropdownItem} onPress={handleLinkedVehicles}>
              <Text style={styles.dropdownItemText}>Linked Vehicles</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.dropdownItem} onPress={handleCalibrate}>
            <Text style={styles.dropdownItemText}>Calibrate Weights</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.dropdownItem} onPress={handleDeviceSettings}>
            <Text style={styles.dropdownItemText}>Device Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.dropdownItem} onPress={handleSystemInfo}>
            <Text style={styles.dropdownItemText}>System Information</Text>
          </TouchableOpacity>
        </DropdownMenu>
      </View>
    </ScrollView>
    </View>
  )
}

// Utility: get time since last seen for device
const getTimeSinceLastSeen = (lastSeen?: number) => {
  if (!lastSeen) return "unknown"

  const now = Date.now()
  const timeDiff = now - lastSeen
  const minutes = Math.floor(timeDiff / 60000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (days > 0) return `${days}d ago`
  if (hours > 0) return `${hours}h ago`
  if (minutes > 0) return `${minutes}m ago`
  return "just now"
}

export default DeviceDetailsScreen
