/*
 * DeviceDetailsScreen - GATT-Only Data Screen (DEPRECATED: Polling Removed)
 * 
 * This screen reads device data from GATT characteristics on initial connection only.
 * Advertisement data is used ONLY in ScanScreen for device discovery and basic listing.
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
import type { DeviceDetails, IWeighDevice, AxleGroup } from "../types/Device"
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
  const [currentWeights, setCurrentWeights] = useState<{ gvw: number; gcw?: number; axleGroups: AxleGroup[] } | null>(null)
  const [isPollingWeights, setIsPollingWeights] = useState(false)
  const weightPollingIntervalRef = useRef<NodeJS.Timeout | null>(null)

  // Lazy loading state for progressive data loading - start with loading states true
  const [isLoadingWeightData, setIsLoadingWeightData] = useState(true)
  const [isLoadingLinkedAssets, setIsLoadingLinkedAssets] = useState(true)
  const [hasLoadedInitialData, setHasLoadedInitialData] = useState(false)

  const POLLING_INTERVAL = 5000 // 5 seconds for linked assets
  const WEIGHT_POLLING_INTERVAL = 1000 // 5 seconds for GVW/GCW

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

          // Note: Don't reset currentWeights as polling will update with fresh data naturally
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
        console.log("LINKED_ASSETS_POLLING", "Interval callback fired", {
          deviceId: device.id,
          isMounted: isMountedRef.current,
          isConnected: isConnected,
        })

        if (!isMountedRef.current || !isConnected) {
          console.log("LINKED_ASSETS_POLLING", "Skipping polling - component unmounted or disconnected", {
            deviceId: device.id,
            isMounted: isMountedRef.current,
            isConnected: isConnected,
          })
          return
        }

        const pollingStartTime = Date.now()
        console.log("LINKED_ASSETS_POLLING", "Starting polling update", {
          deviceId: device.id,
          timestamp: pollingStartTime,
        })

        try {
          // Read only linked assets data with timeout to prevent hanging
          const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error('BLE read timeout')), 5000) // 5 second timeout
          })
          
          const readPromise = BleManager.readLinkedAssetsOnly(device.id)
          const updatedLinkedAssets = await Promise.race([readPromise, timeoutPromise]) as import("../types/Device").LinkedAsset[] | null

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
          
          // Only stop polling on connection errors, not on timeouts
          const isConnectionError = error instanceof Error && 
            (error.message.includes('not connected') || 
             error.message.includes('disconnected') ||
             error.message.includes('device not found'))
          
          if (isConnectionError) {
            console.log("LINKED_ASSETS_POLLING", "Stopping polling due to connection error")
            if (pollingIntervalRef.current) {
              clearInterval(pollingIntervalRef.current)
              pollingIntervalRef.current = null
              setIsPollingLinkedAssets(false)
            }
          } else {
            console.log("LINKED_ASSETS_POLLING", "Continuing polling despite timeout/error")
          }
        }
      }, POLLING_INTERVAL)
      
      console.log("LINKED_ASSETS_POLLING", "Interval created successfully", {
        deviceId: device.id,
        intervalId: pollingIntervalRef.current,
        pollingInterval: POLLING_INTERVAL,
      })
    }

    const startWeightPolling = async () => {
      console.log("WEIGHT_POLLING", "Attempting to start weight polling", {
        isConnected: isConnected,
        deviceId: device?.id,
        deviceName: device?.name,
      })

      if (!isConnected || !device?.id) {
        console.log("WEIGHT_POLLING", "Cannot start weight polling - not connected or no device ID")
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

        console.log("WEIGHT_POLLING", "Starting weight update", {
          deviceId: device.id,
          timestamp: Date.now(),
        })

        try {
          // Read only GVW and GCW data with timeout to prevent hanging
          const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error('Weight read timeout')), 5000) // 5 second timeout for weight data
          })
          
          const readPromise = BleManager.readWeightDataOnly(device.id)
          const weightData = await Promise.race([readPromise, timeoutPromise])

          if (!isMountedRef.current) return

          console.log("WEIGHT_POLLING", "Weight update completed", {
            deviceId: device.id,
            gvw: (weightData as any)?.gvw,
            gcw: (weightData as any)?.gcw,
            axleGroupsCount: (weightData as any)?.axleGroups?.length || 0,
          })

          setCurrentWeights(weightData as { gvw: number; gcw?: number; axleGroups: AxleGroup[] } | null)
        } catch (error) {
          console.warn("WEIGHT_POLLING", "Weight polling failed", {
            deviceId: device.id,
            error: error instanceof Error ? error.message : String(error),
          })
          
          // Only stop polling on connection errors, not on timeouts
          const isConnectionError = error instanceof Error && 
            (error.message.includes('not connected') || 
             error.message.includes('disconnected') ||
             error.message.includes('device not found'))
          
          if (isConnectionError) {
            console.log("WEIGHT_POLLING", "Stopping weight polling due to connection error")
            if (weightPollingIntervalRef.current) {
              clearInterval(weightPollingIntervalRef.current)
              weightPollingIntervalRef.current = null
              setIsPollingWeights(false)
            }
          } else {
            console.log("WEIGHT_POLLING", "Continuing weight polling despite timeout/error")
          }
        }
      }, WEIGHT_POLLING_INTERVAL)
      
      console.log("WEIGHT_POLLING", "Weight polling interval created successfully", {
        deviceId: device.id,
        intervalId: weightPollingIntervalRef.current,
        pollingInterval: WEIGHT_POLLING_INTERVAL,
      })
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
          
          // Now start polling for real-time updates with a slight delay between them
          console.log("LAZY_LOAD", "Starting polling for real-time updates", {
            deviceId: device.id,
            isMounted: isMountedRef.current,
            isConnected: isConnected,
          })
          
          await startLinkedAssetsPolling()
          
          // Add a small delay before starting weight polling to avoid overwhelming BLE
          setTimeout(async () => {
            if (isMountedRef.current && isConnected) {
              await startWeightPolling()
            }
          }, 1000) // 1 second delay

          console.log("LAZY_LOAD", "Polling started successfully", {
            deviceId: device.id,
            isPollingLinkedAssets: true,
            isPollingWeights: true,
          })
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
      console.log("USEEFFECT", "Device connected - starting lazy load", {
        deviceId: device?.id,
        deviceName: device?.name,
        hasLoadedInitialData: hasLoadedInitialData,
        isConnected: isConnected,
      })
      lazyLoadDeviceData()
    } else {
      console.log("USEEFFECT", "Device not connected - skipping lazy load", {
        deviceId: device?.id,
        deviceName: device?.name,
        isConnected: isConnected,
      })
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
  }, [isConnected, device?.id, device?.name])

  // DEPRECATED: Focus effect and manual connection handling removed
  // Connection is now managed by Redux and the useDeviceConnection hook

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
  
  // Merge axle groups with latest weight data from polling
  const mergeAxleGroupWeights = (baseAxleGroups: AxleGroup[], weightAxleGroups?: AxleGroup[]) => {
    if (!weightAxleGroups || weightAxleGroups.length === 0) {
      return baseAxleGroups
    }
    
    // Create a map of weight data by axle position (index + 1)
    const weightMap = new Map<number, number>()
    weightAxleGroups.forEach((axle, index) => {
      weightMap.set(index + 1, axle.weight)
    })
    
    // Update base axle groups with latest weight data
    return baseAxleGroups.map((axle, index) => ({
      ...axle,
      weight: weightMap.get(index + 1) ?? axle.weight
    }))
  }
  
  const baseAxleGroups = deviceDetails?.axleGroups?.length ? deviceDetails.axleGroups : displayDevice.axleGroups
  const displayAxleGroups = mergeAxleGroupWeights(baseAxleGroups, currentWeights?.axleGroups)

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
      {/* DEPRECATED: Unconfigured warning card */}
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
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Asset ID:</Text>
                <Text style={styles.infoValue}>{displayDevice.friendlyName || displayDevice.name || "Loading..."}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Device:</Text>
                <Text style={styles.infoValue}>{deviceWithFskSupport.supportsFsk ? "iWeigh FSK" : "iWeigh"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Asset Type:</Text>
                <Text style={styles.infoValue}>
                  {displayDevice.isConfigured ? displayDevice.scaleType.toUpperCase() : "UNCONFIGURED"}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Registration:</Text>
                <Text style={styles.infoValue}>{displayDevice.isConfigured ? "REGISTERED" : "UNREGISTERED"}</Text>
              </View>
              {deviceDetails ? (
                <>
                  {displayDevice.weightBroadcastEnabled === false ? (
                    <View style={[styles.infoRow, { alignItems: 'flex-start' }]}>
                      <View style={[styles.statusBadge, styles.unconfiguredBadge, { marginTop: 8 }]}>
                        <Text style={styles.statusBadgeText}>WEIGHT BROADCAST DISABLED</Text>
                      </View>
                    </View>
                  ) : (
                    <>
                      {displayGcw !== undefined && displayGcw !== null && (
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>GCW:</Text>
                          <Text style={styles.infoValueLarge}>
                            {isLoadingWeightData ? (
                              <Text style={styles.infoValueLarge}>Loading...</Text>
                            ) : (
                              <>
                                {formatWeight(displayGcw, { showUnit: true })}
                                {isPollingWeights && (
                                  <Text style={{ fontSize: 10, color: "#41851d", marginLeft: 4 }}>●</Text>
                                )}
                              </>
                            )}
                          </Text>
                        </View>
                      )}
                      {displayGvw !== undefined && (
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>GVW:</Text>
                          <Text style={styles.infoValueLarge}>
                            {isLoadingWeightData ? (
                              <Text style={styles.infoValueLarge}>Loading...</Text>
                            ) : (
                              <>
                                {formatWeight(displayGvw, { showUnit: true })}
                                {isPollingWeights && (
                                  <Text style={{ fontSize: 10, color: "#41851d", marginLeft: 4 }}>●</Text>
                                )}
                              </>
                            )}
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>GCW:</Text>
                    <Text style={styles.infoValueLarge}>Loading...</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>GVW:</Text>
                    <Text style={styles.infoValueLarge}>Loading...</Text>
                  </View>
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

        {(isInitialLoading || (connectionState === "connected" && !hasLoadedInitialData)) && (
          <View style={{
            width: '100%',
            paddingHorizontal: 0,
            paddingVertical: 0,
            backgroundColor: 'transparent'
          }}>
            <Progress.Bar
              indeterminate={true}
              width={null}
              style={{ width: '100%' }}
              color="#1D4185"
              unfilledColor="#E5E7EB"
              height={3}
              borderWidth={0}
              borderRadius={0}
              animationConfig={{ duration: 1000 }}
            />
          </View>
        )}

        {/* Axle weights section - show during connecting, hide during data reading, show when data is available */}
        {connectionState !== "connected" && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>
            <View style={styles.axleWeightsList}>
              <AxleWeightItem
                name={connectionState === "connecting" ? "Connecting..." : "Not connected"}
                value="-"
                styles={styles}
              />
            </View>
          </>
        )}

        {connectionState === "connected" && hasLoadedInitialData && deviceDetails && deviceDetails.weightBroadcast !== false && displayAxleGroups && displayAxleGroups.length > 0 && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>

            <View style={styles.axleWeightsList}>
              {(() => {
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

        {connectionState === "connected" && hasLoadedInitialData && linkedAssets && linkedAssets.length > 0 && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Linked Assets</Text>
            </View>
            <View style={styles.axleWeightsList}>
              {deviceDetails.linkedAssets.map((asset: any) => (
                <LinkedAssetItem key={`linked-${asset.vehicleIndex}`} asset={asset} formatWeight={formatWeight} />
              ))}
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
