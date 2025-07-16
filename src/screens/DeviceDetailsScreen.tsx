"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import { View, Text, ScrollView, Alert, RefreshControl, TouchableOpacity, Modal, findNodeHandle, Dimensions } from "react-native"
import { useRoute, useFocusEffect, useNavigation } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import LoadingScreen from "../components/LoadingScreen"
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
  const [device, setDevice] = useState<IWeighDevice>(initialDevice)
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
  const isMountedRef = useRef(true)

  // Permission state using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  const DROPDOWN_MENU_WIDTH = 200

  // Register/unregister BLE device update callback on focus
  useFocusEffect(
    useCallback(() => {
      console.log(`DeviceDetailsScreen focused for device ${device.name}`)

      // Register for real-time updates for this specific device
      BleManager.registerDeviceUpdateCallback(device.id, handleDeviceUpdate)

      return () => {
        console.log(`DeviceDetailsScreen unfocused for device ${device.name}`)
        BleManager.unregisterDeviceUpdateCallback(device.id)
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
      
      // Clean up connection monitoring
      if (connectionMonitorCleanupRef.current) {
        connectionMonitorCleanupRef.current()
        connectionMonitorCleanupRef.current = null
      }
      
      if (device?.id) {
        console.log(`DeviceDetailsScreen unmounting, disconnecting from device: ${device.name}`)
        BleManager.cancelDeviceOperations(device.id)
        BleManager.disconnect(device.id).catch((error) => {
          console.warn("Failed to disconnect during DeviceDetailsScreen cleanup:", error)
        })
      }
    }
  }, [])

  // Establish and maintain persistent connection
  const establishPersistentConnection = async () => {
    if (!device?.id || !isMountedRef.current) {
      if (isMountedRef.current) setIsInitialLoading(false)
      return
    }

    try {
      if (!isMountedRef.current) return
      setConnectionState("connecting")
      setConnectionMessage("Connecting to Device...")
      console.log(`Establishing persistent connection to ${device.name}...`)

      // Set a timeout to prevent infinite loading
      const connectionTimeout = setTimeout(() => {
        if (!isMountedRef.current) return
        console.warn(`Connection timeout for ${device.name}, continuing with broadcast data only`)
        setConnectionState("failed")
        setConnectionMessage("Connection failed")
        setIsInitialLoading(false)
      }, 15000) // 15 second timeout

      const isConnected = await BleManager.isDeviceConnected(device.id)
      if (!isConnected && isMountedRef.current) {
        // Use progress callback to update connection messages
        await BleManager.connect(device.id, (message: string, attempt: number) => {
          if (isMountedRef.current) {
            setConnectionMessage(message)
          }
        })
      }

      clearTimeout(connectionTimeout)
      if (!isMountedRef.current) return
      
      setConnectionState("connected")
      setConnectionMessage("Connected successfully")
      console.log(`Persistent connection established to ${device.name}`)

      // Load device details if not already loaded
      if (!deviceDetails && isMountedRef.current) {
        setConnectionMessage("Loading device details...")
        const details = await BleManager.readDeviceDetails(device.id)
        if (isMountedRef.current) setDeviceDetails(details)
      }

      // Start monitoring connection health
      if (isMountedRef.current) startConnectionMonitoring()
    } catch (error) {
      console.error("Failed to establish persistent connection:", error)
      if (!isMountedRef.current) return
      
      setConnectionState("failed")
      setConnectionMessage("Connection failed, retrying...")
      // Retry connection after delay only if still mounted
      setTimeout(() => {
        if (isMountedRef.current) {
          establishPersistentConnection()
        }
      }, 3000)
    } finally {
      if (isMountedRef.current) setIsInitialLoading(false)
    }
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
          
          await BleManager.connect(device.id)
          if (isMountedRef.current) {
            setConnectionState("connected")
            console.log(`Silent reconnection successful to ${device.name}`)
          }
        }
      } catch (error) {
        console.warn("Connection monitoring check failed:", error)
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

      const isConnected = await BleManager.isDeviceConnected(device.id)
      if (!isConnected && isMountedRef.current) {
        await BleManager.connect(device.id)
      }

      if (!isMountedRef.current) return
      setConnectionState("connected")
      console.log(`Silent reconnection successful to ${device.name}`)

      // Load device details if not already loaded
      if (!deviceDetails && isMountedRef.current) {
        const details = await BleManager.readDeviceDetails(device.id)
        if (isMountedRef.current) setDeviceDetails(details)
      }

      // Restart monitoring connection health
      if (isMountedRef.current) startConnectionMonitoring()
    } catch (error) {
      console.error("Silent reconnection failed:", error)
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

  // BLE device update handler
  const handleDeviceUpdate = useCallback((updatedDevice: IWeighDevice) => {
    console.log(`Real-time weight update for ${updatedDevice.name}: GVW=${updatedDevice.gvw}kg`)
    setDevice(updatedDevice)
    setLastWeightUpdate(new Date())
  }, [])

  // Pull-to-refresh handler
  const onRefresh = async () => {
    setRefreshing(true)
    try {
      if (connectionState === "connected") {
        const details = await BleManager.readDeviceDetails(device.id)
        setDeviceDetails(details)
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

  // Show loading screen while establishing initial connection
  if (isInitialLoading) {
    return (
      <View style={styles.container}>
        <LoadingScreen
          loadingText="Connecting to Device"
          subtext={connectionMessage || `Establishing connection to ${device.name || 'device'}...`}
          containerStyle={styles.loadingContainer}
          textStyle={styles.loadingText}
          subtextStyle={styles.loadingSubtext}
        />
      </View>
    )
  }

  return (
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
              <Text style={styles.assetIdLabel}>
                Asset ID: <Text style={styles.assetIdValue}>{device.serialNumber || displayName}</Text>
              </Text>
              <Text style={styles.deviceLabel}>
                Device: <Text style={styles.deviceValue}>{displayName}</Text>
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
