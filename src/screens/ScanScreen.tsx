import React from "react"
import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Alert,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  Dimensions,
} from "react-native"
import { useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { CompositeNavigationProp } from "@react-navigation/native"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs"
import { BleManager } from "../services/BleManager"
import { FavoriteManager } from "../services/FavoriteManager"
import type { IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { HomeTabParamList } from "./HomeScreen"
import { styles } from "./styles/ScanStyle"
import BottomSheetModal from "../components/BottomSheetModal"
import FilterOption from "../components/FilterOption"
import SignalBars from "../components/SignalBars"
import DeviceCard from "../components/DeviceCard"
import LinkedAssetsCard from "../components/LinkedAssetsCard"
import AuthenticationService from "../services/AuthenticationService"
import AxleGroupsService from "../services/AxleGroupsService"
import SideModal from "../components/SideModal"
import { SideMenuItem, SideMenuSeparator, SideMenuGroup } from "../components/SideMenuItems"
import { useWeightFormatter } from "../hooks/useWeightFormatter"

// ScanScreen: Device Discovery and Advertisement Data Display
//
// Data Source Usage:
// - USES: Advertisement data for device discovery, real-time weight display, and device cards
// - PASSES: Only minimal connection data (id, name) to DeviceDetailsScreen
// - DeviceDetailsScreen reads ALL device details from GATT characteristics, NOT advertisement data
//
// This separation ensures:
// - ScanScreen shows real-time advertisement data for overview
// - DeviceDetailsScreen shows accurate GATT data for configuration and detailed view
//
// Imports and setup
type ScanTabNavigationProp = BottomTabNavigationProp<HomeTabParamList, "ScanTab">
type RootNavigationProp = StackNavigationProp<RootStackParamList>
type ScanScreenNavigationProp = CompositeNavigationProp<
  ScanTabNavigationProp,
  RootNavigationProp
>

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

const BottomSheet = ({ visible, onClose, children }: any) => {
  const insets = useSafeAreaInsets()
  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      contentStyle={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "#fff",
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        paddingBottom: insets.bottom + 16,
        paddingHorizontal: 24,
        paddingTop: 16,
        minHeight: 400,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 10,
      }}
    >
      {children}
    </BottomSheetModal>
  )
}

const ScanScreen = () => {
  const navigation = useNavigation<ScanScreenNavigationProp>()
  const insets = useSafeAreaInsets()
  const { formatWeight } = useWeightFormatter()
  const [devices, setDevices] = useState<IWeighDevice[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [lastUpdateTime, setLastUpdateTime] = useState<Date>(new Date())
  const [scanStatus, setScanStatus] = useState<string>("Starting monitoring...")
  const [isMonitoring, setIsMonitoring] = useState(false)
  const [favoriteDevices, setFavoriteDevices] = useState<Set<string>>(new Set())
  const [monitoringHealth, setMonitoringHealth] = useState({ isHealthy: true, lastUpdate: 0 })
  const [filterOptions, setFilterOptions] = useState({
    truck: false,
    trailer: false,
    tractor: false,
    configured: false,
    unconfigured: false,
    iWeigh: false,
    iWeighFsk: false,
    quickWeigh: false,
  })
  const [showFilterModal, setShowFilterModal] = useState(false)
  const [_isRestarting, setIsRestarting] = useState(false)
  const [signedIn, setSignedIn] = useState<boolean>(false)
  const [showHeaderMenu, setShowHeaderMenu] = useState(false)

  // Refs for stable sorting with sticky positioning
  const lastSortOrderRef = useRef<string[]>([])
  const lastStatusUpdateRef = useRef<number>(0)
  // Sticky positioning configuration - prevents constant device reordering due to minor RSSI fluctuations
  // Adjust these values based on your environment:
  // - RSSI_CHANGE_THRESHOLD: Higher values = more stable positioning, lower values = more responsive to signal changes
  // - POSITION_STABILITY_TIME: Higher values = devices stay in position longer, lower values = faster repositioning
  // - For 50+ device environments, recommended: threshold=12-15dBm, stability=5-8 seconds
  const devicePositionStabilityRef = useRef<Map<string, { position: number, rssi: number, timestamp: number }>>(new Map())
  const RSSI_CHANGE_THRESHOLD = 20 // Only reorder if RSSI changes by 12dBm or more (range: 8-20dBm)
  const POSITION_STABILITY_TIME = 5000 // Wait 5 seconds before allowing position changes (range: 3000-10000ms)
  const DEBUG_STICKY_POSITIONING = false // Set to true to see sticky positioning logs in console

  // Enhanced monitoring stability
  const healthCheckIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const autoRestartTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // Debouncing refs
  const searchDebounceRef = useRef<NodeJS.Timeout | null>(null)
  const updateDebounceRef = useRef<NodeJS.Timeout | null>(null)
  const filterDebounceRef = useRef<NodeJS.Timeout | null>(null)

  // Initialize favorites when component mounts
  useEffect(() => {
    const initializeFavorites = async () => {
      await FavoriteManager.initialize()
      const favorites = FavoriteManager.getFavorites()
      setFavoriteDevices(new Set(favorites))
      console.log("Initialized favorites:", favorites)
    }

    initializeFavorites()
  }, [])

  // Handle real-time BLE device updates with debouncing
  const deepEqual = (a: any, b: any): boolean => {
    if (a === b) return true;
    if (typeof a !== typeof b) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (!deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (typeof a === 'object' && typeof b === 'object' && a && b) {
      const aKeys = Object.keys(a);
      const bKeys = Object.keys(b);
      if (aKeys.length !== bKeys.length) return false;
      for (const key of aKeys) {
        if (!deepEqual(a[key], b[key])) return false;
      }
      return true;
    }
    return false;
  };

  // Throttle device list updates to reduce flickering
  const _lastVisualUpdateRef = useRef<number>(0);

  const handleRealTimeUpdates = useCallback(
    (updatedDevices: IWeighDevice[]) => {
      if (updateDebounceRef.current) {
        clearTimeout(updateDebounceRef.current)
      }

      updateDebounceRef.current = setTimeout(() => {
        // Always accept devices with valid IDs - don't filter out incomplete devices
        // This prevents blank cards by maintaining device continuity
        const validDevices = updatedDevices.filter((device) => {
          return device?.id; // Only require ID, allow incomplete data
        });

        // Always update devices for real-time weight monitoring
        setDevices((prevDevices) => {
          // Check if there are any actual changes to avoid unnecessary renders
          if (deepEqual(prevDevices, validDevices)) {
            return prevDevices;
          }
          return validDevices;
        });

        setLastUpdateTime(new Date());

        // Update status occasionally to avoid UI noise
        const now = Date.now();
        const lastStatusUpdate = lastStatusUpdateRef.current || 0;
        if (now - lastStatusUpdate > 3000) { // Reduced from 5000ms for more responsive status
          if (validDevices.length === 0) {
            setScanStatus("No devices found - monitoring continues");
          } else {
            const onlineDevices = validDevices.filter((d) => d.isOnline !== false).length;
            const offlineDevices = validDevices.length - onlineDevices;
            if (offlineDevices > 0) {
              setScanStatus(`Monitoring ${onlineDevices} online, ${offlineDevices} offline device${validDevices.length === 1 ? "" : "s"}`);
            } else {
              setScanStatus(`Monitoring ${validDevices.length} device${validDevices.length === 1 ? "" : "s"}`);
            }
          }
          lastStatusUpdateRef.current = now;
        }
      }, 50); // Reduced debounce for faster real-time updates
    },
    [], // Remove isRestarting dependency to prevent re-creation
  )

  // Register/unregister for BLE updates when screen is focused
  useFocusEffect(
    useCallback(() => {
      // Don't clear devices on focus - preserve existing data to prevent re-rendering
      // Only clear on explicit refresh

      // Register for continuous real-time updates
      BleManager.registerGlobalUpdateCallback(handleRealTimeUpdates)

      // Check if monitoring is active
      setIsMonitoring(BleManager.getMonitoringStatus())

      // Load existing devices to maintain continuity
      const existingDevices = BleManager.getDiscoveredDevices()
      if (existingDevices.length > 0) {
        const validDevices = existingDevices.filter((device) => device?.id)
        setDevices(validDevices)
        const onlineDevices = validDevices.filter((d) => d.isOnline !== false).length
        const offlineDevices = validDevices.length - onlineDevices

        if (offlineDevices > 0) {
          setScanStatus(
            `Monitoring ${onlineDevices} online, ${offlineDevices} offline device${validDevices.length === 1 ? "" : "s"}`,
          )
        } else {
          setScanStatus(`Monitoring ${validDevices.length} device${validDevices.length === 1 ? "" : "s"}`)
        }
      } else {
        setScanStatus("Real-time monitoring active")
      }

      return () => {
        BleManager.unregisterGlobalUpdateCallback(handleRealTimeUpdates)
        // Clean up stability tracking and debounce timers
        devicePositionStabilityRef.current.clear()
        if (searchDebounceRef.current) {
          clearTimeout(searchDebounceRef.current)
        }
        if (updateDebounceRef.current) {
          clearTimeout(updateDebounceRef.current)
        }
        if (filterDebounceRef.current) {
          clearTimeout(filterDebounceRef.current)
        }
      }
    }, [handleRealTimeUpdates]),
  )

  // Start BLE initialization on mount
  useEffect(() => {
    initializeBle()
  }, [])

  // Monitor BLE health and auto-recover if needed - ensure continuous monitoring
  useEffect(() => {
    const startHealthMonitoring = () => {
      if (healthCheckIntervalRef.current) {
        clearInterval(healthCheckIntervalRef.current)
      }

      healthCheckIntervalRef.current = setInterval(() => {
        const health = BleManager.getMonitoringHealth()
        setMonitoringHealth(health)

        const currentMonitoringStatus = BleManager.getMonitoringStatus()
        setIsMonitoring(currentMonitoringStatus)

        // Always ensure monitoring is active for scan screen
        if (!currentMonitoringStatus) {
          setScanStatus("Monitoring stopped - restarting immediately...")

          setTimeout(async () => {
            try {
              setIsRestarting(true)
              await BleManager.startMonitoring()
              setIsMonitoring(true)
              setScanStatus("Monitoring restarted successfully")
              setTimeout(() => {
                setIsRestarting(false)
              }, 2000)
            } catch (error) {
              setScanStatus("Failed to restart monitoring - retrying...")
              setIsRestarting(false)
              // Retry after a shorter delay for scan screen
              setTimeout(async () => {
                try {
                  await BleManager.startMonitoring()
                  setIsMonitoring(true)
                } catch (retryError) {
                  console.error("Monitoring restart retry failed:", retryError)
                }
              }, 1000)
            }
          }, 500) // Faster restart for scan screen
        }

        // Handle unhealthy monitoring but don't stop, just attempt recovery
        if (!health.isHealthy && currentMonitoringStatus) {
          setScanStatus("Monitoring connection unstable - attempting recovery...")

          // Only schedule restart if not already scheduled
          if (!autoRestartTimeoutRef.current) {
            autoRestartTimeoutRef.current = setTimeout(async () => {
              try {
                setIsRestarting(true)
                await BleManager.restartMonitoring()
                setScanStatus("Monitoring restarted automatically")
                // Clear restart state after delay
                setTimeout(() => {
                  setIsRestarting(false)
                }, 3000)
              } catch (error) {
                setScanStatus("Auto-restart failed - will retry")
                setIsRestarting(false)
                // Continue retrying for scan screen
                setTimeout(async () => {
                  try {
                    await BleManager.startMonitoring()
                    setIsMonitoring(true)
                  } catch (retryError) {
                    console.error("Health recovery retry failed:", retryError)
                  }
                }, 2000)
              }
              autoRestartTimeoutRef.current = null
            }, 10000) // Reduced timeout for faster recovery
          }
        } else if (health.isHealthy && autoRestartTimeoutRef.current) {
          clearTimeout(autoRestartTimeoutRef.current)
          autoRestartTimeoutRef.current = null
        }
      }, 3000)
    }

    startHealthMonitoring()

    return () => {
      if (healthCheckIntervalRef.current) {
        clearInterval(healthCheckIntervalRef.current)
        healthCheckIntervalRef.current = null
      }
      if (autoRestartTimeoutRef.current) {
        clearTimeout(autoRestartTimeoutRef.current)
        autoRestartTimeoutRef.current = null
      }
      // Clean up stability tracking and debounce timers
      devicePositionStabilityRef.current.clear()
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current)
        searchDebounceRef.current = null
      }
      if (updateDebounceRef.current) {
        clearTimeout(updateDebounceRef.current)
        updateDebounceRef.current = null
      }
      if (filterDebounceRef.current) {
        clearTimeout(filterDebounceRef.current)
        filterDebounceRef.current = null
      }
    }
  }, []) // Remove isMonitoring dependency to prevent restarts

  // Request BLE permissions and start monitoring if allowed
  const initializeBle = async () => {
    try {
      setScanStatus("Checking permissions...")
      const hasPermission = await BleManager.requestPermissions()
      if (hasPermission) {
        setScanStatus("Starting monitoring...")

        // Start monitoring if not already active
        if (!BleManager.getMonitoringStatus()) {
          try {
            await BleManager.startMonitoring()
            setIsMonitoring(true)
            setScanStatus("Real-time weight monitoring active")
          } catch (error) {
            setScanStatus("Monitoring failed to start")
          }
        } else {
          setIsMonitoring(true)
          setScanStatus("Real-time weight monitoring active")
        }

        // Load any previously discovered devices
        const existingDevices = BleManager.getDiscoveredDevices()
        if (existingDevices.length > 0) {
          const validDevices = existingDevices.filter((device) => device?.id)
          setDevices(validDevices)
          const onlineDevices = validDevices.filter((d) => d.isOnline !== false).length
          const offlineDevices = validDevices.length - onlineDevices

          if (offlineDevices > 0) {
            setScanStatus(
              `Monitoring ${onlineDevices} online, ${offlineDevices} offline device${validDevices.length === 1 ? "" : "s"}`,
            )
          } else {
            setScanStatus(`Monitoring ${validDevices.length} device${validDevices.length === 1 ? "" : "s"}`)
          }
        }
      } else {
        setScanStatus("Permission required")
        Alert.alert("Permission Required", "Bluetooth permissions are required to monitor devices.")
      }
    } catch (error) {
      setScanStatus("Initialization failed")
      Alert.alert("Error", "Failed to initialize Bluetooth")
    }
  }

  // Refresh device list and restart monitoring
  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    setIsRestarting(true)
    setScanStatus("Starting fresh scan...")

    // Clear stability tracking on refresh to allow fresh positioning
    devicePositionStabilityRef.current.clear()
    lastSortOrderRef.current = []

    if (autoRestartTimeoutRef.current) {
      clearTimeout(autoRestartTimeoutRef.current)
      autoRestartTimeoutRef.current = null
    }

    try {
      // Only clear devices on explicit refresh, not on automatic restarts
      BleManager.clearDevices()
      setDevices([])

      // Restart monitoring to get fresh data
      await BleManager.restartMonitoring()
      setIsMonitoring(true)
      setScanStatus("Fresh scan started - waiting for real-time updates...")

      // Don't fetch cached devices - wait for real-time updates
      setLastUpdateTime(new Date())

    } catch (error) {
      setScanStatus("Fresh scan failed - attempting to restart monitoring...")

      try {
        await BleManager.startMonitoring()
        setIsMonitoring(true)
        setScanStatus("Monitoring restarted after scan failure")
      } catch (restartError) {
        setScanStatus("Scan failed - monitoring offline")
        setIsMonitoring(false)
      }
    } finally {
      setRefreshing(false)
      // Clear restart state after a delay to allow devices to stabilize
      setTimeout(() => {
        setIsRestarting(false)
      }, 3000)
    }
  }, [])

  // Navigate to device details when a device is pressed
  // Pass only minimal data needed for connection - DeviceDetailsScreen will read all device data from GATT
  const handleDevicePress = useCallback(
    (device: IWeighDevice) => {
      // Only navigate if device is online
      if (device.isOnline !== false) {
        console.log("DEVICE_FETCH", "Device clicked - navigating to details", {
          deviceId: device.id,
          deviceName: device.name,
          serialNumber: device.serialNumber,
          scaleType: device.scaleType,
          isOnline: device.isOnline,
          isConfigured: device.isConfigured,
          weightBroadcastEnabled: device.weightBroadcastEnabled,
          currentGvw: device.gvw,
          currentGcw: device.gcw,
          axleGroupsCount: device.axleGroups?.length || 0,
        })
        navigation.navigate("DeviceDetails", { device })
      } else {
        console.log("DEVICE_FETCH", "Device click ignored - device offline", {
          deviceId: device.id,
          deviceName: device.name,
          isOnline: device.isOnline,
        })
      }
    },
    [navigation],
  )

  // Enhanced sorting with sticky positioning to prevent constant reordering
  const getStableSortedDevices = useCallback((deviceList: IWeighDevice[]): IWeighDevice[] => {
    const now = Date.now()
    const currentStability = devicePositionStabilityRef.current

    // First, create a map of current devices for quick lookup
    const currentDevices = new Map<string, IWeighDevice>()
    deviceList.forEach(device => {
      if (device?.id) {
        currentDevices.set(device.id, device)
      }
    })

    // Update stability tracking for all devices
    currentDevices.forEach((device, deviceId) => {
      const existing = currentStability.get(deviceId)
      const currentRssi = device.rssi || -100

      if (!existing) {
        // New device - add to stability tracking
        currentStability.set(deviceId, {
          position: -1, // Will be set after initial sort
          rssi: currentRssi,
          timestamp: now
        })
      } else {
        // Check if RSSI change is significant enough to warrant reordering
        const rssiDifference = Math.abs(currentRssi - existing.rssi)

        if (rssiDifference >= RSSI_CHANGE_THRESHOLD) {
          // Significant RSSI change - update the tracking but only if enough time has passed
          const timeSinceLastChange = now - existing.timestamp
          if (timeSinceLastChange >= POSITION_STABILITY_TIME) {
            if (DEBUG_STICKY_POSITIONING) {
              console.log(`[StickyPos] Device ${deviceId} RSSI change: ${existing.rssi} -> ${currentRssi} (${rssiDifference}dBm), allowing reorder after ${timeSinceLastChange}ms`)
            }
            existing.rssi = currentRssi
            existing.timestamp = now
            existing.position = -1 // Mark for reordering
          } else {
            if (DEBUG_STICKY_POSITIONING) {
              console.log(`[StickyPos] Device ${deviceId} RSSI change: ${existing.rssi} -> ${currentRssi} (${rssiDifference}dBm), but too soon (${timeSinceLastChange}ms < ${POSITION_STABILITY_TIME}ms)`)
            }
          }
        } else {
          // Minor RSSI change - just update the RSSI but keep position stable
          if (DEBUG_STICKY_POSITIONING && rssiDifference > 0) {
            console.log(`[StickyPos] Device ${deviceId} minor RSSI change: ${existing.rssi} -> ${currentRssi} (${rssiDifference}dBm), position stays stable`)
          }
          existing.rssi = currentRssi
        }
      }
    })

    // Remove stability tracking for devices that are no longer present
    const currentDeviceIds = new Set(currentDevices.keys())
    for (const [deviceId] of currentStability) {
      if (!currentDeviceIds.has(deviceId)) {
        currentStability.delete(deviceId)
      }
    }

    // Get the previous sort order
    const previousOrder = lastSortOrderRef.current

    // Create initial sorted list based on RSSI and status
    const initialSort = [...deviceList].sort((a, b) => {
      // Online devices first
      if (a.isOnline !== b.isOnline) {
        return (b.isOnline ? 1 : 0) - (a.isOnline ? 1 : 0)
      }

      // Then by RSSI (higher is better) - but only if both devices need reordering
      const aStability = currentStability.get(a.id || '')
      const bStability = currentStability.get(b.id || '')
      const aRssi = a.rssi || -100
      const bRssi = b.rssi || -100

      // If both devices are marked for reordering, sort by RSSI
      if (aStability?.position === -1 && bStability?.position === -1) {
        if (Math.abs(aRssi - bRssi) >= RSSI_CHANGE_THRESHOLD) {
          return bRssi - aRssi
        }
      }

      // If only one device is marked for reordering, prioritize it
      if (aStability?.position === -1 && bStability?.position !== -1) {
        return aRssi > bRssi ? -1 : 1
      }
      if (bStability?.position === -1 && aStability?.position !== -1) {
        return bRssi > aRssi ? 1 : -1
      }

      // Both devices are stable - try to maintain previous order
      if (previousOrder.length > 0) {
        const aIndex = previousOrder.indexOf(a.id || '')
        const bIndex = previousOrder.indexOf(b.id || '')

        if (aIndex !== -1 && bIndex !== -1) {
          return aIndex - bIndex
        }
        if (aIndex !== -1) return -1
        if (bIndex !== -1) return 1
      }

      // Finally by device name for stability
      return (a.name || "").localeCompare(b.name || "")
    })

    // Update position tracking and store new order
    const newOrder: string[] = []
    initialSort.forEach((device, index) => {
      if (device?.id) {
        const stability = currentStability.get(device.id)
        if (stability) {
          stability.position = index
        }
        newOrder.push(device.id)
      }
    })

    // Store the new order for next comparison
    lastSortOrderRef.current = newOrder

    return initialSort
  }, [])

  // Toggle favorite status for a device
  const toggleFavorite = useCallback(async (deviceId: string, event: any) => {
    event.stopPropagation()

    try {
      const isFavorite = await FavoriteManager.toggleFavorite(deviceId)

      setFavoriteDevices((prev) => {
        const newFavorites = new Set(prev)
        if (isFavorite) {
          newFavorites.add(deviceId)
        } else {
          newFavorites.delete(deviceId)
        }
        return newFavorites
      })
    } catch (error) {
      Alert.alert("Error", "Failed to update favorite status")
    }
  }, [])

  // Toggle filter options with debounce
  const toggleFilter = useCallback((filterType: keyof typeof filterOptions) => {
    // Clear existing debounce timer
    if (filterDebounceRef.current) {
      clearTimeout(filterDebounceRef.current)
    }

    // Debounce the filter changes by 200ms
    filterDebounceRef.current = setTimeout(() => {
      setFilterOptions((prev) => {
        const newOptions = { ...prev, [filterType]: !prev[filterType] }
        return newOptions
      })
    }, 200)
  }, [])

  // Debounced search query update
  const debouncedSetSearchQuery = useCallback((query: string) => {
    // Clear existing debounce timer
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current)
    }

    // Debounce the search by 200ms
    searchDebounceRef.current = setTimeout(() => {
      setSearchQuery(query)
    }, 200)
  }, [])

  // Process devices to create truck-trailer relationships
  const processedDevicesWithLinkedAssets = useMemo(() => {
    console.log("scan_screen", "Processing devices for linked asset relationships...")

    // Create a map of all devices by serial number for quick lookup
    const devicesBySerial = new Map<string, IWeighDevice>()
    devices.forEach(device => {
      if (device.serialNumber) {
        devicesBySerial.set(device.serialNumber, device)
      }
    })

    console.log("scan_screen", `devicesBySerial map has ${devicesBySerial.size} devices:`, Array.from(devicesBySerial.keys()))

    // Find linked relationships
    const linkedDeviceMap = new Map<string, IWeighDevice[]>() // parent serial -> linked devices
    const linkedSerials = new Set<string>() // track which devices are linked to something

        devices.forEach(device => {
      console.log("scan_screen", `Processing device ${device.serialNumber}: linkedDevices =`, device.linkedDevices)

      if (device.linkedDevices && device.linkedDevices.length > 0) {
        const linkedDevices: IWeighDevice[] = []

        device.linkedDevices.forEach(linkedSerial => {
          console.log("scan_screen", `Looking for linked device ${linkedSerial} in devicesBySerial map`)
          const linkedDevice = devicesBySerial.get(linkedSerial)
          if (linkedDevice) {
            linkedDevices.push(linkedDevice)
            linkedSerials.add(linkedSerial)
            console.log("scan_screen", `Found linked relationship: ${device.serialNumber} (${device.scaleType}) -> ${linkedSerial} (${linkedDevice.scaleType})`)
          } else {
            console.log("scan_screen", `Linked device ${linkedSerial} not found in devicesBySerial map`)
          }
        })

        if (linkedDevices.length > 0) {
          linkedDeviceMap.set(device.serialNumber, linkedDevices)
          console.log("scan_screen", `Added ${linkedDevices.length} linked devices for parent ${device.serialNumber}`)
        }
      }
    })

    console.log("scan_screen", `Processed ${linkedDeviceMap.size} parent devices with linked assets, ${linkedSerials.size} devices are linked to parents`)

    return { devicesBySerial, linkedDeviceMap, linkedSerials }
  }, [devices])

  // Filter and sort devices for display
  const filteredAndSortedDevices = useMemo(() => {
    const { linkedSerials } = processedDevicesWithLinkedAssets

    const filtered = devices.filter((device) => {
      if (!device?.id) {
        return false
      }

      // Filter out devices that are linked to other devices (they'll be shown as linked assets)
      if (linkedSerials.has(device.serialNumber)) {
        console.log("scan_screen", `Filtering out linked device ${device.serialNumber} as it will be shown as linked asset`)
        return false
      }

      const deviceName = device.name?.toLowerCase() || ""
      const deviceSerial = device.serialNumber?.toLowerCase() || ""
      const deviceFriendly = device.friendlyName?.toLowerCase() ?? ""
      const searchLower = searchQuery.toLowerCase()

      const matchesSearch =
        deviceName.includes(searchLower) || deviceSerial.includes(searchLower) || deviceFriendly.includes(searchLower)

      const hasDeviceTypeFilter = filterOptions.truck || filterOptions.trailer || filterOptions.tractor
      const deviceScaleType = device.scaleType?.toLowerCase() || "iweigh"
      const deviceTypeMatch =
        !hasDeviceTypeFilter ||
        (deviceScaleType === "truck" && filterOptions.truck) ||
        (deviceScaleType === "trailer" && filterOptions.trailer) ||
        (deviceScaleType === "tractor" && filterOptions.tractor)

      const hasConfigFilter = filterOptions.configured || filterOptions.unconfigured
      const configMatch =
        !hasConfigFilter ||
        (device.isConfigured && filterOptions.configured) ||
        (!device.isConfigured && filterOptions.unconfigured)

      const hasProductTypeFilter = filterOptions.iWeigh || filterOptions.iWeighFsk || filterOptions.quickWeigh
      const productTypeMatch =
        !hasProductTypeFilter ||
        (filterOptions.iWeigh && device.deviceType !== "QuickWeigh" && !device.supportsFsk) ||
        (filterOptions.iWeighFsk && device.supportsFsk === true) ||
        (filterOptions.quickWeigh && device.deviceType === "QuickWeigh")

      return matchesSearch && deviceTypeMatch && configMatch && productTypeMatch
    })

    const sortedDevices = getStableSortedDevices(filtered)

    return sortedDevices.sort((a, b) => {
      const aIsFavorite = favoriteDevices.has(a.id || "")
      const bIsFavorite = favoriteDevices.has(b.id || "")
      const aIsOnline = a.isOnline !== false
      const bIsOnline = b.isOnline !== false

      if (aIsFavorite && !bIsFavorite) return -1
      if (!aIsFavorite && bIsFavorite) return 1

      if (aIsFavorite === bIsFavorite) {
        if (aIsOnline && !bIsOnline) return -1
        if (!aIsOnline && bIsOnline) return 1
      }

      return 0
    })
  }, [devices, searchQuery, getStableSortedDevices, favoriteDevices, filterOptions, processedDevicesWithLinkedAssets])

  const hasWeightData = useCallback((device: IWeighDevice) => {
    if (!device) return false

    const hasGvw = typeof device.gvw === "number" && !isNaN(device.gvw) && device.gvw !== undefined
    const hasGcw =
      typeof device.gcw === "number" && !isNaN(device.gcw) && device.gcw !== undefined && device.gcw !== null
    const hasAxleGroups = device.axleGroups && Array.isArray(device.axleGroups) && device.axleGroups.length > 0

    return hasGvw || hasGcw || hasAxleGroups
  }, [])

  const getWeightStatusColor = useCallback((weight: number) => {
    if (weight === 0) return "#6A7283"
    if (weight > 0) return "#1D4185"
    return "#FF4444"
  }, [])

  const getTimeSinceLastSeen = useCallback((lastSeen?: number) => {
    if (!lastSeen) return "unknown"

    const now = Date.now()
    const timeDiff = now - lastSeen
    const minutes = Math.floor(timeDiff / 60000)
    const hours = Math.floor(timeDiff / 60000 / 60)
    const days = Math.floor(timeDiff / 60000 / 60 / 24)

    if (days > 0) return `${days}d ago`
    if (hours > 0) return `${hours}h ago`
    if (minutes > 0) return `${minutes}m ago`
    return "just now"
  }, [])

  const getSignalColor = useCallback((rssi: number) => {
    if (rssi > -50) return "#41851d"
    if (rssi > -70) return "#d9a322"
    return "#FF0000"
  }, [])

  const getQualityColor = useCallback((quality: number) => {
    if (quality === 5) return "#41851d"
    if (quality > 0) return "#d9a322"
    return "#FF0000"
  }, [])

  const getSignalBars = useCallback((rssi: number) => {
    if (rssi > -50) return [true, true, true, true]
    if (rssi > -60) return [true, true, true, false]
    if (rssi > -70) return [true, true, false, false]
    if (rssi > -80) return [true, false, false, false]
    return [false, false, false, false]
  }, [])

  // Enhanced device validation function - always returns a complete IWeighDevice
  const validateAndNormalizeDevice = useCallback(
    (item: IWeighDevice): IWeighDevice => {
      // Always return a valid device object, even for incomplete data
      if (!item || !item.id) {
        return {
          id: `unknown-${Date.now()}-${Math.random()}`,
          name: "Unknown Device",
          serialNumber: "Unknown",
          scaleType: "iWeigh",
          rssi: -100,
          gvw: 0,
          gcw: undefined,
          isConfigured: false,
          isOnline: false,
          friendlyName: undefined,
          vin: undefined,
          axleGroups: [],
          weightBroadcastEnabled: undefined,
          isFskEnabled: undefined,
          fskCurrentlyConnected: undefined,
          trailerConnected: undefined,
          linkedDevices: [],
          supportsFsk: false,
          lastSeen: Date.now(),
        }
      }

      // Get existing device data from the devices state to preserve information
      const existingDevice = devices.find((d) => d.id === item.id)

      const normalizedDevice: IWeighDevice = {
        ...item,
        id: item.id,
        // Always preserve valid names and never show empty names
        name:
          item.name?.trim() && item.name.trim() !== "" && item.name !== "Unknown Device"
            ? item.name.trim()
            : existingDevice?.name?.trim() && existingDevice.name.trim() !== "" && existingDevice.name !== "Unknown Device"
              ? existingDevice.name.trim()
              : item.friendlyName?.trim()
                ? item.friendlyName.trim()
                : item.serialNumber && item.serialNumber !== "Unknown"
                  ? `Device ${item.serialNumber}`
                  : `Device ${item.id.slice(-6) || "Unknown"}`,

        // Always preserve valid serial numbers
        serialNumber:
          item.serialNumber?.trim() && item.serialNumber.trim() !== "" && item.serialNumber !== "Unknown"
            ? item.serialNumber.trim()
            : existingDevice?.serialNumber?.trim() &&
                existingDevice.serialNumber.trim() !== "" &&
                existingDevice.serialNumber !== "Unknown"
              ? existingDevice.serialNumber.trim()
              : item.id.slice(-8)?.toUpperCase() || "Unknown",

        scaleType: item.scaleType?.trim() || existingDevice?.scaleType?.trim() || "iWeigh",
        rssi: typeof item.rssi === "number" && !isNaN(item.rssi) ? item.rssi : existingDevice?.rssi || -100,
        gvw: typeof item.gvw === "number" && !isNaN(item.gvw) ? item.gvw : existingDevice?.gvw || 0,
        gcw: typeof item.gcw === "number" && !isNaN(item.gcw) ? item.gcw : existingDevice?.gcw,
        isConfigured: Boolean(item.isConfigured ?? existingDevice?.isConfigured ?? false),
        isOnline: item.isOnline !== false, // Default to online for new devices
        friendlyName: item.friendlyName?.trim() || existingDevice?.friendlyName?.trim() || undefined,
        vin: item.vin?.trim() || existingDevice?.vin?.trim() || undefined,
        axleGroups: Array.isArray(item.axleGroups) ? item.axleGroups : existingDevice?.axleGroups || [],
        weightBroadcastEnabled: item.weightBroadcastEnabled ?? existingDevice?.weightBroadcastEnabled,
        isFskEnabled: item.isFskEnabled ?? existingDevice?.isFskEnabled,
        fskCurrentlyConnected: item.fskCurrentlyConnected ?? existingDevice?.fskCurrentlyConnected,
        trailerConnected: item.trailerConnected ?? existingDevice?.trailerConnected,
        linkedDevices: Array.isArray(item.linkedDevices) ? item.linkedDevices : existingDevice?.linkedDevices || [],
        supportsFsk: item.supportsFsk ?? existingDevice?.supportsFsk ?? item.serialNumber?.startsWith("004") ?? false,
        lastSeen: item.lastSeen || existingDevice?.lastSeen || Date.now(),
      }

      // Final validation - ensure we never have empty essential fields that would cause blank cards
      if (!normalizedDevice.name || normalizedDevice.name.trim() === "" || normalizedDevice.name === "Unknown Device") {
        if (existingDevice?.name?.trim() && existingDevice.name !== "Unknown Device") {
          normalizedDevice.name = existingDevice.name
        } else if (normalizedDevice.serialNumber && normalizedDevice.serialNumber !== "Unknown") {
          normalizedDevice.name = `Device ${normalizedDevice.serialNumber}`
        } else {
          normalizedDevice.name = `Device ${normalizedDevice.id.slice(-6)}`
        }
      }

      if (
        !normalizedDevice.serialNumber ||
        normalizedDevice.serialNumber === "Unknown" ||
        normalizedDevice.serialNumber.trim() === ""
      ) {
        normalizedDevice.serialNumber =
          existingDevice?.serialNumber?.trim() && existingDevice.serialNumber !== "Unknown"
            ? existingDevice.serialNumber
            : normalizedDevice.id.slice(-8).toUpperCase()
      }

      return normalizedDevice
    },
    [devices], // Add devices as dependency to access existing device data
  )

  // Memoized device item component with enhanced error handling
  const DeviceItem = useCallback(
    ({ item }: { item: IWeighDevice }) => {
      const normalizedDevice = validateAndNormalizeDevice(item)
      const { linkedDeviceMap } = processedDevicesWithLinkedAssets

      // Since validateAndNormalizeDevice always returns a complete device, we can proceed directly
      const deviceName = normalizedDevice.name || "Unknown Device"
      const serialNumber = normalizedDevice.serialNumber || "Unknown"
      const scaleType = normalizedDevice.scaleType || "iWeigh"
      const friendlyName = normalizedDevice.friendlyName?.trim()
      const gvw = normalizedDevice.gvw || 0
      const gcw = normalizedDevice.gcw
      const rssi = normalizedDevice.rssi || -100
      const isOnline = normalizedDevice.isOnline !== false
      const isFavorite = favoriteDevices.has(normalizedDevice.id)
      const hasWeights = hasWeightData(normalizedDevice)
      const showWeightData = isOnline && hasWeights && normalizedDevice.weightBroadcastEnabled !== false
      const ribbonWidth = isSmallScreen ? 80 : 100
      const showFskRibbon = normalizedDevice.supportsFsk === true
      const configuredAxleGroups =
        normalizedDevice.axleGroups?.filter(
          (axleGroup: any) =>
            axleGroup &&
            axleGroup.name &&
            typeof axleGroup.name === "string" &&
            axleGroup.name.trim() &&
            !axleGroup.name.match(/^Axle \d+$/i) &&
            !axleGroup.name.match(/^axle #\d*$/i),
        ) || []

      // Get linked devices for this device
      const linkedDevices = linkedDeviceMap.get(normalizedDevice.serialNumber) || []

      // Compose ribbon text
      const ribbon = showFskRibbon
        ? `iWeigh® FSK ${normalizedDevice.isConfigured ? scaleType.toUpperCase() : ""}`
        : normalizedDevice.deviceType === "QuickWeigh"
        ? `QuickWeigh®`
        : `iWeigh®${normalizedDevice.isConfigured ? ` ${scaleType.toUpperCase()}` : ""}`

      return (
        <View style={[
          // Add bottom margin to create spacing between truck-trailer groups
          { marginBottom: 12 }
        ]}>
          <DeviceCard
            device={normalizedDevice}
            isFavorite={isFavorite}
            isOnline={isOnline}
            ribbon={ribbon}
            ribbonWidth={ribbonWidth}
            onPress={() => handleDevicePress(normalizedDevice)}
            onToggleFavorite={(event) => toggleFavorite(normalizedDevice.id, event)}
            styles={styles}
            getSignalBars={getSignalBars}
            getSignalColor={getSignalColor}
            getWeightStatusColor={getWeightStatusColor}
            getQualityColor={getQualityColor}
            getTimeSinceLastSeen={getTimeSinceLastSeen}
            hasLinkedDevices={linkedDevices.length > 0} // Pass linked device info
          >
          {/* Header Row */}
          <View style={styles.deviceHeader}>
            <View style={styles.deviceTitleSection}>
              <Text style={[styles.deviceName, !isOnline && styles.deviceNameOffline]}>
                {friendlyName || deviceName}
              </Text>
            </View>
            <View style={styles.deviceHeaderRight}>
              <SignalBars bars={getSignalBars(rssi)} color={isOnline ? getSignalColor(rssi) : "#6A7283"} />
              <TouchableOpacity
                style={styles.favoriteButton}
                onPress={(event) => toggleFavorite(normalizedDevice.id, event)}
              >
                <View style={[styles.favoriteButtonContainer, isFavorite && styles.favoriteButtonContainerActive]}>
                  <Text style={[styles.favoriteIcon, isFavorite && styles.favoriteIconActive]}>★</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* Weight Information */}
          {normalizedDevice.weightBroadcastEnabled === false ? (
            <View style={styles.deviceFooter}>
              <View style={[styles.statusBadge, styles.unconfiguredBadge, { marginTop: 8, marginBottom: 12 }]}>
                <Text style={styles.statusBadgeText}>WEIGHT BROADCAST DISABLED</Text>
              </View>
            </View>
          ) : showWeightData && normalizedDevice.isConfigured && (
            <View style={styles.weightInfo}>
              {/* GCW Display - now first */}
              {gcw !== undefined && gcw !== null && (
                <View style={styles.weightRow}>
                  <Text style={styles.weightLabel}>GCW: </Text>
                  <Text style={[styles.weightValue, { color: getWeightStatusColor(gcw) }]}>
                    {formatWeight(gcw)}
                  </Text>
                </View>
              )}

              {/* GVW Display - now second */}
              {gvw !== undefined && gvw !== null && (
                <View style={styles.weightRow}>
                  <Text style={styles.weightLabel}>GVW: </Text>
                  <Text style={[styles.weightValue, { color: getWeightStatusColor(gvw) }]}>
                    {formatWeight(gvw)}
                  </Text>
                </View>
              )}

              {/* Axle Weights - no quality indicators */}
              {configuredAxleGroups.length > 0 && (
                <View style={styles.axleWeights}>
                  {configuredAxleGroups.slice(0, 3).map((axleGroup: any, index: number) => {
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

                    const axleWeight =
                      typeof axleGroup.weight === "number" && !isNaN(axleGroup.weight) ? axleGroup.weight : 0

                    return (
                      <View key={`${normalizedDevice.id}-axle-${index}`} style={styles.axleWeightItem}>
                        <Text style={styles.axleWeightLabel}>{axleName}: </Text>
                        <Text style={styles.axleWeightValue}>
                          {axleWeight > 0 ? formatWeight(axleWeight) : formatWeight(0)}
                        </Text>
                      </View>
                    )
                  })}
                  {configuredAxleGroups.length > 3 && (
                    <Text style={styles.moreAxlesText}>+{configuredAxleGroups.length - 3} more</Text>
                  )}
                </View>
              )}
            </View>
          )}

          {/* Status and Actions */}
          <View style={styles.deviceFooter}>
            {!normalizedDevice.isConfigured && (
              <View style={[styles.statusBadge, styles.unconfiguredBadge, !isOnline && styles.statusBadgeOffline]}>
                <Text style={styles.statusBadgeText}>SETUP REQUIRED</Text>
              </View>
            )}

            {!isOnline && (
              <Text style={styles.offlineText}>Offline - {getTimeSinceLastSeen(normalizedDevice.lastSeen)}</Text>
            )}
          </View>
        </DeviceCard>

        {/* Render linked assets if this device has any */}
        {linkedDevices.length > 0 && (
          <LinkedAssetsCard
            parentDevice={normalizedDevice}
            linkedDevices={linkedDevices}
            onDevicePress={handleDevicePress}
            getSignalBars={getSignalBars}
            getSignalColor={getSignalColor}
            getWeightStatusColor={getWeightStatusColor}
            getQualityColor={getQualityColor}
            getTimeSinceLastSeen={getTimeSinceLastSeen}
            ribbonWidth={ribbonWidth}
          />
        )}
        </View>
      )
    },
    [
      handleDevicePress,
      hasWeightData,
      getWeightStatusColor,
      toggleFavorite,
      favoriteDevices,
      validateAndNormalizeDevice,
      getSignalBars,
      getSignalColor,
      getTimeSinceLastSeen,
      getQualityColor,
      formatWeight,
      processedDevicesWithLinkedAssets,
    ],
  )

  const keyExtractor = useCallback((item: IWeighDevice) => item.id || `device-${Math.random()}`, [])

  const renderDevice = useCallback(({ item }: { item: IWeighDevice }) => <DeviceItem item={item} />, [DeviceItem])

  useEffect(() => {
    (async () => {
      const user = await AuthenticationService.getUser();
      setSignedIn(!!user);
    })();
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', async () => {
      const user = await AuthenticationService.getUser();
      setSignedIn(!!user);
    });
    return unsubscribe;
  }, [navigation]);

  // Header menu handlers
  const handleAppSettings = () => {
    setShowHeaderMenu(false)
    navigation.navigate('AppSettings')
  }

  const handleSignOut = async () => {
    setShowHeaderMenu(false)
    if (signedIn) {
      Alert.alert(
        "Sign Out",
        "Are you sure you want to sign out?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Sign Out",
            style: "destructive",
            onPress: async () => {
              await AuthenticationService.signOut()
              setSignedIn(false)
              navigation.replace('SignIn')
            },
          },
        ]
      )
    } else {
      navigation.replace('SignIn')
    }
  }

  const openHeaderMenu = () => {
    setShowHeaderMenu(true)
  }

  React.useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={openHeaderMenu}
          style={{ marginRight: 16, padding: 4 }}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 18 }}>
            ☰
          </Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.searchRow}>
          <View style={styles.searchContainer}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search devices..."
              placeholderTextColor="#6A7283"
              value={searchQuery}
              onChangeText={debouncedSetSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")} style={styles.clearButton}>
                <Text style={styles.clearText}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity onPress={() => setShowFilterModal(true)} style={styles.filterButton}>
            <Text style={styles.filterText}>Filter</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.statusBar}>
          <View style={styles.deviceCountContainer}>
            <Text style={styles.deviceCount}>
              {filteredAndSortedDevices.length} of {devices.length} devices
            </Text>
            <View
              style={[
                styles.scanStatusIndicator,
                isMonitoring && monitoringHealth.isHealthy && styles.scanStatusActive,
                isMonitoring && !monitoringHealth.isHealthy && styles.scanStatusReconnecting,
              ]}
            />
          </View>

          <View style={styles.statusRight}>
            <Text style={styles.lastUpdateText}>{lastUpdateTime.toLocaleTimeString()}</Text>
          </View>
        </View>

        <Text style={styles.scanStatusText}>{scanStatus}</Text>
      </View>

      <FlatList
        data={filteredAndSortedDevices}
        renderItem={renderDevice}
        keyExtractor={keyExtractor}
        contentContainerStyle={[
          styles.deviceList,
          {
            paddingBottom: Math.max(100, insets.bottom + 80),
          },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={false}
        maxToRenderPerBatch={10}
        windowSize={10}
        initialNumToRender={5}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No devices found</Text>
            <Text style={styles.emptySubtext}>
              {searchQuery
                ? "Try adjusting your search"
                : isMonitoring
                  ? "Real-time monitoring is active - devices will appear automatically"
                  : "Pull down to refresh"}
            </Text>
          </View>
        }
      />

      {showFilterModal && (
        <BottomSheet visible={showFilterModal} onClose={() => setShowFilterModal(false)}>
          <Text style={styles.filterModalTitle}>Filter Devices</Text>
          <Text style={styles.filterSectionTitle}>Device Type</Text>
          <FilterOption
            active={!filterOptions.truck && !filterOptions.trailer && !filterOptions.tractor}
            label="ALL"
            onPress={() => setFilterOptions((prev) => ({ ...prev, truck: false, trailer: false, tractor: false }))}
          />
          <FilterOption
            active={filterOptions.truck}
            label="TRUCK"
            onPress={() => toggleFilter("truck")}
          />
          <FilterOption
            active={filterOptions.trailer}
            label="TRAILER"
            onPress={() => toggleFilter("trailer")}
          />
          <FilterOption
            active={filterOptions.tractor}
            label="TRACTOR"
            onPress={() => toggleFilter("tractor")}
          />
          <Text style={styles.filterSectionTitle}>Configuration</Text>
          <FilterOption
            active={!filterOptions.configured && !filterOptions.unconfigured}
            label="ALL"
            onPress={() => setFilterOptions((prev) => ({ ...prev, configured: false, unconfigured: false }))}
          />
          <FilterOption
            active={filterOptions.configured}
            label="CONFIGURED"
            onPress={() => toggleFilter("configured")}
          />
          <FilterOption
            active={filterOptions.unconfigured}
            label="UNCONFIGURED"
            onPress={() => toggleFilter("unconfigured")}
          />
          <Text style={styles.filterSectionTitle}>Product Type</Text>
          <FilterOption
            active={!filterOptions.iWeigh && !filterOptions.iWeighFsk && !filterOptions.quickWeigh}
            label="ALL"
            onPress={() => setFilterOptions((prev) => ({ ...prev, iWeigh: false, iWeighFsk: false, quickWeigh: false }))}
          />
          <FilterOption
            active={filterOptions.iWeigh}
            label="iWEIGH"
            onPress={() => toggleFilter("iWeigh")}
          />
          <FilterOption
            active={filterOptions.iWeighFsk}
            label="iWEIGH FSK"
            onPress={() => toggleFilter("iWeighFsk")}
          />
          <FilterOption
            active={filterOptions.quickWeigh}
            label="QUICKWEIGH"
            onPress={() => toggleFilter("quickWeigh")}
          />
          <TouchableOpacity style={styles.filterCloseButton} onPress={() => setShowFilterModal(false)}>
            <Text style={styles.filterCloseText}>Done</Text>
          </TouchableOpacity>
        </BottomSheet>
      )}

      <TouchableOpacity
        style={[
          styles.floatingButton,
          refreshing && styles.floatingButtonActive,
          {
            bottom: Math.max(30, insets.bottom + 10),
          },
        ]}
        onPress={onRefresh}
        disabled={refreshing}
      >
        {refreshing ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : (
          <Text style={styles.floatingButtonText}>Scan</Text>
        )}
      </TouchableOpacity>

      <SideModal
        visible={showHeaderMenu}
        onRequestClose={() => setShowHeaderMenu(false)}
      >
        <SideMenuGroup title="Account">
          <SideMenuItem
            title={signedIn ? "Account" : "Sign In"}
            icon="👤"
            onPress={() => {
              setShowHeaderMenu(false)
              if (signedIn) {
                console.log("Navigate to account")
              } else {
                navigation.replace('SignIn')
              }
            }}
          />
        </SideMenuGroup>

        <SideMenuGroup title="Settings">
          <SideMenuItem
            title="App Settings"
            icon="⚙️"
            onPress={handleAppSettings}
          />
        </SideMenuGroup>

        <SideMenuGroup title="Support">
          <SideMenuItem
            title="Help & Support"
            icon="❓"
            onPress={() => {
              setShowHeaderMenu(false)
              console.log("Navigate to help")
            }}
          />
        </SideMenuGroup>

        <SideMenuSeparator />

        {signedIn && (
          <SideMenuItem
            title="Sign Out"
            icon="🚪"
            destructive={true}
            onPress={handleSignOut}
          />
        )}
      </SideModal>
    </View>
  )
}

export default ScanScreen
