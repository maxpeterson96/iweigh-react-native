"use client"
import { useState, useEffect, useCallback } from "react"
import { View, Text, ScrollView, Alert, RefreshControl, TouchableOpacity, Modal } from "react-native"
import { useRoute, useFocusEffect, useNavigation } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import type { DeviceDetails, IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/DeviceDetailsStyle"

type DeviceDetailsScreenRouteProp = RouteProp<RootStackParamList, "DeviceDetails">
type DeviceDetailsNavigationProp = StackNavigationProp<RootStackParamList, "DeviceDetails">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const DeviceDetailsScreen = () => {
  const route = useRoute<DeviceDetailsScreenRouteProp>()
  const navigation = useNavigation<DeviceDetailsNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params

  const [device, setDevice] = useState<IWeighDevice>(initialDevice)
  const [deviceDetails, setDeviceDetails] = useState<DeviceDetails | null>(null)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [refreshing, setRefreshing] = useState(false)
  const [backgroundConnectionAttempted, setBackgroundConnectionAttempted] = useState(false)
  const [lastWeightUpdate, setLastWeightUpdate] = useState<Date>(new Date())
  const [showDropdownMenu, setShowDropdownMenu] = useState(false)

  // Focus effect to start/stop real-time monitoring for this specific device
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
    // Check if we need additional data that requires connection
    const needsConnection = shouldAttemptConnection()

    if (needsConnection && !backgroundConnectionAttempted) {
      attemptBackgroundConnection()
    }

    // Cleanup function to disconnect when component unmounts
    return () => {
      if (device?.id) {
        console.log(`DeviceDetailsScreen unmounting, disconnecting from device: ${device.name}`)
        BleManager.cancelDeviceOperations(device.id)
      }
    }
  }, [])

  const handleDeviceUpdate = useCallback((updatedDevice: IWeighDevice) => {
    console.log(`Real-time weight update for ${updatedDevice.name}: GVW=${updatedDevice.gvw}kg`)
    setDevice(updatedDevice)
    setLastWeightUpdate(new Date())
  }, [])

  const shouldAttemptConnection = (): boolean => {
    // Only attempt connection if we're missing critical data that's not in extended broadcast
    const hasBasicData = device.gvw > 0 || (device.axleGroups && device.axleGroups.length > 0)
    return !hasBasicData
  }

  const attemptBackgroundConnection = async () => {
    setBackgroundConnectionAttempted(true)
    setConnectionState("connecting")

    try {
      console.log(`Attempting background connection to ${device.name}...`)

      await BleManager.connect(device.id)
      setConnectionState("connected")

      console.log(`Successfully connected to ${device.name}`)

      const details = await BleManager.readDeviceDetails(device.id)
      setDeviceDetails(details)
    } catch (error) {
      console.error("Background connection error:", error)
      setConnectionState("failed")
      console.log("Background connection failed, showing real-time broadcast data only")
    }
  }

  const onRefresh = async () => {
    setRefreshing(true)
    try {
      if (connectionState === "connected") {
        const details = await BleManager.readDeviceDetails(device.id)
        setDeviceDetails(details)
      } else {
        await attemptBackgroundConnection()
      }
    } catch (error) {
      console.error("Refresh error:", error)
      Alert.alert("Refresh Error", "Failed to refresh device data")
    } finally {
      setRefreshing(false)
    }
  }

  // Determine data sources - prefer connected data over broadcast data
  const displayName = device.name || "Unknown"
  const displayGvw = deviceDetails?.gvw ?? device.gvw
  const displayGcw = deviceDetails?.gcw ?? device.gcw
  const displayAxleGroups = deviceDetails?.axleGroups?.length ? deviceDetails.axleGroups : device.axleGroups

  const getWeightStatusColor = (weight: number) => {
    if (weight === 0) return "#6A7283"
    if (weight > 0) return "#1D4185"
    return "#FF4444"
  }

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

  const handleConfigureSensors = () => {
    setShowDropdownMenu(false)
    navigation.navigate("SensorSetup", { device })
  }

  const handleSetupDevice = () => {
    navigation.navigate("SensorSetup", { device })
  }

  const handleCalibrate = () => {
    setShowDropdownMenu(false)
    navigation.navigate("Calibration", { device })
  }

  const handleDeviceSettings = () => {
    setShowDropdownMenu(false)
    navigation.navigate("Settings", { device })
  }

  const handleSystemInfo = () => {
    setShowDropdownMenu(false)
    navigation.navigate("SystemInfo", { device })
  }

  const handleLinkedVehicles = () => {
    setShowDropdownMenu(false)
    navigation.navigate("LinkedVehicles", { device })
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
      {/* Warning Card for Unconfigured Device */}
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

      {/* Main Device Card */}
      <View style={[styles.deviceCard, !isOnline && styles.deviceCardOffline]}>
        {/* Device Header */}
        <View style={styles.deviceHeader}>
          <View style={styles.deviceTitleRow}>
            <View style={styles.deviceNameContainer}>
              <Text style={[styles.deviceName, !isOnline && styles.deviceNameOffline]}>{displayName}</Text>
              {/* Signal bars next to device name */}
              <View style={styles.signalBars}>
                {getSignalBars(device.rssi).map((active, index) => (
                  <View
                    key={index}
                    style={[
                      styles.signalBar,
                      { height: (index + 1) * 2 + 3 },
                      active && { backgroundColor: isOnline ? getSignalColor(device.rssi) : "#6A7283" },
                    ]}
                  />
                ))}
              </View>
            </View>
            <View style={styles.deviceTitleActions}>
              {isOnline ? (
                <View style={styles.onlineIndicator}>
                  <Text style={styles.onlineText}>ONLINE</Text>
                </View>
              ) : (
                <View style={styles.offlineIndicator}>
                  <Text style={styles.offlineText}>OFFLINE</Text>
                </View>
              )}
              <View
                style={[
                  styles.statusBadge,
                  device.isConfigured ? styles.configuredBadge : styles.unconfiguredBadge,
                  !isOnline && styles.statusBadgeOffline,
                ]}
              >
                <Text style={styles.statusBadgeText}>{device.isConfigured ? "CONFIGURED" : "SETUP REQUIRED"}</Text>
              </View>
              <TouchableOpacity style={styles.menuButton} onPress={() => setShowDropdownMenu(true)}>
                <View style={styles.menuButtonContainer}>
                  <Text style={styles.menuDots}>⋮</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.deviceMetaRow}>
            <View style={styles.deviceMetaColumn}>
              <Text style={[styles.deviceSerial, !isOnline && styles.deviceSerialOffline]}>
                S/N: {device.serialNumber}
              </Text>
              <Text style={[styles.deviceType, !isOnline && styles.deviceTypeOffline]}>
                {device.scaleType.toUpperCase()}
              </Text>
            </View>
          </View>
        </View>

        {/* Weight Data Section */}
        {isOnline && (displayGvw !== undefined || displayGcw !== undefined) && (
          <View style={styles.weightSection}>
            <View style={styles.weightHeader}>
              <Text style={styles.weightSectionTitle}>
                {device.weightBroadcastEnabled === false ? "Weight Data (Broadcast Disabled)" : "Weight Data"}
              </Text>
            </View>

            {/* Primary Weight Display - GVW and GCW prominently displayed */}
            <View style={styles.primaryWeightContainer}>
              {/* GVW - Always show if available */}
              {displayGvw !== undefined && (
                <View style={styles.primaryWeightCard}>
                  <View style={styles.primaryWeightHeader}>
                    <Text style={styles.primaryWeightLabel}>GVW</Text>
                    <Text style={styles.primaryWeightSubLabel}>Gross Vehicle Weight</Text>
                  </View>
                  <View style={styles.primaryWeightValueContainer}>
                    <Text style={[styles.primaryWeightValue, { color: getWeightStatusColor(displayGvw) }]}>
                      {displayGvw.toLocaleString()}
                    </Text>
                    <Text style={styles.primaryWeightUnit}>kg</Text>
                  </View>
                </View>
              )}

              {/* GCW - Always show if available */}
              {displayGcw !== undefined && displayGcw !== null && (
                <View style={styles.primaryWeightCard}>
                  <View style={styles.primaryWeightHeader}>
                    <Text style={styles.primaryWeightLabel}>GCW</Text>
                    <Text style={styles.primaryWeightSubLabel}>Gross Combined Weight</Text>
                  </View>
                  <View style={styles.primaryWeightValueContainer}>
                    <Text style={[styles.primaryWeightValue, { color: getWeightStatusColor(displayGcw) }]}>
                      {displayGcw.toLocaleString()}
                    </Text>
                    <Text style={styles.primaryWeightUnit}>kg</Text>
                  </View>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Axle Groups Section - Individual cards like setup screen */}
        {isOnline && displayAxleGroups && displayAxleGroups.length > 0 && (
          <View style={styles.axleSection}>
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
                return null
              }

              return (
                <>
                  <Text style={styles.axleSectionTitle}>
                    {device.weightBroadcastEnabled === false
                      ? `Axle Weights (${configuredAxleGroups.length}) - Broadcast Disabled`
                      : `Axle Weights (${configuredAxleGroups.length})`}
                  </Text>
                  <View style={styles.axleGroupsContainer}>
                    {configuredAxleGroups.map((axleGroup, index) => (
                      <View key={`${device.id}-axle-${index}`} style={styles.axleGroupCard}>
                        <View style={styles.axleGroupHeader}>
                          <View style={styles.axleGroupInfo}>
                            <Text style={styles.axleGroupTitle}>
                              Group {index + 1}: {axleGroup.name}
                            </Text>
                          </View>
                          <View style={styles.axleGroupActions}>
                            <View style={styles.weightIndicator}>
                              <Text style={styles.weightText}>WEIGHT</Text>
                            </View>
                          </View>
                        </View>
                        <View style={styles.axleWeightInfo}>
                          <Text style={[styles.axleWeightValue, { color: getWeightStatusColor(axleGroup.weight) }]}>
                            {axleGroup.weight.toLocaleString()} kg
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </>
              )
            })()}
          </View>
        )}
        {/* Dropdown Menu Modal */}
        <Modal
          visible={showDropdownMenu}
          transparent
          animationType="fade"
          onRequestClose={() => setShowDropdownMenu(false)}
        >
          <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowDropdownMenu(false)}>
            <View style={styles.dropdownMenu}>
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
            </View>
          </TouchableOpacity>
        </Modal>
      </View>
    </ScrollView>
  )
}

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