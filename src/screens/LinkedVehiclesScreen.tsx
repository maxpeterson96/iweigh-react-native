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
import AuthenticationService from "../services/AuthenticationService"
import { LinkedVehicle, ConnectionState } from "../types/ScreenInterfaces"
import type { IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/LinkedVehiclesStyle"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"
import LinkedVehicleCard from "../components/LinkedVehicleCard"
import NearbyTrailerCard from "../components/NearbyTrailerCard"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import { useWeightFormatter } from "../hooks/useWeightFormatter"

type LinkedVehiclesScreenRouteProp = RouteProp<RootStackParamList, "LinkedVehicles">
type LinkedVehiclesNavigationProp = StackNavigationProp<RootStackParamList, "LinkedVehicles">

const LinkedVehiclesScreen = () => {
  const route = useRoute<LinkedVehiclesScreenRouteProp>()
  const navigation = useNavigation<LinkedVehiclesNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)
  const isLoadingRef = useRef(false)
  const lastLinkedVehiclesCheckRef = useRef<string>("")

  // Use shared device connection (not as owner - DeviceDetailsScreen owns it)
  const {
    device,
    isConnected,
    connect,
    disconnect,
    isConnecting,
    error: connectionError,
  } = useDeviceConnection(initialDevice, {
    isOwner: false,
    autoConnect: false,
    autoDisconnect: false,
  })

  // Use the connected device or fallback to initial device
  const activeDevice = device || initialDevice
  const [linkedVehicles, setLinkedVehicles] = useState<LinkedVehicle[]>([])
  const [nearbyTrailers, setNearbyTrailers] = useState<IWeighDevice[]>([])
  const [autoLinkingEnabled, setAutoLinkingEnabled] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [isLoading, setIsLoading] = useState(true)
  const [isLinking, setIsLinking] = useState(false)
  const [isUnlinking, setIsUnlinking] = useState(false)

  // Permissions using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Weight formatting hook
  const { formatWeight } = useWeightFormatter()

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

  // Update nearby trailers from discovered devices
  const updateNearbyTrailers = useCallback(() => {
    try {
      const discoveredDevices = BleManager.getDiscoveredDevices()
      const linkedSerialNumbers = linkedVehicles.map((lv) => lv.serialNumber)
      const filtered = filterNearbyTrailers(discoveredDevices, linkedSerialNumbers)
      if (isMountedRef.current) {
        setNearbyTrailers(filtered)
      }
    } catch (error) {
      console.warn("Error updating nearby trailers:", error)
    }
  }, [linkedVehicles, filterNearbyTrailers])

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
      BleManager.registerGlobalUpdateCallback(handleGlobalDeviceUpdate)
      loadLinkedVehiclesData()
      return () => {
        BleManager.unregisterGlobalUpdateCallback(handleGlobalDeviceUpdate)
      }
    }, [activeDevice.id, activeDevice.name, handleGlobalDeviceUpdate]),
  )

  // Clean up on unmount
  useEffect(() => {
    return () => {
      isMountedRef.current = false
      if (activeDevice?.id) {
        console.log(`LinkedVehiclesScreen unmounting, cancelling operations for device: ${activeDevice.name}`)
        BleManager.cancelDeviceOperations(activeDevice.id)
      }
    }
  }, [activeDevice?.id])

  // Load linked vehicles and nearby trailers
  const loadLinkedVehiclesData = async () => {
    if (isLoadingRef.current) {
      return
    }
    isLoadingRef.current = true
    setIsLoading(true)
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
        throw new Error("Device connection not available. Please ensure device is connected from Device Details screen.")
      }

      if (!isMountedRef.current) return
      setConnectionState("connected")
      setConnectionProgress("Connection ready")
      setConnectionProgress("Loading linked vehicles...")
      const linkedVehiclesData = await loadLinkedVehicles()
      if (!isMountedRef.current) return
      setConnectionProgress("Scanning for nearby trailers...")
      await loadNearbyTrailers(linkedVehiclesData)
      if (!isMountedRef.current) return
      setConnectionProgress("Linked vehicles loaded successfully")
      // Update nearby trailers on initial load
      updateNearbyTrailers()
    } catch (error) {
      if (isMountedRef.current) {
        setConnectionState("failed")
        setConnectionProgress("Connection failed")
        const errorMessage = error instanceof Error ? error.message : "Unknown error"
        const isTimeoutError = errorMessage.includes("Device connection not available")

        Alert.alert(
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
              onPress: () => loadLinkedVehiclesData()
            }
          ]
        )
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
        const serialNumber = await BleManager.readLinkedVehicle(activeDevice.id, slot, (message, attempt) => {
          if (isMountedRef.current) {
            setConnectionProgress(message)
          }
        })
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
        const serialNumber = await BleManager.readLinkedVehicle(activeDevice.id, slot)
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
            try {
              // First, unlink any existing trailer (slot 1)
              if (linkedVehicles.length > 0) {
                await BleManager.unlinkVehicle(activeDevice.id, 1, (message, attempt) => {
                  if (isMountedRef.current) {
                    setConnectionProgress(message)
                  }
                })
              }
              // Link the new trailer to slot 1
              await BleManager.linkVehicle(activeDevice.id, 1, trailer.serialNumber, (message, attempt) => {
                if (isMountedRef.current) {
                  setConnectionProgress(message)
                }
              })
              const updatedLinkedVehicles = await loadLinkedVehicles()
              await loadNearbyTrailers(updatedLinkedVehicles)
              if (isMountedRef.current) {
                Alert.alert("Success", `Trailer "${trailer.name}" has been linked successfully.`)
                // Update nearby trailers after linking
                updateNearbyTrailers()
              }
            } catch (error) {
              if (isMountedRef.current) {
                Alert.alert(
                  "Link Failed",
                  `Failed to link trailer: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
                  [
                    { text: "Cancel", style: "cancel" },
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
          try {
            await BleManager.unlinkVehicle(activeDevice.id, linkedVehicle.slot, (message, attempt) => {
              if (isMountedRef.current) {
                setConnectionProgress(message)
              }
            })
            const updatedLinkedVehicles = await loadLinkedVehicles()
            await loadNearbyTrailers(updatedLinkedVehicles)
            if (isMountedRef.current) {
              Alert.alert("Success", "Trailer has been unlinked successfully.")
              // Update nearby trailers after unlinking
              updateNearbyTrailers()
            }
          } catch (error) {
            if (isMountedRef.current) {
              Alert.alert(
                "Unlink Failed",
                `Failed to unlink trailer: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
                [
                  { text: "Cancel", style: "cancel" },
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

  // Get color and bars for signal strength - match Kotlin app IWSignalQuality ranges exactly
  const getSignalColor = (rssi: number) => {
    if (rssi >= -60) return "#41851d"  // GOOD: 0 to -60 dBm (green)
    if (rssi >= -85) return "#d9a322"  // OKAY: -61 to -85 dBm (yellow/orange)
    if (rssi >= -90) return "#FF4444"  // POOR: -86 to -90 dBm (red)
    return "#666666"                   // NONE: -91 to -200 dBm (gray)
  }

  const getSignalBars = (rssi: number) => {
    if (rssi >= -60) return [true, true, true, true]   // GOOD: 0 to -60 dBm (4 bars)
    if (rssi >= -75) return [true, true, true, false]  // OKAY: -61 to -85 dBm (3 bars, split range)
    if (rssi >= -85) return [true, true, false, false] // OKAY: -61 to -85 dBm (2 bars, split range)
    if (rssi >= -90) return [true, false, false, false] // POOR: -86 to -90 dBm (1 bar)
    return [false, false, false, false]                // NONE: -91 to -200 dBm (0 bars)
  }

  const isOnline = activeDevice.isOnline !== false

  useEffect(() => {
    // Check permissions and redirect if no read access
    if (!permissionsLoading && !permissions.linkedAssetsRead) {
      Alert.alert(
        "Permission Denied",
        getPermissionErrorMessage("linkedAssetsRead"),
        [
          {
            text: "OK",
            onPress: () => navigation.goBack(),
          },
        ],
        { cancelable: false }
      )
    }
  }, [permissions.linkedAssetsRead, permissionsLoading])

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
        deviceName={activeDevice.name}
        deviceSerial={activeDevice.serialNumber}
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
                  <LinkedVehicleCard
                    key={`linked-${index}`}
                    linkedVehicle={linkedVehicle}
                    isUnlinking={isUnlinking}
                    onUnlink={() => handleUnlinkTrailer(linkedVehicle)}
                    formatWeight={formatWeight}
                    styles={styles}
                  />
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
                  <NearbyTrailerCard
                    key={`nearby-${trailer.id}`}
                    trailer={trailer}
                    isLinking={isLinking}
                    onLink={() => handleLinkTrailer(trailer)}
                    getSignalBars={getSignalBars}
                    getSignalColor={getSignalColor}
                    formatWeight={formatWeight}
                    styles={styles}
                  />
                ))}
              </View>
            )}
          </View>
        </>
      )}

    </ScrollView>
  )
}

export default LinkedVehiclesScreen