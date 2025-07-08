"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Switch,
  ActivityIndicator,
} from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import type { IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/LinkedVehiclesStyle"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"

type LinkedVehiclesScreenRouteProp = RouteProp<RootStackParamList, "LinkedVehicles">
type LinkedVehiclesNavigationProp = StackNavigationProp<RootStackParamList, "LinkedVehicles">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

interface LinkedVehicle {
  serialNumber: string
  slot: number
  isConnected: boolean
  device?: IWeighDevice
}

const LinkedVehiclesScreen = () => {
  const route = useRoute<LinkedVehiclesScreenRouteProp>()
  const navigation = useNavigation<LinkedVehiclesNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)
  const isLoadingRef = useRef(false)
  const monitoringIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const lastLinkedVehiclesCheckRef = useRef<string>("")

  const [device, setDevice] = useState<IWeighDevice>(initialDevice)
  const [linkedVehicles, setLinkedVehicles] = useState<LinkedVehicle[]>([])
  const [nearbyTrailers, setNearbyTrailers] = useState<IWeighDevice[]>([])
  const [autoLinkingEnabled, setAutoLinkingEnabled] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [isLoading, setIsLoading] = useState(true)
  const [isLinking, setIsLinking] = useState(false)
  const [isUnlinking, setIsUnlinking] = useState(false)

  // LinkedVehiclesScreen: Manage and display linked trailers for a device
  // Imports and setup

  // Helper to filter nearby trailers not already linked
  const filterNearbyTrailers = useCallback((discoveredDevices: IWeighDevice[], linkedSerialNumbers: string[]) => {
    const trailers = discoveredDevices.filter(
      (d) => d.scaleType === "trailer" && d.isOnline !== false && !linkedSerialNumbers.includes(d.serialNumber),
    )
    // Sort by signal strength (RSSI)
    trailers.sort((a, b) => (b.rssi || -100) - (a.rssi || -100))
    return trailers
  }, [])

  // Start and stop continuous monitoring of linked vehicles
  const startContinuousMonitoring = useCallback(() => {
    if (monitoringIntervalRef.current) {
      clearInterval(monitoringIntervalRef.current)
    }
    monitoringIntervalRef.current = setInterval(async () => {
      if (!isMountedRef.current || connectionState !== "connected" || isLoadingRef.current) {
        return
      }
      try {
        // Check linked vehicles periodically (every 10 seconds)
        const currentLinkedVehicles = await loadLinkedVehiclesQuiet()
        // Update nearby trailers from discovered devices
        const discoveredDevices = BleManager.getDiscoveredDevices()
        const linkedSerialNumbers = currentLinkedVehicles.map((lv) => lv.serialNumber)
        const filtered = filterNearbyTrailers(discoveredDevices, linkedSerialNumbers)
        if (isMountedRef.current) {
          setNearbyTrailers(filtered)
        }
      } catch (error) {
        console.warn("Continuous monitoring error:", error)
      }
    }, 10000)
  }, [connectionState, filterNearbyTrailers])

  const stopContinuousMonitoring = useCallback(() => {
    if (monitoringIntervalRef.current) {
      clearInterval(monitoringIntervalRef.current)
      monitoringIntervalRef.current = null
    }
  }, [])

  // Handle global BLE device updates and update UI
  // Global device update handler - stable reference
  const handleGlobalDeviceUpdate = useCallback(
    (devices: IWeighDevice[]) => {
      if (connectionState !== "connected") return
      setLinkedVehicles((currentLinkedVehicles) => {
        const linkedSerialNumbers = currentLinkedVehicles.map((lv) => lv.serialNumber)
        const filtered = filterNearbyTrailers(devices, linkedSerialNumbers)
        setNearbyTrailers(filtered)
        // Also update connection status of linked vehicles
        const updatedLinkedVehicles = currentLinkedVehicles.map((lv) => {
          const discoveredDevice = devices.find((d) => d.serialNumber === lv.serialNumber)
          return {
            ...lv,
            isConnected: discoveredDevice?.isOnline !== false,
            device: discoveredDevice || lv.device,
          }
        })
        return updatedLinkedVehicles
      })
    },
    [filterNearbyTrailers, connectionState],
  )

  // Register/unregister for BLE updates and load data on focus
  // Focus effect to register for device updates and load data
  useFocusEffect(
    useCallback(() => {
      if (isLoadingRef.current) {
        return
      }
      BleManager.registerDeviceUpdateCallback(device.id, handleDeviceUpdate)
      BleManager.registerGlobalUpdateCallback(handleGlobalDeviceUpdate)
      loadLinkedVehiclesData()
      return () => {
        BleManager.unregisterDeviceUpdateCallback(device.id)
        BleManager.unregisterGlobalUpdateCallback(handleGlobalDeviceUpdate)
        stopContinuousMonitoring()
      }
    }, [device.id, device.name, handleGlobalDeviceUpdate, stopContinuousMonitoring]),
  )

  // Clean up on unmount
  useEffect(() => {
    return () => {
      isMountedRef.current = false
      stopContinuousMonitoring()
      if (device?.id) {
        BleManager.cancelDeviceOperations(device.id)
        BleManager.disconnect(device.id).catch((error) => {
          console.warn("Failed to disconnect during LinkedVehiclesScreen cleanup:", error)
        })
      }
    }
  }, [device.id, stopContinuousMonitoring])

  // Update device state when BLE device changes
  const handleDeviceUpdate = useCallback((updatedDevice: IWeighDevice) => {
    setDevice(updatedDevice)
  }, [])

  // Load linked vehicles and nearby trailers
  const loadLinkedVehiclesData = async () => {
    if (isLoadingRef.current) {
      return
    }
    isLoadingRef.current = true
    setIsLoading(true)
    setConnectionState("connecting")
    setConnectionProgress("Connecting to device...")

    try {
      await BleManager.connect(device.id, (message, attempt) => {
        if (isMountedRef.current) {
          setConnectionProgress(`${message}`)
        }
      })
      if (!isMountedRef.current) return
      setConnectionState("connected")
      setConnectionProgress("Connected successfully")
      setConnectionProgress("Loading linked vehicles...")
      const linkedVehiclesData = await loadLinkedVehicles()
      if (!isMountedRef.current) return
      setConnectionProgress("Scanning for nearby trailers...")
      await loadNearbyTrailers(linkedVehiclesData)
      if (!isMountedRef.current) return
      setConnectionProgress("Linked vehicles loaded successfully")
      startContinuousMonitoring()
    } catch (error) {
      if (isMountedRef.current) {
        setConnectionState("failed")
        setConnectionProgress("Connection failed")
        Alert.alert("Connection Error", "Failed to connect to device. Please try again.")
      }
    } finally {
      isLoadingRef.current = false
      if (isMountedRef.current) {
        setIsLoading(false)
      }
    }
  }

  const loadLinkedVehicles = async (): Promise<LinkedVehicle[]> => {
    try {
      const linked: LinkedVehicle[] = []
      // Only check first slot for single trailer pairing (was up to 5, now limited to 1 for UI simplicity)
      for (let slot = 1; slot <= 1; slot++) {
        const serialNumber = await BleManager.readLinkedVehicle(device.id, slot)
        if (serialNumber && serialNumber !== "00000000") {
          const discoveredDevices = BleManager.getDiscoveredDevices()
          const linkedDevice = discoveredDevices.find((d) => d.serialNumber === serialNumber)
          linked.push({
            serialNumber,
            slot,
            isConnected: linkedDevice?.isOnline !== false,
            device: linkedDevice,
          })
        }
      }
      if (isMountedRef.current) {
        setLinkedVehicles(linked)
      }
      return linked
    } catch (error) {
      throw error
    }
  }

  // Quietly load linked vehicles for background monitoring
  const loadLinkedVehiclesQuiet = async (): Promise<LinkedVehicle[]> => {
    try {
      const linked: LinkedVehicle[] = []
      for (let slot = 1; slot <= 1; slot++) {
        const serialNumber = await BleManager.readLinkedVehicle(device.id, slot)
        if (serialNumber && serialNumber !== "00000000") {
          const discoveredDevices = BleManager.getDiscoveredDevices()
          const linkedDevice = discoveredDevices.find((d) => d.serialNumber === serialNumber)
          linked.push({
            serialNumber,
            slot,
            isConnected: linkedDevice?.isOnline !== false,
            device: linkedDevice,
          })
        }
      }
      const currentLinkedString = JSON.stringify(
        linkedVehicles.map((lv) => ({ serialNumber: lv.serialNumber, isConnected: lv.isConnected })),
      )
      const newLinkedString = JSON.stringify(
        linked.map((lv) => ({ serialNumber: lv.serialNumber, isConnected: lv.isConnected })),
      )
      if (currentLinkedString !== newLinkedString && isMountedRef.current) {
        setLinkedVehicles(linked)
      }
      return linked
    } catch (error) {
      return linkedVehicles
    }
  }

  // Load nearby trailers for display
  const loadNearbyTrailers = async (currentLinkedVehicles?: LinkedVehicle[]) => {
    try {
      const discoveredDevices = BleManager.getDiscoveredDevices()
      const linkedVehiclesToUse = currentLinkedVehicles || linkedVehicles
      const linkedSerialNumbers = linkedVehiclesToUse.map((lv) => lv.serialNumber)
      const filtered = filterNearbyTrailers(discoveredDevices, linkedSerialNumbers)
      if (isMountedRef.current) {
        setNearbyTrailers(filtered)
      }
    } catch (error) {
      throw error
    }
  }

  const onRefresh = async () => {
    if (refreshing || isLoadingRef.current) return
    setRefreshing(true)
    try {
      stopContinuousMonitoring()
      await loadLinkedVehiclesData()
    } catch (error) {
      if (isMountedRef.current) {
        Alert.alert("Refresh Error", "Failed to refresh linked vehicles data")
      }
    } finally {
      if (isMountedRef.current) {
        setRefreshing(false)
      }
    }
  }

  // Link a trailer to the device
  const handleLinkTrailer = async (trailer: IWeighDevice) => {
    if (connectionState !== "connected") {
      Alert.alert("Error", "Device not connected. Please reconnect and try again.")
      return
    }
    Alert.alert(
      "Link Trailer",
      `Link trailer "${trailer.name}" (S/N: ${trailer.serialNumber})?\n\nThis will replace any currently linked trailer.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Link",
          onPress: async () => {
            setIsLinking(true)
            stopContinuousMonitoring()
            try {
              // First, unlink any existing trailer (slot 1)
              if (linkedVehicles.length > 0) {
                await BleManager.unlinkVehicle(device.id, 1, (message, attempt) => {})
              }
              // Link the new trailer to slot 1
              await BleManager.linkVehicle(device.id, 1, trailer.serialNumber, (message, attempt) => {})
              const updatedLinkedVehicles = await loadLinkedVehicles()
              await loadNearbyTrailers(updatedLinkedVehicles)
              if (isMountedRef.current) {
                Alert.alert("Success", `Trailer "${trailer.name}" has been linked successfully.`)
                startContinuousMonitoring()
              }
            } catch (error) {
              if (isMountedRef.current) {
                Alert.alert(
                  "Link Failed",
                  `Failed to link trailer: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
                  [
                    { text: "Cancel", style: "cancel", onPress: () => startContinuousMonitoring() },
                    { text: "Retry", onPress: () => handleLinkTrailer(trailer) },
                  ],
                )
              }
            } finally {
              if (isMountedRef.current) {
                setIsLinking(false)
              }
            }
          },
        },
      ],
    )
  }

  // Unlink a trailer from the device
  const handleUnlinkTrailer = async (linkedVehicle: LinkedVehicle) => {
    if (connectionState !== "connected") {
      Alert.alert("Error", "Device not connected. Please reconnect and try again.")
      return
    }
    Alert.alert("Unlink Trailer", `Unlink trailer with serial number ${linkedVehicle.serialNumber}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unlink",
        style: "destructive",
        onPress: async () => {
          setIsUnlinking(true)
          stopContinuousMonitoring()
          try {
            await BleManager.unlinkVehicle(device.id, linkedVehicle.slot, (message, attempt) => {})
            const updatedLinkedVehicles = await loadLinkedVehicles()
            await loadNearbyTrailers(updatedLinkedVehicles)
            if (isMountedRef.current) {
              Alert.alert("Success", "Trailer has been unlinked successfully.")
              startContinuousMonitoring()
            }
          } catch (error) {
            if (isMountedRef.current) {
              Alert.alert(
                "Unlink Failed",
                `Failed to unlink trailer: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
                [
                  { text: "Cancel", style: "cancel", onPress: () => startContinuousMonitoring() },
                  { text: "Retry", onPress: () => handleUnlinkTrailer(linkedVehicle) },
                ],
              )
            }
          } finally {
            if (isMountedRef.current) {
              setIsUnlinking(false)
            }
          }
        },
      },
    ])
  }

  // Retry connection if failed
  const handleRetryConnection = () => {
    if (!isLoadingRef.current) {
      loadLinkedVehiclesData()
    }
  }

  // Get color and bars for signal strength
  const getSignalColor = (rssi: number) => {
    if (rssi > -50) return "#41851d"
    if (rssi > -70) return "#d9a322"
    return "#FF0000"
  }

  const getSignalBars = (rssi: number) => {
    if (rssi > -50) return [true, true, true, true]
    if (rssi > -60) return [true, true, true, false]
    if (rssi > -70) return [true, true, false, false]
    if (rssi > -80) return [true, false, false, false]
    return [false, false, false, false]
  }

  const isOnline = device.isOnline !== false

  if (isLoading) {
    return (
      <LoadingScreen
        loadingText="Loading linked vehicles..."
        subtext={connectionProgress}
        containerStyle={styles.loadingContainer}
        textStyle={styles.loadingText}
        subtextStyle={styles.loadingSubtext}
        indicatorColor="#1D4185"
      />
    )
  }

  // Render loading, main content, or retry UI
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
      {/* Connection Status Card */}
      <StatusCard
        connectionState={connectionState}
        deviceName={device.name}
        deviceSerial={device.serialNumber}
        connectionProgress={connectionProgress}
        styles={styles}
      />

      {connectionState === "connected" && (
        <>
          {/* Auto Linking Section */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Auto Linking</Text>
            <View style={styles.autoLinkCard}>
              <View style={styles.autoLinkContent}>
                <View style={styles.autoLinkInfo}>
                  <Text style={styles.autoLinkTitle}>Automatic Trailer Linking</Text>
                  <Text style={styles.autoLinkDescription}>Automatically connect to nearby trailers when in range</Text>
                </View>
                <Switch
                  value={autoLinkingEnabled}
                  onValueChange={setAutoLinkingEnabled}
                  trackColor={{ false: "#E5E7EB", true: "#1D4185" }}
                  thumbColor={autoLinkingEnabled ? "#FFFFFF" : "#9CA3AF"}
                />
              </View>
              {autoLinkingEnabled && (
                <View style={styles.autoLinkNote}>
                  <Text style={styles.autoLinkNoteText}>
                    Note: Auto-linking is currently not implemented in firmware
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* Currently Linked Vehicles */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Currently Linked</Text>
              <Text style={styles.sectionCount}>({linkedVehicles.length}/1)</Text>
            </View>
            {linkedVehicles.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No Linked Trailers</Text>
                <Text style={styles.emptyDescription}>Select a nearby trailer below to establish a connection</Text>
              </View>
            ) : (
              <View style={styles.linkedVehiclesContainer}>
                {linkedVehicles.map((linkedVehicle, index) => (
                  <View key={`linked-${index}`} style={styles.linkedVehicleCard}>
                    <View style={styles.linkedVehicleHeader}>
                      <View style={styles.linkedVehicleInfo}>
                        <Text style={styles.linkedVehicleName}>
                          {linkedVehicle.device?.name || `Trailer ${linkedVehicle.serialNumber}`}
                        </Text>
                        <Text style={styles.linkedVehicleSerial}>S/N: {linkedVehicle.serialNumber}</Text>
                      </View>
                      <View style={styles.linkedVehicleActions}>
                        <View
                          style={[
                            styles.statusBadge,
                            linkedVehicle.isConnected ? styles.statusOnline : styles.statusOffline,
                          ]}
                        >
                          <Text
                            style={[styles.statusText, { color: linkedVehicle.isConnected ? "#FFFFFF" : "#FFFFFF" }]}
                          >
                            {linkedVehicle.isConnected ? "ONLINE" : "OFFLINE"}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={[styles.unlinkButton, isUnlinking && styles.unlinkButtonDisabled]}
                          onPress={() => handleUnlinkTrailer(linkedVehicle)}
                          disabled={isUnlinking}
                        >
                          {isUnlinking ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.unlinkButtonText}>UNLINK</Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                    {linkedVehicle.device && (
                      <View style={styles.linkedVehicleDetails}>
                        <Text style={styles.linkedVehicleType}>{linkedVehicle.device.scaleType.toUpperCase()}</Text>
                        {linkedVehicle.device.gvw > 0 && (
                          <Text style={styles.linkedVehicleWeight}>
                            Weight: {linkedVehicle.device.gvw.toLocaleString()} kg
                          </Text>
                        )}
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Nearby Trailers */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Nearby Trailers</Text>
              <Text style={styles.sectionCount}>({nearbyTrailers.length})</Text>
            </View>
            {nearbyTrailers.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No Nearby Trailers</Text>
                <Text style={styles.emptyDescription}>
                  {linkedVehicles.length > 0
                    ? "All available trailers are already linked or no other trailers are in range"
                    : "Make sure trailer devices are powered on and within range"}
                </Text>
              </View>
            ) : (
              <View style={styles.nearbyTrailersContainer}>
                {nearbyTrailers.map((trailer, index) => (
                  <TouchableOpacity
                    key={`nearby-${trailer.id}`}
                    style={[styles.nearbyTrailerCard, isLinking && styles.nearbyTrailerCardDisabled]}
                    onPress={() => handleLinkTrailer(trailer)}
                    disabled={isLinking}
                  >
                    <View style={styles.nearbyTrailerHeader}>
                      <View style={styles.nearbyTrailerInfo}>
                        <Text style={styles.nearbyTrailerName}>{trailer.name}</Text>
                        <Text style={styles.nearbyTrailerSerial}>S/N: {trailer.serialNumber}</Text>
                        <Text style={styles.nearbyTrailerType}>{trailer.scaleType.toUpperCase()}</Text>
                      </View>
                      <View style={styles.nearbyTrailerActions}>
                        <View style={styles.signalBars}>
                          {getSignalBars(trailer.rssi || -100).map((active, barIndex) => (
                            <View
                              key={barIndex}
                              style={[
                                styles.signalBar,
                                { height: (barIndex + 1) * 2 + 3 },
                                active && { backgroundColor: getSignalColor(trailer.rssi || -100) },
                              ]}
                            />
                          ))}
                        </View>
                        <View style={[styles.linkButton, isLinking && styles.linkButtonDisabled]}>
                          {isLinking ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.linkButtonText}>LINK</Text>
                          )}
                        </View>
                      </View>
                    </View>
                    {trailer.gvw > 0 && (
                      <View style={styles.nearbyTrailerDetails}>
                        <Text style={styles.nearbyTrailerWeight}>
                          Current Weight: {trailer.gvw.toLocaleString()} kg
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </>
      )}

      {connectionState === "failed" && (
        <View style={styles.retrySection}>
          <TouchableOpacity style={styles.retryButton} onPress={handleRetryConnection}>
            <Text style={styles.retryButtonText}>Retry Connection</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  )
}

export default LinkedVehiclesScreen