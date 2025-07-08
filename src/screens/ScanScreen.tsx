"use client"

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
  Platform,
} from "react-native"
import { useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { StackNavigationProp } from "@react-navigation/stack"
import { BleManager } from "../services/BleManager"
import { FavoriteManager } from "../services/FavoriteManager"
import type { IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import { styles } from "./styles/ScanStyle"
import BottomSheetModal from "../components/BottomSheetModal"

// ScanScreen: Main screen for scanning and monitoring BLE devices
// Imports and setup
type ScanScreenNavigationProp = StackNavigationProp<RootStackParamList, "Scan">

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
  const [isRestarting, setIsRestarting] = useState(false)

  // Refs for stable sorting
  const lastSortOrderRef = useRef<string[]>([])
  const deviceOrderStabilityRef = useRef<Map<string, number>>(new Map())
  const lastStatusUpdateRef = useRef<number>(0)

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
  const handleRealTimeUpdates = useCallback(
    (updatedDevices: IWeighDevice[]) => {
      // Clear existing debounce timer
      if (updateDebounceRef.current) {
        clearTimeout(updateDebounceRef.current)
      }

      // Debounce the updates by 200ms
      updateDebounceRef.current = setTimeout(() => {
        // Filter out any completely invalid devices before setting state
        const validDevices = updatedDevices.filter((device) => {
          if (!device?.id) {
            console.warn("Filtering out device with no ID:", device)
            return false
          }

          // During restart, be more strict about device validation
          if (isRestarting) {
            // Ensure device has essential fields during restart
            if (
              !device.name ||
              device.name.trim() === "" ||
              !device.serialNumber ||
              device.serialNumber === "Unknown" ||
              device.serialNumber.trim() === ""
            ) {
              console.warn("Filtering out incomplete device during restart:", device.id)
              return false
            }
          }

          return true
        })

        setDevices(validDevices)
        setLastUpdateTime(new Date())

        // Update status occasionally to avoid UI noise
        const now = Date.now()
        const lastStatusUpdate = lastStatusUpdateRef.current || 0

        if (now - lastStatusUpdate > 5000) {
          if (validDevices.length === 0) {
            setScanStatus("No devices found - monitoring continues")
          } else {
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
          lastStatusUpdateRef.current = now
        }
      }, 200)
    },
    [isRestarting],
  )

  // Register/unregister for BLE updates when screen is focused
  useFocusEffect(
    useCallback(() => {
      // Register for continuous real-time updates
      BleManager.registerGlobalUpdateCallback(handleRealTimeUpdates)

      // Check if monitoring is active
      setIsMonitoring(BleManager.getMonitoringStatus())

      // Load current devices immediately
      const currentDevices = BleManager.getDiscoveredDevices()
      if (currentDevices.length > 0) {
        const validDevices = currentDevices.filter((device) => device?.id)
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

      return () => {
        BleManager.unregisterGlobalUpdateCallback(handleRealTimeUpdates)
        // Clean up debounce timers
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

  // Monitor BLE health and auto-recover if needed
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

        if (!health.isHealthy && currentMonitoringStatus) {
          setScanStatus("Monitoring connection unstable - attempting recovery...")

          // Schedule automatic restart if health continues to fail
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
                setScanStatus("Auto-restart failed - manual refresh may be needed")
                setIsRestarting(false)
              }
              autoRestartTimeoutRef.current = null
            }, 15000)
          }
        } else if (health.isHealthy && autoRestartTimeoutRef.current) {
          clearTimeout(autoRestartTimeoutRef.current)
          autoRestartTimeoutRef.current = null
        }

        if (!currentMonitoringStatus && isMonitoring) {
          setScanStatus("Monitoring stopped - attempting restart...")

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
              setScanStatus("Failed to restart monitoring - manual refresh needed")
              setIsRestarting(false)
            }
          }, 2000)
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
      // Clean up debounce timers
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
  }, [isMonitoring])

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

    if (autoRestartTimeoutRef.current) {
      clearTimeout(autoRestartTimeoutRef.current)
      autoRestartTimeoutRef.current = null
    }

    try {
      setDevices([])

      await BleManager.restartMonitoring()
      setIsMonitoring(true)

      await new Promise((resolve) => setTimeout(resolve, 1500))

      const freshDevices = BleManager.getDiscoveredDevices()
      const validDevices = freshDevices.filter((device) => {
        // Be extra strict during restart
        return (
          device?.id &&
          device.name &&
          device.name.trim() !== "" &&
          device.serialNumber &&
          device.serialNumber !== "Unknown" &&
          device.serialNumber.trim() !== ""
        )
      })

      setDevices(validDevices)
      setLastUpdateTime(new Date())

      if (validDevices.length === 0) {
        setScanStatus("Fresh scan started - monitoring for devices...")
      } else {
        const onlineDevices = validDevices.filter((d) => d.isOnline !== false).length
        const offlineDevices = validDevices.length - onlineDevices

        if (offlineDevices > 0) {
          setScanStatus(
            `Fresh scan complete - monitoring ${onlineDevices} online, ${offlineDevices} offline device${validDevices.length === 1 ? "" : "s"}`,
          )
        } else {
          setScanStatus(
            `Fresh scan complete - monitoring ${validDevices.length} device${validDevices.length === 1 ? "" : "s"}`,
          )
        }
      }
    } catch (error) {
      setScanStatus("Fresh scan failed - attempting to restart monitoring...")

      try {
        await BleManager.startMonitoring()
        setIsMonitoring(true)
        setScanStatus("Monitoring restarted after scan failure")

        const existingDevices = BleManager.getDiscoveredDevices()
        const validDevices = existingDevices.filter((device) => {
          return (
            device?.id &&
            device.name &&
            device.name.trim() !== "" &&
            device.serialNumber &&
            device.serialNumber !== "Unknown" &&
            device.serialNumber.trim() !== ""
          )
        })
        setDevices(validDevices)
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
  const handleDevicePress = useCallback(
    (device: IWeighDevice) => {
      navigation.navigate("DeviceDetails", { device })
    },
    [navigation],
  )

  // Sort devices by signal strength and stability
  const getStableSortedDevices = useCallback((deviceList: IWeighDevice[]): IWeighDevice[] => {
    const sorted = [...deviceList]
    const rssiThreshold = 5 // Smaller threshold for finer RSSI sorting
    const smoothingWindow = 5000 // Keep smoothing for stability
    const now = Date.now()
    const smoothedRssiMap = new Map<string, { value: number; lastUpdate: number }>()

    // Smooth RSSI values to prevent jitter
    sorted.forEach((device) => {
      const currentRssi = device.rssi || -100
      const existing = smoothedRssiMap.get(device.id) || { value: currentRssi, lastUpdate: now }
      if (now - existing.lastUpdate < smoothingWindow) {
        const smoothedRssi = 0.7 * existing.value + 0.3 * currentRssi
        smoothedRssiMap.set(device.id, { value: smoothedRssi, lastUpdate: now })
      } else {
        smoothedRssiMap.set(device.id, { value: currentRssi, lastUpdate: now })
      }
      // Track order stability for devices
      if (!deviceOrderStabilityRef.current.has(device.id)) {
        deviceOrderStabilityRef.current.set(device.id, deviceOrderStabilityRef.current.size)
      }
    })

    // Sort primarily by smoothed RSSI, using stability index as a tiebreaker
    sorted.sort((a, b) => {
      const aRssi = smoothedRssiMap.get(a.id)?.value ?? -100
      const bRssi = smoothedRssiMap.get(b.id)?.value ?? -100

      // Primary sort: RSSI in descending order (higher RSSI = stronger signal)
      if (Math.abs(aRssi - bRssi) >= rssiThreshold) {
        return bRssi - aRssi // Higher RSSI comes first
      }

      // Secondary sort: Use stability index for devices with similar RSSI
      const aStability = deviceOrderStabilityRef.current.get(a.id) ?? 0
      const bStability = deviceOrderStabilityRef.current.get(b.id) ?? 0
      return aStability - bStability
    })

    // Update stability indices based on new order
    sorted.forEach((device, index) => {
      deviceOrderStabilityRef.current.set(device.id, index)
    })
    lastSortOrderRef.current = sorted.map((d) => d.id)

    return sorted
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

  // Filter and sort devices for display
  const filteredAndSortedDevices = useMemo(() => {
    const filtered = devices.filter((device) => {
      if (!device?.id) {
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
  }, [devices, searchQuery, getStableSortedDevices, favoriteDevices, filterOptions])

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
      if (!item) {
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

      // Use device ID or generate a stable one
      const deviceId = item.id || `device-${item.serialNumber || Date.now()}`

      // Get existing device data from the devices state to preserve information
      const existingDevice = devices.find((d) => d.id === deviceId)

      const normalizedDevice: IWeighDevice = {
        ...item,
        id: deviceId,
        // Preserve existing name if current name is empty/invalid, otherwise use current name
        name:
          item.name?.trim() && item.name.trim() !== ""
            ? item.name.trim()
            : existingDevice?.name?.trim() && existingDevice.name.trim() !== ""
              ? existingDevice.name.trim()
              : item.friendlyName?.trim()
                ? item.friendlyName.trim()
                : `Device ${item.serialNumber || deviceId.slice(-6) || "Unknown"}`,

        // Preserve existing serial number if current is invalid
        serialNumber:
          item.serialNumber?.trim() && item.serialNumber.trim() !== "" && item.serialNumber !== "Unknown"
            ? item.serialNumber.trim()
            : existingDevice?.serialNumber?.trim() &&
                existingDevice.serialNumber.trim() !== "" &&
                existingDevice.serialNumber !== "Unknown"
              ? existingDevice.serialNumber.trim()
              : deviceId.slice(-8)?.toUpperCase() || "Unknown",

        scaleType: item.scaleType?.trim() || existingDevice?.scaleType?.trim() || "iWeigh",
        rssi: typeof item.rssi === "number" && !isNaN(item.rssi) ? item.rssi : -100,
        gvw: typeof item.gvw === "number" && !isNaN(item.gvw) ? item.gvw : existingDevice?.gvw || 0,
        gcw: typeof item.gcw === "number" && !isNaN(item.gcw) ? item.gcw : existingDevice?.gcw,
        isConfigured: Boolean(item.isConfigured ?? existingDevice?.isConfigured ?? false),
        isOnline: item.isOnline !== false,
        friendlyName: item.friendlyName?.trim() || existingDevice?.friendlyName?.trim() || undefined,
        vin: item.vin?.trim() || existingDevice?.vin?.trim() || undefined,
        axleGroups: Array.isArray(item.axleGroups) ? item.axleGroups : existingDevice?.axleGroups || [],
        weightBroadcastEnabled: item.weightBroadcastEnabled ?? existingDevice?.weightBroadcastEnabled,
        isFskEnabled: item.isFskEnabled ?? existingDevice?.isFskEnabled,
        fskCurrentlyConnected: item.fskCurrentlyConnected ?? existingDevice?.fskCurrentlyConnected,
        trailerConnected: item.trailerConnected ?? existingDevice?.trailerConnected,
        linkedDevices: Array.isArray(item.linkedDevices) ? item.linkedDevices : existingDevice?.linkedDevices || [],
        supportsFsk: item.supportsFsk ?? existingDevice?.supportsFsk ?? item.serialNumber?.startsWith("004") ?? false,
        lastSeen: item.lastSeen || Date.now(),
      }

      // Final validation - ensure we never have empty essential fields
      if (!normalizedDevice.name || normalizedDevice.name.trim() === "") {
        normalizedDevice.name = existingDevice?.name?.trim() || `Device ${normalizedDevice.serialNumber}`
      }

      if (
        !normalizedDevice.serialNumber ||
        normalizedDevice.serialNumber === "Unknown" ||
        normalizedDevice.serialNumber.trim() === ""
      ) {
        normalizedDevice.serialNumber =
          existingDevice?.serialNumber?.trim() || normalizedDevice.id.slice(-8).toUpperCase()
      }

      // Ensure name is never just "Device Unknown"
      if (
        normalizedDevice.name === "Device Unknown" &&
        existingDevice?.name &&
        existingDevice.name !== "Device Unknown"
      ) {
        normalizedDevice.name = existingDevice.name
      }

      return normalizedDevice
    },
    [devices], // Add devices as dependency to access existing device data
  )

  // Memoized device item component with enhanced error handling
  const DeviceItem = useCallback(
    ({ item }: { item: IWeighDevice }) => {
      const normalizedDevice = validateAndNormalizeDevice(item)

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

      // Get configured axle groups for display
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

      return (
        <TouchableOpacity
          style={[styles.deviceCard, !isOnline && styles.deviceCardOffline, isFavorite && styles.deviceCardFavorite]}
          onPress={() => handleDevicePress(normalizedDevice)}
        >
          {/* Left Ribbon */}
          <View style={[styles.deviceRibbon, { width: ribbonWidth }]}>
            <Text style={[styles.ribbonText, styles.ribbonBrand]}>
              {showFskRibbon
                ? `iWeigh® FSK ${scaleType.toUpperCase() || ""}`
                : normalizedDevice.deviceType === "QuickWeigh"
                  ? `QuickWeigh®`
                  : `iWeigh® ${scaleType.toUpperCase() || ""}`}
            </Text>
          </View>

          {/* Main Content */}
          <View style={[styles.deviceContent, { paddingLeft: ribbonWidth + 16 }]}>
            {/* Header Row */}
            <View style={styles.deviceHeader}>
              <View style={styles.deviceTitleSection}>
                <Text style={[styles.deviceName, !isOnline && styles.deviceNameOffline]}>
                  {friendlyName || deviceName}
                </Text>
                <Text style={[styles.deviceSerial, !isOnline && styles.deviceSerialOffline]}>S/N: {serialNumber}</Text>
              </View>

              <View style={styles.deviceHeaderRight}>
                <View style={styles.signalBars}>
                  {getSignalBars(rssi).map((active, index) => (
                    <View
                      key={index}
                      style={[
                        styles.signalBar,
                        { height: (index + 1) * 2 + 3 },
                        active && { backgroundColor: isOnline ? getSignalColor(rssi) : "#6A7283" },
                      ]}
                    />
                  ))}
                </View>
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
            {showWeightData && normalizedDevice.isConfigured && (
              <View style={styles.weightInfo}>
                {/* GVW Display */}
                {gvw !== undefined && gvw !== null && (
                  <View style={styles.gvwSection}>
                    <Text style={styles.gvwLabel}>GVW: </Text>
                    <Text style={[styles.gvwValue, { color: getWeightStatusColor(gvw) }]}>
                      {gvw.toLocaleString()} kg
                    </Text>
                  </View>
                )}

                {/* GCW Display */}
                {gcw !== undefined && gcw !== null && (
                  <View style={styles.gcwSection}>
                    <Text style={styles.gcwLabel}>GCW: </Text>
                    <Text style={[styles.gcwValue, { color: getWeightStatusColor(gcw) }]}>
                      {gcw.toLocaleString()} kg
                    </Text>
                  </View>
                )}

                {/* Axle Weights */}
                {configuredAxleGroups.length > 0 && (
                  <View style={styles.axleWeights}>
                    {configuredAxleGroups.slice(0, 3).map((axleGroup: any, index: number) => {
                      const axleName = axleGroup.name?.trim() || `Axle ${index + 1}`
                      const axleWeight =
                        typeof axleGroup.weight === "number" && !isNaN(axleGroup.weight) ? axleGroup.weight : 0
                      const axleQuality =
                        typeof axleGroup.weightQuality === "number" && !isNaN(axleGroup.weightQuality)
                          ? axleGroup.weightQuality
                          : 0

                      return (
                        <View key={`${normalizedDevice.id}-axle-${index}`} style={styles.axleWeightItem}>
                          <Text style={styles.axleWeightLabel}>{axleName}: </Text>
                          <Text style={styles.axleWeightValue}>
                            {axleWeight > 0 ? `${axleWeight.toLocaleString()} kg` : "0 kg"}
                          </Text>
                          <View style={[styles.qualityIndicator, { backgroundColor: getQualityColor(axleQuality) }]} />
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
              <View
                style={[
                  styles.statusBadge,
                  normalizedDevice.isConfigured ? styles.configuredBadge : styles.unconfiguredBadge,
                  !isOnline && styles.statusBadgeOffline,
                ]}
              >
                <Text style={styles.statusBadgeText}>
                  {normalizedDevice.isConfigured ? "CONFIGURED" : "SETUP REQUIRED"}
                </Text>
              </View>

              {!isOnline && (
                <Text style={styles.offlineText}>Offline - {getTimeSinceLastSeen(normalizedDevice.lastSeen)}</Text>
              )}
            </View>
          </View>
        </TouchableOpacity>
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
    ],
  )

  const keyExtractor = useCallback((item: IWeighDevice) => item.id || `device-${Math.random()}`, [])

  const renderDevice = useCallback(({ item }: { item: IWeighDevice }) => <DeviceItem item={item} />, [DeviceItem])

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
          <TouchableOpacity
            style={styles.filterOption}
            onPress={() => setFilterOptions((prev) => ({ ...prev, truck: false, trailer: false, tractor: false }))}
          >
            <Text
              style={[
                styles.filterCheckbox,
                !filterOptions.truck &&
                  !filterOptions.trailer &&
                  !filterOptions.tractor &&
                  styles.filterCheckboxActive,
              ]}
            >
              {!filterOptions.truck && !filterOptions.trailer && !filterOptions.tractor ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>ALL</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("truck")}>
            <Text style={[styles.filterCheckbox, filterOptions.truck && styles.filterCheckboxActive]}>
              {filterOptions.truck ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>TRUCK</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("trailer")}>
            <Text style={[styles.filterCheckbox, filterOptions.trailer && styles.filterCheckboxActive]}>
              {filterOptions.trailer ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>TRAILER</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("tractor")}>
            <Text style={[styles.filterCheckbox, filterOptions.tractor && styles.filterCheckboxActive]}>
              {filterOptions.tractor ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>TRACTOR</Text>
          </TouchableOpacity>

          <Text style={styles.filterSectionTitle}>Configuration</Text>
          <TouchableOpacity
            style={styles.filterOption}
            onPress={() => setFilterOptions((prev) => ({ ...prev, configured: false, unconfigured: false }))}
          >
            <Text
              style={[
                styles.filterCheckbox,
                !filterOptions.configured && !filterOptions.unconfigured && styles.filterCheckboxActive,
              ]}
            >
              {!filterOptions.configured && !filterOptions.unconfigured ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>ALL</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("configured")}>
            <Text style={[styles.filterCheckbox, filterOptions.configured && styles.filterCheckboxActive]}>
              {filterOptions.configured ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>CONFIGURED</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("unconfigured")}>
            <Text style={[styles.filterCheckbox, filterOptions.unconfigured && styles.filterCheckboxActive]}>
              {filterOptions.unconfigured ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>UNCONFIGURED</Text>
          </TouchableOpacity>

          <Text style={styles.filterSectionTitle}>Product Type</Text>
          <TouchableOpacity
            style={styles.filterOption}
            onPress={() =>
              setFilterOptions((prev) => ({ ...prev, iWeigh: false, iWeighFsk: false, quickWeigh: false }))
            }
          >
            <Text
              style={[
                styles.filterCheckbox,
                !filterOptions.iWeigh &&
                  !filterOptions.iWeighFsk &&
                  !filterOptions.quickWeigh &&
                  styles.filterCheckboxActive,
              ]}
            >
              {!filterOptions.iWeigh && !filterOptions.iWeighFsk && !filterOptions.quickWeigh ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>ALL</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("iWeigh")}>
            <Text style={[styles.filterCheckbox, filterOptions.iWeigh && styles.filterCheckboxActive]}>
              {filterOptions.iWeigh ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>iWEIGH</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("iWeighFsk")}>
            <Text style={[styles.filterCheckbox, filterOptions.iWeighFsk && styles.filterCheckboxActive]}>
              {filterOptions.iWeighFsk ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>iWEIGH FSK</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.filterOption} onPress={() => toggleFilter("quickWeigh")}>
            <Text style={[styles.filterCheckbox, filterOptions.quickWeigh && styles.filterCheckboxActive]}>
              {filterOptions.quickWeigh ? "✓" : "○"}
            </Text>
            <Text style={styles.filterOptionText}>QUICKWEIGH</Text>
          </TouchableOpacity>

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
    </View>
  )
}

export default ScanScreen
