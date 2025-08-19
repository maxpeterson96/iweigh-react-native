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
import * as Progress from 'react-native-progress'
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

type ScanTabNavigationProp = BottomTabNavigationProp<HomeTabParamList, "ScanTab">
type RootNavigationProp = StackNavigationProp<RootStackParamList>
type ScanScreenNavigationProp = CompositeNavigationProp<
  ScanTabNavigationProp,
  RootNavigationProp
>

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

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
  const [filterOptions, setFilterOptions] = useState({
    truck: false,
    trailer: false,
    tractor: false,
    configured: false,
    unconfigured: false,
    iWeigh: false,
    iWeighFsk: false,
  })
  const [showFilterModal, setShowFilterModal] = useState(false)
  const [_isRestarting, setIsRestarting] = useState(false)
  const [signedIn, setSignedIn] = useState<boolean>(false)
  const [showHeaderMenu, setShowHeaderMenu] = useState(false)

  // Packet delay optimization - wait for better packets before showing
  const [isPacketDelayActive, setIsPacketDelayActive] = useState(false)
  const packetDelayTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const PACKET_DELAY_MS = 1000 // 1 second delay

  // Scan job system - like Kotlin app's scanCheckJob
  const scanJobRef = useRef<NodeJS.Timeout | null>(null)
  const SCAN_JOB_INTERVAL = 10000 // 10 seconds like Kotlin app
  const [isScanJobActive, setIsScanJobActive] = useState(false) // Track if scan job is running

  // Refs for stable sorting with sticky positioning
  const lastSortOrderRef = useRef<string[]>([])
  const lastStatusUpdateRef = useRef<number>(0)

  // Maintains rolling average of RSSI values to reduce signal strength fluctuations
  const rssiBuffersRef = useRef<Map<string, number[]>>(new Map())
  const RSSI_BUFFER_SIZE = 20 // Same as Kotlin HomeViewModel (20 samples for good averaging)
  const DEBUG_RSSI_BUFFER = false // Set to true to see RSSI buffer logs in console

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

  // RSSI Buffer Management Functions - like Kotlin HomeViewModel
  const updateRssiBuffer = useCallback((deviceId: string, newRssi: number) => {
    const rssiBuffers = rssiBuffersRef.current
    let buffer = rssiBuffers.get(deviceId)

    if (!buffer) {
      buffer = []
      rssiBuffers.set(deviceId, buffer)
    }

    // Remove oldest value if buffer is full (circular buffer behavior)
    if (buffer.length >= RSSI_BUFFER_SIZE) {
      buffer.shift() // Remove first (oldest) element
    }

    // Add new RSSI value
    buffer.push(newRssi)

    if (DEBUG_RSSI_BUFFER) {
      console.log(`[RSSI Buffer] Device ${deviceId}: Added ${newRssi}, Buffer: [${buffer.join(', ')}], Size: ${buffer.length}`)
    }
  }, [RSSI_BUFFER_SIZE, DEBUG_RSSI_BUFFER])

  const getAverageRssi = useCallback((deviceId: string, fallbackRssi: number): number => {
    const buffer = rssiBuffersRef.current.get(deviceId)

    if (!buffer || buffer.length === 0) {
      if (DEBUG_RSSI_BUFFER) {
        console.log(`[RSSI Buffer] Device ${deviceId}: No buffer data, using fallback ${fallbackRssi}`)
      }
      return fallbackRssi
    }

    // Calculate average of all values in buffer
    const sum = buffer.reduce((acc, value) => acc + value, 0)
    const average = Math.round(sum / buffer.length)

    if (DEBUG_RSSI_BUFFER) {
      console.log(`[RSSI Buffer] Device ${deviceId}: Buffer: [${buffer.join(', ')}], Average: ${average} (from ${buffer.length} samples)`)
    }

    return average
  }, [DEBUG_RSSI_BUFFER])

  const clearRssiBuffer = useCallback((deviceId?: string) => {
    if (deviceId) {
      rssiBuffersRef.current.delete(deviceId)
      if (DEBUG_RSSI_BUFFER) {
        console.log(`[RSSI Buffer] Cleared buffer for device ${deviceId}`)
      }
    } else {
      rssiBuffersRef.current.clear()
      if (DEBUG_RSSI_BUFFER) {
        console.log(`[RSSI Buffer] Cleared all RSSI buffers`)
      }
    }
  }, [DEBUG_RSSI_BUFFER])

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

  // Stop scan job - like Kotlin app's job cancellation
  const stopScanJob = useCallback(() => {
    console.log("SCAN_JOB", "Stopping scan job")
    if (scanJobRef.current) {
      clearInterval(scanJobRef.current)
      scanJobRef.current = null
    }
    setIsScanJobActive(false)
  }, [])

  // Throttle device list updates to reduce flickering
  const _lastVisualUpdateRef = useRef<number>(0);

  const handleRealTimeUpdates = useCallback(
    (updatedDevices: IWeighDevice[]) => {
      if (updateDebounceRef.current) {
        clearTimeout(updateDebounceRef.current)
      }

            // SIMPLIFIED: Reduce packet delay interference with restart
      // Only apply packet delay for true initial scans, not restarts
      if (!isPacketDelayActive && devices.length === 0 && isScanJobActive) {
        setIsPacketDelayActive(true)

        // Clear any existing packet delay timeout
        if (packetDelayTimeoutRef.current) {
          clearTimeout(packetDelayTimeoutRef.current)
        }

        // Shorter delay to avoid restart issues
        packetDelayTimeoutRef.current = setTimeout(() => {
          setIsPacketDelayActive(false)
          packetDelayTimeoutRef.current = null
        }, 500) // Reduced from 1000ms
      }

      updateDebounceRef.current = setTimeout(() => {
        // CRITICAL FIX: Don't block updates when scan job is stopped
        if (isPacketDelayActive && devices.length === 0 && !isScanJobActive) {
          console.log("PACKET_DELAY", "Skipping update during packet delay")
          return
        }

        // Always accept devices with valid IDs - don't filter out incomplete devices
        // This prevents blank cards by maintaining device continuity
        const validDevices = updatedDevices.filter((device) => {
          return device?.id; // Only require ID, allow incomplete data
        });

        // Update RSSI buffers for all valid devices (like Kotlin HomeViewModel)
        validDevices.forEach((device) => {
          if (device.id && typeof device.rssi === "number" && !isNaN(device.rssi)) {
            updateRssiBuffer(device.id, device.rssi)
          }
        })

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
            setScanStatus(`Monitoring ${validDevices.length} device${validDevices.length === 1 ? "" : "s"}`);
          }
          lastStatusUpdateRef.current = now;
        }
      }, 50); // Reduced debounce for faster real-time updates
    },
    [devices.length, isPacketDelayActive, isScanJobActive, updateRssiBuffer], // Add updateRssiBuffer dependency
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


        setScanStatus(`Monitoring ${validDevices.length} device${validDevices.length === 1 ? "" : "s"}`)
      } else {
        setScanStatus("Real-time monitoring active")
      }

      return () => {
        BleManager.unregisterGlobalUpdateCallback(handleRealTimeUpdates)
        // Clean up stability tracking, RSSI buffers, and debounce timers
        devicePositionStabilityRef.current.clear()
        clearRssiBuffer() // Clear all RSSI buffers when screen loses focus
        if (searchDebounceRef.current) {
          clearTimeout(searchDebounceRef.current)
        }
        if (updateDebounceRef.current) {
          clearTimeout(updateDebounceRef.current)
        }
        if (filterDebounceRef.current) {
          clearTimeout(filterDebounceRef.current)
        }
        if (packetDelayTimeoutRef.current) {
          clearTimeout(packetDelayTimeoutRef.current)
        }
        // Stop scan job when screen loses focus
        stopScanJob()
      }
    }, [handleRealTimeUpdates, stopScanJob, clearRssiBuffer]),
  )

  // Start BLE initialization on mount
  useEffect(() => {
    initializeBle()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup effect - like Kotlin app's onCleared
  useEffect(() => {
    return () => {
      // Stop scan job on unmount
      stopScanJob()

      // Clean up all timers and refs
      if (autoRestartTimeoutRef.current) {
        clearTimeout(autoRestartTimeoutRef.current)
        autoRestartTimeoutRef.current = null
      }
      devicePositionStabilityRef.current.clear()
      clearRssiBuffer() // Clear all RSSI buffers on unmount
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
      if (packetDelayTimeoutRef.current) {
        clearTimeout(packetDelayTimeoutRef.current)
        packetDelayTimeoutRef.current = null
      }
    }
  }, [stopScanJob, clearRssiBuffer])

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
            // Start scan job for Android optimization
            startScanJob()
          } catch (error) {
            setScanStatus("Monitoring failed to start")
          }
        } else {
          setIsMonitoring(true)
          setScanStatus("Real-time weight monitoring active")
          // Start scan job for Android optimization
          startScanJob()
        }

        // Load any previously discovered devices
        const existingDevices = BleManager.getDiscoveredDevices()
        if (existingDevices.length > 0) {
          const validDevices = existingDevices.filter((device) => device?.id)
          setDevices(validDevices)


          setScanStatus(`Monitoring ${validDevices.length} device${validDevices.length === 1 ? "" : "s"}`)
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

  // Scan job - like Kotlin app's startScanCheckJob
  const startScanJob = useCallback(() => {
    // Cancel any existing scan job
    if (scanJobRef.current) {
      clearInterval(scanJobRef.current)
      scanJobRef.current = null
    }

    console.log("SCAN_JOB", "Starting scan job - periodic BLE scan maintenance")
    setIsScanJobActive(true)

    scanJobRef.current = setInterval(async () => {
      if (isScanJobActive && isMonitoring) {
        console.log("SCAN_JOB", "Periodic scan check - ensuring BLE scan is active")
        try {
          // Ensure scanning is still active - like Kotlin app
          const currentStatus = BleManager.getMonitoringStatus()
          if (!currentStatus) {
            console.log("SCAN_JOB", "Scan stopped unexpectedly, restarting...")
            await BleManager.startMonitoring()
            setIsMonitoring(true)
            setScanStatus("Scan restarted automatically")
          }
        } catch (error) {
          console.error("SCAN_JOB", "Error in scan job:", error)
        }
      }
    }, SCAN_JOB_INTERVAL)
  }, [isScanJobActive, isMonitoring, SCAN_JOB_INTERVAL, stopScanJob])

      // Toggle scanning function - job-based approach like Kotlin app
  const toggleScanning = useCallback(async () => {
    try {
      if (isMonitoring) {
        // Stop scanning - stop the scan job completely
        console.log("TOGGLE_SCAN", "Stopping BLE scanning and scan job")

        // Stop the scan job first - this prevents auto-restart
        stopScanJob()

        // Then stop the actual monitoring
        await BleManager.stopMonitoring()
        setIsMonitoring(false)
        setScanStatus("Scanning stopped")

        // Keep devices visible in their current state (no offline marking)
        // Devices remain as they were when scanning stopped
      } else {
        // Start scanning - start fresh with scan job
        console.log("TOGGLE_SCAN", "Starting BLE scanning with scan job")
        setRefreshing(true)
        setScanStatus("Starting fresh scan...")

        // Clear packet delay to ensure immediate device updates
        setIsPacketDelayActive(false)
        if (packetDelayTimeoutRef.current) {
          clearTimeout(packetDelayTimeoutRef.current)
          packetDelayTimeoutRef.current = null
        }

        // Clear stability tracking and RSSI buffers for fresh positioning
        devicePositionStabilityRef.current.clear()
        clearRssiBuffer() // Clear RSSI buffers for fresh start
        lastSortOrderRef.current = []

        try {
          // Clear devices and cache for fresh start
          BleManager.clearDevices()
          setDevices([])

          // Start monitoring
          await BleManager.restartMonitoring()
          setIsMonitoring(true)
          setScanStatus("Scanning for devices...")

          // Start the scan job - this handles periodic maintenance
          startScanJob()

        } catch (error) {
          setScanStatus("Failed to start scanning")
          setIsMonitoring(false)
        } finally {
          setRefreshing(false)
        }
      }
    } catch (error) {
      console.error("TOGGLE_SCAN", "Error toggling scan:", error)
      setScanStatus("Scan toggle failed")
      setRefreshing(false)
    }
  }, [isMonitoring, startScanJob, stopScanJob, clearRssiBuffer])

  // Refresh device list and restart monitoring
  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    setIsRestarting(true)
    setScanStatus("Starting fresh scan...")

    // Stop any existing scan job first
    stopScanJob()

    // Clear stability tracking and RSSI buffers on refresh to allow fresh positioning
    devicePositionStabilityRef.current.clear()
    clearRssiBuffer() // Clear RSSI buffers for fresh averaging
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

      // Start scan job for maintenance
      startScanJob()

    } catch (error) {
      setScanStatus("Fresh scan failed - attempting to restart monitoring...")

      try {
        await BleManager.startMonitoring()
        setIsMonitoring(true)
        setScanStatus("Monitoring restarted after scan failure")
        // Start scan job on successful restart
        startScanJob()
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
  }, [startScanJob, stopScanJob, clearRssiBuffer])

  // Navigate to device details when a device is pressed
  // Pass only minimal data needed for connection - DeviceDetailsScreen will read all device data from GATT
  const handleDevicePress = useCallback(
    (device: IWeighDevice) => {
      // Always allow navigation to visible devices
      console.log("DEVICE_FETCH", "Device clicked - navigating to details", {
        deviceId: device.id,
        deviceName: device.name,
        serialNumber: device.serialNumber,
        scaleType: device.scaleType,
        isConfigured: device.isConfigured,
        weightBroadcastEnabled: device.weightBroadcastEnabled,
        currentGvw: device.gvw,
        currentGcw: device.gcw,
        axleGroupsCount: device.axleGroups?.length || 0,
      })
      navigation.navigate("DeviceDetails", { device })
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

    // Update stability tracking for all devices using averaged RSSI
    currentDevices.forEach((device, deviceId) => {
      const existing = currentStability.get(deviceId)
      const rawRssi = device.rssi || -100
      const averageRssi = getAverageRssi(deviceId, rawRssi) // Use averaged RSSI for stability

      if (!existing) {
        // New device - add to stability tracking
        currentStability.set(deviceId, {
          position: -1, // Will be set after initial sort
          rssi: averageRssi,
          timestamp: now
        })
      } else {
        // Check if averaged RSSI change is significant enough to warrant reordering
        const rssiDifference = Math.abs(averageRssi - existing.rssi)

        if (rssiDifference >= RSSI_CHANGE_THRESHOLD) {
          // Significant RSSI change - update the tracking but only if enough time has passed
          const timeSinceLastChange = now - existing.timestamp
          if (timeSinceLastChange >= POSITION_STABILITY_TIME) {
            if (DEBUG_STICKY_POSITIONING) {
              console.log(`[StickyPos] Device ${deviceId} Avg RSSI change: ${existing.rssi} -> ${averageRssi} (${rssiDifference}dBm), allowing reorder after ${timeSinceLastChange}ms`)
            }
            existing.rssi = averageRssi
            existing.timestamp = now
            existing.position = -1 // Mark for reordering
          } else {
            if (DEBUG_STICKY_POSITIONING) {
              console.log(`[StickyPos] Device ${deviceId} Avg RSSI change: ${existing.rssi} -> ${averageRssi} (${rssiDifference}dBm), but too soon (${timeSinceLastChange}ms < ${POSITION_STABILITY_TIME}ms)`)
            }
          }
        } else {
          // Minor RSSI change - just update the RSSI but keep position stable
          if (DEBUG_STICKY_POSITIONING && rssiDifference > 0) {
            console.log(`[StickyPos] Device ${deviceId} minor Avg RSSI change: ${existing.rssi} -> ${averageRssi} (${rssiDifference}dBm), position stays stable`)
          }
          existing.rssi = averageRssi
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

    // Create initial sorted list based on RSSI (all devices are treated as online)
    const initialSort = [...deviceList].sort((a, b) => {

      // Then by averaged RSSI (higher is better) - but only if both devices need reordering
      const aStability = currentStability.get(a.id || '')
      const bStability = currentStability.get(b.id || '')
      const aRawRssi = a.rssi || -100
      const bRawRssi = b.rssi || -100
      const aRssi = getAverageRssi(a.id || '', aRawRssi) // Use averaged RSSI for sorting
      const bRssi = getAverageRssi(b.id || '', bRawRssi) // Use averaged RSSI for sorting

      // If both devices are marked for reordering, sort by averaged RSSI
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
  }, [DEBUG_STICKY_POSITIONING, RSSI_CHANGE_THRESHOLD, POSITION_STABILITY_TIME, getAverageRssi])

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
    // Create a map of all devices by serial number for quick lookup
    const devicesBySerial = new Map<string, IWeighDevice>()
    devices.forEach(device => {
      if (device.serialNumber) {
        devicesBySerial.set(device.serialNumber, device)
      }
    })

    // Find linked relationships
    const linkedDeviceMap = new Map<string, IWeighDevice[]>() // parent serial -> linked devices
    const linkedSerials = new Set<string>() // track which devices are linked to something

        devices.forEach(device => {
      if (device.linkedDevices && device.linkedDevices.length > 0) {
        const linkedDevices: IWeighDevice[] = []

        device.linkedDevices.forEach(linkedSerial => {
          const linkedDevice = devicesBySerial.get(linkedSerial)
          if (linkedDevice) {
            linkedDevices.push(linkedDevice)
            linkedSerials.add(linkedSerial)
          }
        })

        if (linkedDevices.length > 0) {
          linkedDeviceMap.set(device.serialNumber, linkedDevices)
        }
      }
    })

    return { devicesBySerial, linkedDeviceMap, linkedSerials }
  }, [devices])

  // Filter and sort devices for display
  const filteredAndSortedDevices = useMemo(() => {
    const { linkedSerials } = processedDevicesWithLinkedAssets

    const filtered = devices.filter((device) => {
      if (!device?.id) {
        return false
      }

            const deviceName = device.name?.toLowerCase() || ""
      const deviceSerial = device.serialNumber?.toLowerCase() || ""
      const deviceFriendly = device.friendlyName?.toLowerCase() || ""

      // Filter out devices that are linked to other devices (they'll be shown as linked assets)
      if (linkedSerials.has(device.serialNumber)) {
        return false
      }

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

      const hasProductTypeFilter = filterOptions.iWeigh || filterOptions.iWeighFsk
      const hasFskLinkedVehicles = device.fskLinkedVehicles && device.fskLinkedVehicles.length > 0
      const productTypeMatch =
        !hasProductTypeFilter ||
        (filterOptions.iWeigh && device.deviceType !== "QuickWeigh" && !hasFskLinkedVehicles) ||
        (filterOptions.iWeighFsk && hasFskLinkedVehicles) ||
        // Always show QuickWeigh devices regardless of filter selection
        (device.deviceType === "QuickWeigh")

      return matchesSearch && deviceTypeMatch && configMatch && productTypeMatch
    })

    const sortedDevices = getStableSortedDevices(filtered)

    return sortedDevices.sort((a, b) => {
      const aIsFavorite = favoriteDevices.has(a.id || "")
      const bIsFavorite = favoriteDevices.has(b.id || "")

      // Simply sort by favorites, no online/offline distinction
      if (aIsFavorite && !bIsFavorite) return -1
      if (!aIsFavorite && bIsFavorite) return 1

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
    if (rssi >= -60) return "#41851d"  // GOOD: 0 to -60 dBm (green)
    if (rssi >= -85) return "#d9a322"  // OKAY: -61 to -85 dBm (yellow/orange)
    if (rssi >= -90) return "#FF4444"  // POOR: -86 to -90 dBm (red)
    return "#666666"                   // NONE: -91 to -200 dBm (gray)
  }, [])

  const getQualityColor = useCallback((quality: number) => {
    if (quality === 5) return "#41851d"
    if (quality > 0) return "#d9a322"
    return "#FF0000"
  }, [])

  const getSignalBars = useCallback((rssi: number) => {
    if (rssi >= -60) return [true, true, true, true]   // GOOD: 0 to -60 dBm (4 bars)
    if (rssi >= -75) return [true, true, true, false]  // OKAY: -61 to -85 dBm (3 bars, split range)
    if (rssi >= -85) return [true, true, false, false] // OKAY: -61 to -85 dBm (2 bars, split range)
    if (rssi >= -90) return [true, false, false, false] // POOR: -86 to -90 dBm (1 bar)
    return [false, false, false, false]                // NONE: -91 to -200 dBm (0 bars)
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
        isOnline: true, // Always show devices as online when visible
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
      const scaleType = normalizedDevice.scaleType || "iWeigh"
      const friendlyName = normalizedDevice.friendlyName?.trim()
      const gvw = normalizedDevice.gvw || 0
      const gcw = normalizedDevice.gcw
      const rawRssi = normalizedDevice.rssi || -100
      const rssi = getAverageRssi(normalizedDevice.id, rawRssi) // Use averaged RSSI for display
      const isFavorite = favoriteDevices.has(normalizedDevice.id)
      const hasWeights = hasWeightData(normalizedDevice)
      const showWeightData = hasWeights && normalizedDevice.weightBroadcastEnabled !== false
      const ribbonWidth = isSmallScreen ? 80 : 100
      const showFskRibbon = normalizedDevice.fskLinkedVehicles && normalizedDevice.fskLinkedVehicles.length > 0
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
        ? `iWeigh FSK® TRUCK`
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
            isOnline={true}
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
              <Text style={styles.deviceName}>
                {friendlyName || deviceName}
              </Text>
            </View>
            <View style={styles.deviceHeaderRight}>
              <SignalBars bars={getSignalBars(rssi)} color={getSignalColor(rssi)} />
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
                    let axleName = `Axle ${index + 1}`

                    if (axleGroup.name?.trim()) {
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
              <View style={[styles.statusBadge, styles.unconfiguredBadge]}>
                <Text style={styles.statusBadgeText}>SETUP REQUIRED</Text>
              </View>
            )}
          </View>
        </DeviceCard>


        {(linkedDevices.length > 0 || (normalizedDevice.fskLinkedVehicles && normalizedDevice.fskLinkedVehicles.length > 0)) && (
          <LinkedAssetsCard
            parentDevice={normalizedDevice}
            linkedDevices={linkedDevices}
            onDevicePress={handleDevicePress}
            getSignalBars={getSignalBars}
            getSignalColor={getSignalColor}
            getWeightStatusColor={getWeightStatusColor}
            _getQualityColor={getQualityColor}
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
      getAverageRssi,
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
            {isMonitoring && (
              <ActivityIndicator
                size="large"
                color="#1D4185"
                style={{ marginBottom: 16 }}
              />
            )}
            <Text style={styles.emptyTitle}>
              {isMonitoring ? "Scanning for nearby devices..." : "No devices found"}
            </Text>
            <Text style={styles.emptySubtext}>
              {searchQuery
                ? "Try adjusting your search"
                : isMonitoring
                  ? "iWeigh devices will appear here automatically"
                  : "Tap the scan button to start searching"}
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
            active={!filterOptions.iWeigh && !filterOptions.iWeighFsk}
            label="ALL"
            onPress={() => setFilterOptions((prev) => ({ ...prev, iWeigh: false, iWeighFsk: false }))}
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
          <TouchableOpacity style={styles.filterCloseButton} onPress={() => setShowFilterModal(false)}>
            <Text style={styles.filterCloseText}>Done</Text>
          </TouchableOpacity>
        </BottomSheet>
      )}

      {/* Loading bar positioned absolutely at the bottom when scanning */}
      {isMonitoring && (
        <View style={[
          styles.loadingBarContainer,
          {
            bottom: Math.max(0, insets.bottom),
          },
        ]}>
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

      <TouchableOpacity
        style={[
          styles.floatingButton,
          isMonitoring ? styles.floatingButtonScanning : styles.floatingButtonIdle,
          {
            bottom: Math.max(20, insets.bottom + 20),
          },
        ]}
        onPress={toggleScanning}
        disabled={refreshing}
      >
        {refreshing ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : isMonitoring ? (
          <Text style={[styles.floatingButtonText, styles.floatingButtonIcon]}>✕</Text>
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

