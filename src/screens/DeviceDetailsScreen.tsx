/*
 * DeviceDetailsScreen - GATT-Only Data Screen (DEPRECATED: Polling Removed)
 * 
 * This screen reads device data from GATT characteristics on initial connection only.
 * Advertisement data is used ONLY in ScanScreen for device discovery and basic listing.
 * 
 * DEPRECATED FEATURES:
 * - Continuous GATT polling (removed for performance)
 * - Real-time weight updates (now handled by ScanScreen advertisement data)
 * 
 * Data Source Separation:
 * - ScanScreen: Uses advertisement data for discovery, device cards, and real-time weight display
 * - DeviceDetailsScreen: Uses GATT characteristics for device information on connection only
 * 
 * Connection Flow:
 * 1. On mount: Connect to device using only basic ID/name from scan screen
 * 2. Read device details from GATT characteristics ONCE (serial, name, weights, config, etc.)
 * 3. Maintain connection monitoring only (no continuous polling)
 * 4. On unmount: Disconnect from device
 * 
 * Key Features:
 * - Single GATT read on connection (no continuous polling)
 * - Uses ConnectionContext to track reconnection state
 * - Advertisement data is completely ignored once connected
 * - Pull-to-refresh still available for manual updates
 */

"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import { View, Text, ScrollView, Alert, RefreshControl, TouchableOpacity, Modal, findNodeHandle, Dimensions, ActivityIndicator } from "react-native"
import { useRoute, useFocusEffect, useNavigation } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import * as Progress from 'react-native-progress'
import { BleManager } from "../services/BleManager"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useConnection } from "../context/ConnectionContext"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import { useDispatch } from "react-redux"
import { startAutoReconnect, handleUnexpectedDisconnection } from "../store/deviceConnectionSlice"
import type { AppDispatch } from "../store/store"
import LoadingScreen from "../components/LoadingScreen"
import ReconnectionIndicator from "../components/ReconnectionIndicator"
import LinkedAssetItem from "../components/LinkedAssetItem"
import type { DeviceDetails, IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/DeviceDetailsStyle"
import DropdownMenu from "../components/DropdownMenu"
import { View as RNView } from "react-native"
import AxleWeightItem from "../components/AxleWeightItem"
import AxleGroupsService from "../services/AxleGroupsService"
import { useWeightFormatter } from "../hooks/useWeightFormatter"

type DeviceDetailsScreenRouteProp = RouteProp<RootStackParamList, "DeviceDetails">
type DeviceDetailsNavigationProp = StackNavigationProp<RootStackParamList, "DeviceDetails">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const DeviceDetailsScreen = () => {
  // Navigation and route hooks
  const route = useRoute<DeviceDetailsScreenRouteProp>()
  const navigation = useNavigation<DeviceDetailsNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params
  const dispatch = useDispatch<AppDispatch>()
  const { formatWeight } = useWeightFormatter()

  // Initialize device connection as owner with auto-connect and auto-disconnect
  const {
    device,
    deviceDetails,
    connectionState,
    connectionMessage,
    error,
    isInitialLoading,
    connect,
    refresh,
    disconnect,
    isConnected,
    isConnecting,
  } = useDeviceConnection(initialDevice, {
    isOwner: true,
    autoConnect: true,
    autoDisconnect: true,
  })

  // Local state for UI elements
  const [refreshing, setRefreshing] = useState(false)
  const [showDropdownMenu, setShowDropdownMenu] = useState(false)
  const menuButtonRef = useRef<RNView | null>(null)
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left?: number } | null>(null)

  // State for linked assets polling
  const [linkedAssets, setLinkedAssets] = useState<import("../types/Device").LinkedAsset[]>([])
  const [isPollingLinkedAssets, setIsPollingLinkedAssets] = useState(false)
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const isMountedRef = useRef(true)

  // State for high-frequency weight polling
  const [currentWeights, setCurrentWeights] = useState<{ gvw: number; gcw?: number } | null>(null)
  const [isPollingWeights, setIsPollingWeights] = useState(false)
  const weightPollingIntervalRef = useRef<NodeJS.Timeout | null>(null)

  // Lazy loading state for progressive data loading - start with loading states true
  const [isLoadingWeightData, setIsLoadingWeightData] = useState(true)
  const [isLoadingLinkedAssets, setIsLoadingLinkedAssets] = useState(true)
  const [hasLoadedInitialData, setHasLoadedInitialData] = useState(false)

  const POLLING_INTERVAL = 50 // 50ms for linked assets
  const WEIGHT_POLLING_INTERVAL = 50 // 50ms for GVW/GCW

  // Permission state using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Connection context for coordinating reconnection across screens
  const { 
    setReconnecting, 
    clearReconnecting, 
    isDeviceReconnecting
  } = useConnection()

  const DROPDOWN_MENU_WIDTH = 200

  // Handle connection errors by showing alert and navigating back
  useEffect(() => {
    if (error && connectionState === "failed") {
      const isConnectionError = error.includes("not connected") || error.includes("disconnected")
      
      Alert.alert(
        isConnectionError ? "Connection Failed" : "Reading Failed",
        isConnectionError 
          ? `Failed to connect to ${initialDevice.name || "device"}. Please try again.`
          : `Failed to read device data from ${initialDevice.name || "device"}. ${error}`,
        [
          {
            text: "OK",
            onPress: () => navigation.goBack()
          }
        ]
      )
    }
  }, [error, connectionState, initialDevice.name, navigation])

  // Connection monitoring for reconnection state in context
  useEffect(() => {
    if (connectionState === "connecting" && device?.id) {
      setReconnecting(device.id, "Trying to reconnect...")
    } else if (connectionState === "reconnecting" && device?.id) {
      setReconnecting(device.id, "Reconnecting automatically...")
    } else if (connectionState === "connected") {
      clearReconnecting()
    } else if (connectionState === "failed") {
      clearReconnecting()
    }
  }, [connectionState, device?.id, setReconnecting, clearReconnecting])

  // Connection monitoring with automatic reconnection
  useEffect(() => {
    let connectionCheckInterval: NodeJS.Timeout | null = null

    if (device?.id && connectionState === "connected") {
      // Start monitoring connection every 5 seconds
      connectionCheckInterval = setInterval(async () => {
        try {
          const isStillConnected = await BleManager.isDeviceConnected(device.id)
          
          if (!isStillConnected && connectionState === "connected") {
            console.log(`Device ${device.name} disconnected unexpectedly, triggering auto-reconnection`)
            
            // Handle unexpected disconnection
            dispatch(handleUnexpectedDisconnection())
            
            // Start auto-reconnection process
            dispatch(startAutoReconnect())
          }
        } catch (error) {
          console.error("Error checking connection status:", error)
        }
      }, 5000) // Check every 5 seconds
    }

    return () => {
      if (connectionCheckInterval) {
        clearInterval(connectionCheckInterval)
      }
    }
  }, [device?.id, connectionState, dispatch])

  // Pull-to-refresh handler - uses Redux refresh action
  const onRefresh = async () => {
    setRefreshing(true)
    try {
      if (isConnected) {
        await refresh()
        
        // Also manually refresh linked assets
        if (device?.id) {
          try {
            const updatedLinkedAssets = await BleManager.readLinkedAssetsOnly(device.id)
            setLinkedAssets(updatedLinkedAssets || [])
          } catch (error) {
            console.warn("Failed to refresh linked assets during pull-to-refresh:", error)
          }

          // Reset current weights to force fresh polling data
          setCurrentWeights(null)
        }
      } else {
        // Try to reconnect if not connected
        if (initialDevice) {
          await connect(initialDevice)
        }
      }
    } catch (error) {
      console.error("Refresh error:", error)
    } finally {
      setRefreshing(false)
    }
  }

  // Initialize linked assets from deviceDetails when it becomes available
  useEffect(() => {
    if (deviceDetails?.linkedAssets) {
      setLinkedAssets(deviceDetails.linkedAssets)
    }
  }, [deviceDetails?.linkedAssets])

  // Polling logic for linked assets and weight data
  useEffect(() => {
    isMountedRef.current = true

    const startLinkedAssetsPolling = async () => {
      if (!isConnected || !device?.id) {
        return
      }

      console.log("LINKED_ASSETS_POLLING", "Starting linked assets polling", {
        deviceId: device.id,
        deviceName: device.name,
        pollingInterval: POLLING_INTERVAL,
      })

      setIsPollingLinkedAssets(true)

      pollingIntervalRef.current = setInterval(async () => {
        if (!isMountedRef.current || !isConnected) {
          return
        }

        const pollingStartTime = Date.now()
        console.log("LINKED_ASSETS_POLLING", "Starting polling update", {
          deviceId: device.id,
          timestamp: pollingStartTime,
        })

        try {
          // Read only linked assets data (more efficient than full device details)
          const updatedLinkedAssets = await BleManager.readLinkedAssetsOnly(device.id)

          if (!isMountedRef.current) return

          const pollingEndTime = Date.now()
          console.log("LINKED_ASSETS_POLLING", "Polling update completed", {
            deviceId: device.id,
            pollingTime: pollingEndTime - pollingStartTime,
            linkedAssetsCount: updatedLinkedAssets?.length || 0,
            timestamp: pollingEndTime,
          })

          setLinkedAssets(updatedLinkedAssets || [])
        } catch (error) {
          const pollingEndTime = Date.now()
          console.error("LINKED_ASSETS_POLLING", "Polling failed", {
            deviceId: device.id,
            pollingTime: pollingEndTime - pollingStartTime,
            error: error instanceof Error ? error.message : String(error),
            timestamp: pollingEndTime,
          })
          
          // Stop polling on persistent errors
          if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current)
            pollingIntervalRef.current = null
            setIsPollingLinkedAssets(false)
          }
        }
      }, POLLING_INTERVAL)
    }

    const startWeightPolling = async () => {
      if (!isConnected || !device?.id) {
        return
      }

      console.log("WEIGHT_POLLING", "Starting high-frequency weight polling", {
        deviceId: device.id,
        deviceName: device.name,
        pollingInterval: WEIGHT_POLLING_INTERVAL,
      })

      setIsPollingWeights(true)

      weightPollingIntervalRef.current = setInterval(async () => {
        if (!isMountedRef.current || !isConnected) {
          return
        }

        try {
          // Read only GVW and GCW data (optimized for high frequency)
          const weightData = await BleManager.readWeightDataOnly(device.id)

          if (!isMountedRef.current) return

          setCurrentWeights(weightData)
        } catch (error) {
          console.warn("WEIGHT_POLLING", "Weight polling failed", {
            deviceId: device.id,
            error: error instanceof Error ? error.message : String(error),
          })
          
          // Stop weight polling on persistent errors
          if (weightPollingIntervalRef.current) {
            clearInterval(weightPollingIntervalRef.current)
            weightPollingIntervalRef.current = null
            setIsPollingWeights(false)
          }
        }
      }, WEIGHT_POLLING_INTERVAL)
    }

    // Lazy loading function for additional device data
    const lazyLoadDeviceData = async () => {
      if (!isConnected || !device?.id) {
        // If not connected yet, keep loading states true
        return
      }
      
      // If we've already loaded initial data, don't reload
      if (hasLoadedInitialData) {
        return
      }

      console.log("LAZY_LOAD", "Starting lazy load of additional device data", {
        deviceId: device.id,
        deviceName: device.name,
      })

      try {
        // Loading states are already true from initialization
        
        // Load linked assets from integrator service
        try {
          console.log("LAZY_LOAD", "Loading linked assets from integrator service")
          const linkedAssetsData = await BleManager.readLinkedAssetsOnly(device.id)
          
          if (isMountedRef.current) {
            setLinkedAssets(linkedAssetsData || [])
            setIsLoadingLinkedAssets(false)
            console.log("LAZY_LOAD", "Linked assets loaded successfully", {
              count: linkedAssetsData?.length || 0
            })
          }
        } catch (error) {
          console.warn("LAZY_LOAD", "Failed to load linked assets", error)
          if (isMountedRef.current) {
            setIsLoadingLinkedAssets(false)
          }
        }

        // Load additional weight data (this will be used for polling later)
        try {
          console.log("LAZY_LOAD", "Loading additional weight data")
          const weightData = await BleManager.readWeightDataOnly(device.id)
          
          if (isMountedRef.current) {
            setCurrentWeights(weightData)
            setIsLoadingWeightData(false)
            console.log("LAZY_LOAD", "Weight data loaded successfully")
          }
        } catch (error) {
          console.warn("LAZY_LOAD", "Failed to load weight data", error)
          if (isMountedRef.current) {
            setIsLoadingWeightData(false)
          }
        }

        // Mark initial data as loaded and start polling
        if (isMountedRef.current) {
          setHasLoadedInitialData(true)
          
          // Now start polling for real-time updates
          console.log("LAZY_LOAD", "Starting polling for real-time updates")
          // startLinkedAssetsPolling()
          // startWeightPolling()
        }

      } catch (error) {
        console.error("LAZY_LOAD", "Error during lazy loading", error)
        if (isMountedRef.current) {
          setIsLoadingWeightData(false)
          setIsLoadingLinkedAssets(false)
        }
      }
    }

    if (isConnected) {
      // Start lazy loading of additional data after connection is established
      lazyLoadDeviceData()
    }

    return () => {
      isMountedRef.current = false
      setIsPollingLinkedAssets(false)
      setIsPollingWeights(false)

      console.log("POLLING_CLEANUP", "Cleanup - stopping polling", {
        deviceId: device?.id,
        deviceName: device?.name,
      })

      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current)
        pollingIntervalRef.current = null
      }

      if (weightPollingIntervalRef.current) {
        clearInterval(weightPollingIntervalRef.current)
        weightPollingIntervalRef.current = null
      }
    }
  }, [isConnected, device?.id, device?.name, hasLoadedInitialData])

  // DEPRECATED: Focus effect and manual connection handling removed
  // Connection is now managed by Redux and the useDeviceConnection hook
  useFocusEffect(
    useCallback(() => {
      console.log(`DeviceDetailsScreen focused for device ${device?.name || initialDevice.name}`)
      // Note: Connection is automatically managed by Redux

      return () => {
        console.log(`DeviceDetailsScreen unfocused for device ${device?.name || initialDevice.name}`)
        // Note: Cleanup is handled by the hook automatically
      }
    }, [device?.id, device?.name, initialDevice.name]),
  )

  // DEPRECATED: All connection handling functions removed - now managed by Redux
  // Connection logic is handled by the useDeviceConnection hook

  // Pull-to-refresh handler - uses Redux refresh action
  // NOTE: This is now the primary way to get updated device data (polling removed)

  // Prefer connected data, fallback to initial device
  const displayDevice = device || initialDevice
  const displayName = displayDevice.name || "Unknown"
  
  // Ensure supportsFsk is preserved from initialDevice if not present in device
  const deviceWithFskSupport = {
    ...displayDevice,
    supportsFsk: displayDevice.supportsFsk ?? initialDevice.supportsFsk
  }
  
  // Use polled weight data if available, otherwise fall back to deviceDetails or initial device
  const displayGcw = currentWeights?.gcw ?? deviceDetails?.gcw ?? displayDevice.gcw
  const displayGvw = currentWeights?.gvw ?? deviceDetails?.gvw ?? displayDevice.gvw
  
  const displayAxleGroups = deviceDetails?.axleGroups?.length ? deviceDetails.axleGroups : displayDevice.axleGroups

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
  const isOnline = displayDevice.isOnline !== false

  // Navigation handlers for dropdown menu actions
  const handleConfigureSensors = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.sensorSetupRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("sensorSetupRead"))
      return
    }
    navigation.navigate("SensorSetup", { device: displayDevice })
  }

  const handleSetupDevice = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.sensorSetupRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("sensorSetupRead"))
      return
    }
    navigation.navigate("SensorSetup", { device: displayDevice })
  }

  const handleCalibrate = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.calibrationRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("calibrationRead"))
      return
    }
    navigation.navigate("Calibration", { device: displayDevice })
  }

  const handleDeviceSettings = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.preferencesRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("preferencesRead"))
      return
    }
    navigation.navigate("Settings", { device: displayDevice })
  }

  const handleSystemInfo = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.configurationProfilesRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("configurationProfilesRead"))
      return
    }
    navigation.navigate("SystemInfo", { device: displayDevice })
  }

  const handleLinkedVehicles = () => {
    setShowDropdownMenu(false)
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.linkedAssetsRead) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("linkedAssetsRead"))
      return
    }
    navigation.navigate("LinkedVehicles", { device: displayDevice })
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

  // Show loading screen while establishing initial connection and loading data
  // REMOVED: Full screen loading - now shows device card with loading overlay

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
      {/* DEPRECATED: Unconfigured warning card - configuration warnings now handled elsewhere */}
      {/* 
      {!displayDevice.isConfigured && (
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
      */}

      {/* Main device card with header and axle weights */}
      <View style={[
        styles.deviceCard, 
        !isOnline && styles.deviceCardOffline
      ]}>
        {/* Device header with asset info and hamburger menu */}
        <View style={[styles.deviceHeader, !isOnline && styles.deviceHeaderOffline]}>
          <View style={styles.deviceHeaderContent}>
            <View style={styles.deviceHeaderLeft}>
              {/* Asset ID: Show friendly name if available */}
              <Text style={styles.assetIdLabel}>
                Asset ID: <Text style={styles.assetIdValue}>{displayDevice.friendlyName || "Loading..."}</Text>
              </Text>
              {/* Device: Show device type based on FSK support */}
              <Text style={styles.deviceLabel}>
                Device: <Text style={styles.deviceValue}>{deviceWithFskSupport.supportsFsk ? "iWeigh FSK" : "iWeigh"}</Text>
              </Text>
              <Text style={styles.assetTypeLabel}>
                Asset Type: <Text style={styles.assetTypeValue}>
                  {displayDevice.isConfigured ? displayDevice.scaleType.toUpperCase() : "UNCONFIGURED"}
                </Text>
              </Text>
              <Text style={styles.registrationLabel}>
                Registration:{" "}
                <Text style={styles.registrationValue}>{displayDevice.isConfigured ? "REGISTERED" : "UNREGISTERED"}</Text>
              </Text>
              {/* Only show weights if weight broadcast is enabled */}
              {displayDevice.weightBroadcastEnabled === false ? (
                <View style={[styles.statusBadge, styles.unconfiguredBadge, { marginTop: 8 }]}> 
                  <Text style={styles.statusBadgeText}>Weight broadcast disabled</Text>
                </View>
              ) : (
                <>
                  {isOnline && displayGcw !== undefined && displayGcw !== null && (
                    <Text style={styles.gvwLabel}>
                      GCW: <Text style={styles.gvwValue}>
                        {isLoadingWeightData ? (
                          <Text style={[styles.gvwValue, { fontStyle: 'italic', opacity: 0.7 }]}>Loading...</Text>
                        ) : (
                          <>
                            {formatWeight(displayGcw, { showUnit: true })}
                            {isPollingWeights && (
                              <Text style={{ fontSize: 10, color: "#41851d", marginLeft: 4 }}>●</Text>
                            )}
                          </>
                        )}
                      </Text>
                    </Text>
                  )}
                  {isOnline && displayGvw !== undefined && (
                    <Text style={styles.gvwLabel}>
                      GVW: <Text style={styles.gvwValue}>
                        {isLoadingWeightData ? (
                          <Text style={[styles.gvwValue, { fontStyle: 'italic', opacity: 0.7 }]}>Loading...</Text>
                        ) : (
                          <>
                            {formatWeight(displayGvw, { showUnit: true })}
                            {isPollingWeights && (
                              <Text style={{ fontSize: 10, color: "#41851d", marginLeft: 4 }}>●</Text>
                            )}
                          </>
                        )}
                      </Text>
                    </Text>
                  )}
                </>
              )}
            </View>
            <View style={styles.deviceHeaderRight}>
              <TouchableOpacity
                ref={menuButtonRef}
                style={styles.menuButton}
                onPress={(isInitialLoading || !hasLoadedInitialData) ? undefined : openDropdownMenu}
                disabled={isInitialLoading || !hasLoadedInitialData}
              >
                <View style={styles.menuButtonContainer}>
                  <Text style={styles.menuIcon}>☰</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Axle weights section, only if online and data available and weight broadcast is enabled */}
        {displayDevice.weightBroadcastEnabled !== false && isOnline && displayAxleGroups && displayAxleGroups.length > 0 && (
          <>
            {/* Animated progress bar for axle weights loading */}
            {isLoadingWeightData && (
              <View style={{ marginHorizontal: 0, marginTop: 0 }}>
                <Progress.Bar 
                  progress={1} 
                  width={null} 
                  height={2}
                  color="#1D4185"
                  unfilledColor="#E2E8F0"
                  borderWidth={0}
                  animated={true}
                  indeterminate={true}
                  indeterminateAnimationDuration={1500}
                />
              </View>
            )}
            
            {/* Axle Weights Header - Gray Section */}
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>

            {/* Axle Weights List - White Section */}
            <View style={styles.axleWeightsList}>
              {isLoadingWeightData ? (
                <Text style={[styles.loadingOverlaySubtext, { textAlign: 'center', padding: 16 }]}>Loading axle weights...</Text>
              ) : (() => {
                // Filter to only show configured axle groups (not default "Axle X" or "axle #X" names)
                const configuredAxleGroups = displayAxleGroups.filter(
                  (axleGroup: any) =>
                    axleGroup.name &&
                    axleGroup.name.trim() &&
                    !axleGroup.name.match(/^Axle \d+$/i) &&
                    !axleGroup.name.match(/^axle #\d*$/i),
                )
                if (configuredAxleGroups.length === 0) {
                  return (
                    <AxleWeightItem
                      name="No configured axles"
                      value={formatWeight(0, { showUnit: true })}
                      styles={styles}
                    />
                  )
                }
                return configuredAxleGroups.map((axleGroup: any, index: number) => {
                  // Try to convert device value to display name using AxleGroupsService
                  let axleName = `Axle ${index + 1}` // fallback
                  
                  if (axleGroup.name?.trim()) {
                    // First try to get display name from AxleGroupsService
                    const displayName = AxleGroupsService.getDisplayForValue(axleGroup.name.trim())
                    if (displayName) {
                      axleName = displayName
                    } else {
                      // Fall back to capitalizing the existing name
                      axleName = axleGroup.name.charAt(0).toUpperCase() + axleGroup.name.slice(1)
                    }
                  }
                  
                  return (
                    <AxleWeightItem
                      key={`${displayDevice.id}-axle-${index}`}
                      name={axleName}
                      value={formatWeight(axleGroup.weight, { showUnit: true })}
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
        {displayDevice.weightBroadcastEnabled !== false && isOnline && (!displayAxleGroups || displayAxleGroups.length === 0) && (
          <>
            {/* Animated progress bar for axle weights loading */}
            {isLoadingWeightData && (
              <View style={{ marginHorizontal: 0, marginTop: 0 }}>
                <Progress.Bar 
                  progress={1} 
                  width={null} 
                  height={2}
                  color="#1D4185"
                  unfilledColor="#E2E8F0"
                  borderWidth={0}
                  animated={true}
                  indeterminate={true}
                  indeterminateAnimationDuration={1500}
                />
              </View>
            )}
            
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>
            <View style={styles.axleWeightsList}>
              {isLoadingWeightData ? (
                <Text style={[styles.loadingOverlaySubtext, { textAlign: 'center', padding: 16 }]}>Loading axle weights...</Text>
              ) : (
                <AxleWeightItem
                  name="No axle data available"
                  value={formatWeight(0, { showUnit: true })}
                  styles={styles}
                />
              )}
            </View>
          </>
        )}
        {/* If weight broadcast is disabled, show a message instead of axle weights */}
        {displayDevice.weightBroadcastEnabled === false && (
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

        {/* Linked Assets section - show if we have assets OR if we're loading */}
        {((linkedAssets && linkedAssets.length > 0) || isLoadingLinkedAssets) && (
          <>
            {/* Animated progress bar for linked assets loading */}
            {isLoadingLinkedAssets && (
              <View style={{ marginHorizontal: 16, marginTop: 8 }}>
                <Progress.Bar 
                  progress={1} 
                  width={null} 
                  height={2}
                  color="#1D4185"
                  unfilledColor="#E2E8F0"
                  borderWidth={0}
                  animated={true}
                  indeterminate={true}
                  indeterminateAnimationDuration={1500}
                />
              </View>
            )}
            
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>
                Linked Assets
              </Text>
            </View>
            <View style={styles.linkedAssetsContainer}>
              {linkedAssets && linkedAssets.length > 0 ? (
                linkedAssets.map((asset: any, index: number) => (
                  <LinkedAssetItem key={`${asset.vehicleIndex}-${index}`} asset={asset} />
                ))
              ) : isLoadingLinkedAssets ? (
                <Text style={[styles.loadingOverlaySubtext, { textAlign: 'center', padding: 16 }]}>Loading linked assets...</Text>
              ) : null}
            </View>
          </>
        )}

        {/* Dropdown menu for device actions - disabled during loading */}
        <DropdownMenu
          visible={showDropdownMenu && hasLoadedInitialData}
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
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleConfigureSensors : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>Configure Sensors</Text>
          </TouchableOpacity>
          {displayDevice.scaleType === "truck" && (
            <TouchableOpacity 
              style={styles.dropdownItem} 
              onPress={hasLoadedInitialData ? handleLinkedVehicles : undefined}
              disabled={!hasLoadedInitialData}
            >
              <Text style={styles.dropdownItemText}>Linked Vehicles</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleCalibrate : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>Calibrate Weights</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleDeviceSettings : undefined}
            disabled={!hasLoadedInitialData}
          >
            <Text style={styles.dropdownItemText}>Device Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={styles.dropdownItem} 
            onPress={hasLoadedInitialData ? handleSystemInfo : undefined}
            disabled={!hasLoadedInitialData}
          >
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
