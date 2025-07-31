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
import { useState, useEffect, useRef } from "react"
import { View, Text, ScrollView, Alert, TouchableOpacity, Dimensions } from "react-native"
import * as Progress from "react-native-progress"
import { useRoute, useNavigation } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import ReconnectionIndicator from "../components/ReconnectionIndicator"
import type { DeviceDetails, IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/DeviceDetailsStyle"
import DropdownMenu from "../components/DropdownMenu"
import { View as RNView } from "react-native"
import AxleWeightItem from "../components/AxleWeightItem"
import LinkedAssetItem from "../components/LinkedAssetItem"
import { useWeightFormatter } from "../hooks/useWeightFormatter"

type DeviceDetailsScreenRouteProp = RouteProp<RootStackParamList, "DeviceDetails">
type DeviceDetailsNavigationProp = StackNavigationProp<RootStackParamList, "DeviceDetails">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const DeviceDetailsScreen = () => {
  const route = useRoute<DeviceDetailsScreenRouteProp>()
  const navigation = useNavigation<DeviceDetailsNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params

  console.log("DEVICE_FETCH", "DeviceDetailsScreen mounted with device", {
    deviceId: initialDevice.id,
    deviceName: initialDevice.name,
    serialNumber: initialDevice.serialNumber,
  })

  const [device, setDevice] = useState<IWeighDevice>(initialDevice)
  const [deviceDetails, setDeviceDetails] = useState<DeviceDetails | null>(null)
  const [initialLoading, setInitialLoading] = useState(true)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [_refreshing, _setRefreshing] = useState(false)
  const [showDropdownMenu, setShowDropdownMenu] = useState(false)
  const menuButtonRef = useRef<RNView | null>(null)
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left?: number } | null>(null)
  // Permission state using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  const { formatWeight } = useWeightFormatter()

  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const isMountedRef = useRef(true)

  const DROPDOWN_MENU_WIDTH = 200
  const POLLING_INTERVAL = 2000

  useEffect(() => {
    let isEffectActive = true
    isMountedRef.current = true

    const initializeDevice = async () => {
      try {
        const startTime = Date.now()
        console.log("DEVICE_FETCH", "Starting device initialization", {
          deviceId: initialDevice.id,
          deviceName: initialDevice.name,
          timestamp: startTime,
        })

        setConnectionState("connecting")

        // Connect to device
        const connectStartTime = Date.now()
        console.log("DEVICE_FETCH", "Starting BLE connection", {
          deviceId: initialDevice.id,
          timestamp: connectStartTime,
        })

        await BleManager.connect(initialDevice.id)

        const connectEndTime = Date.now()
        console.log("DEVICE_FETCH", "BLE connection completed", {
          deviceId: initialDevice.id,
          connectionTime: connectEndTime - connectStartTime,
          timestamp: connectEndTime,
        })

        if (!isEffectActive) return

        setConnectionState("connected")

        const readStartTime = Date.now()
        console.log("DEVICE_FETCH", "Starting device information read", {
          deviceId: initialDevice.id,
          timestamp: readStartTime,
        })

        const details = await BleManager.readDeviceInformation(initialDevice.id)

        const readEndTime = Date.now()
        console.log("DEVICE_FETCH", "Device information read completed", {
          deviceId: initialDevice.id,
          readTime: readEndTime - readStartTime,
          totalTime: readEndTime - startTime,
          gvw: details.gvw,
          gcw: details.gcw,
          axleGroupsCount: details.axleGroups.length,
          timestamp: readEndTime,
        })

        if (!isEffectActive) return

        setDeviceDetails(details)
        setInitialLoading(false)

        setDevice(prev => ({
          ...prev,
          gvw: details.gvw,
          gcw: details.gcw,
          axleGroups: details.axleGroups,
          weightBroadcastEnabled: details.weightBroadcast,
          isConfigured: details.axleGroups.length > 0,
          isFskEnabled: details.isFskEnabled,
          fskCurrentlyConnected: details.fskCurrentlyConnected,
          linkedDevices: details.linkedDevices,
        }))

        console.log("DEVICE_FETCH", "Starting real-time polling", {
          deviceId: initialDevice.id,
          pollingInterval: POLLING_INTERVAL,
        })

        pollingIntervalRef.current = setInterval(async () => {
        if (!isMountedRef.current) return

        const pollingStartTime = Date.now()
        console.log("DEVICE_FETCH", "Starting polling update", {
          deviceId: initialDevice.id,
          timestamp: pollingStartTime,
        })

          try {
            const latestDetails = await BleManager.readDeviceInformation(initialDevice.id)

            if (!isMountedRef.current) return

            const pollingEndTime = Date.now()
            console.log("DEVICE_FETCH", "Polling update completed", {
              deviceId: initialDevice.id,
              pollingTime: pollingEndTime - pollingStartTime,
              gvw: latestDetails.gvw,
              gcw: latestDetails.gcw,
              axleGroups: latestDetails.axleGroups.length,
              timestamp: pollingEndTime,
            })

            setDeviceDetails(latestDetails)
            setDevice(prev => ({
              ...prev,
              gvw: latestDetails.gvw,
              gcw: latestDetails.gcw,
              axleGroups: latestDetails.axleGroups,
              weightBroadcastEnabled: latestDetails.weightBroadcast,
            }))
          } catch (error) {
            const pollingEndTime = Date.now()
            console.error("DEVICE_FETCH", "Polling failed", {
              deviceId: initialDevice.id,
              pollingTime: pollingEndTime - pollingStartTime,
              error: error instanceof Error ? error.message : String(error),
              timestamp: pollingEndTime,
            })
            if (pollingIntervalRef.current) {
              clearInterval(pollingIntervalRef.current)
              pollingIntervalRef.current = null
            }
            setConnectionState("failed")
          }
        }, POLLING_INTERVAL)

      } catch (error) {
        console.error("DEVICE_FETCH", "Device initialization failed", {
          deviceId: initialDevice.id,
          error: error instanceof Error ? error.message : String(error),
        })
        setConnectionState("failed")
        Alert.alert("Connection Error", `Failed to connect to ${initialDevice.name}. Please try again.`)
      }
    }

    initializeDevice()

    return () => {
      isEffectActive = false
      isMountedRef.current = false

      console.log("DEVICE_FETCH", "DeviceDetailsScreen cleanup", {
        deviceId: initialDevice.id,
        deviceName: initialDevice.name,
      })

      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current)
        pollingIntervalRef.current = null
      }

      BleManager.cancelDeviceOperations(initialDevice.id)

      BleManager.disconnect(initialDevice.id).catch((err) => {
        console.warn("DEVICE_FETCH", "Error disconnecting during cleanup", err)
      })
    }
  }, [initialDevice.id, initialDevice.name])



  const displayName = device.name || "Unknown"
  const displayGvw = deviceDetails?.gvw
  const displayGcw = deviceDetails?.gcw
  const displayAxleGroups = deviceDetails?.axleGroups

  const getWeightStatusColor = (weight: number) => {
    if (weight === 0) return "#6A7283"
    if (weight > 0) return "#1D4185"
    return "#FF4444"
  }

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

  const handleAppSettings = () => {
    setShowDropdownMenu(false)
    navigation.navigate("AppSettings")
  }

  const openDropdownMenu = () => {
    setShowDropdownMenu(true)

    requestAnimationFrame(() => {
      if (menuButtonRef.current && typeof menuButtonRef.current.measureInWindow === "function") {
        menuButtonRef.current.measureInWindow((x: number, y: number, width: number, height: number) => {
          const windowWidth = Dimensions.get("window").width
          let left = x
          if (x + DROPDOWN_MENU_WIDTH > windowWidth) {
            left = windowWidth - DROPDOWN_MENU_WIDTH - 8
          }
          setDropdownPosition({ top: y + height, left: Math.max(0, left) })
        })
      } else {
        setDropdownPosition({ top: 60, left: Dimensions.get("window").width - DROPDOWN_MENU_WIDTH - 20 })
      }
    })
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
      showsVerticalScrollIndicator={false}
    >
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

      <View style={[styles.deviceCard, connectionState === "failed" && styles.deviceCardOffline]}>
        <View style={[styles.deviceHeader, connectionState === "failed" && styles.deviceHeaderOffline]}>
          <View style={styles.deviceHeaderContent}>
            <View style={styles.deviceHeaderLeft}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Asset ID:</Text>
                <Text style={styles.infoValue}>{displayName}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Device:</Text>
                <Text style={styles.infoValue}>{device.deviceType}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Asset Type:</Text>
                <Text style={styles.infoValue}>{device.scaleType.toUpperCase()}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Registration:</Text>
                <Text style={styles.infoValue}>{device.isConfigured ? "Registered" : "Unregistered"}</Text>
              </View>
              {deviceDetails ? (
                <>
                  {displayGcw !== undefined && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>GCW:</Text>
                      <Text style={styles.infoValueLarge}>{formatWeight(displayGcw)}</Text>
                    </View>
                  )}
                  {displayGvw !== undefined && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>GVW:</Text>
                      <Text style={styles.infoValueLarge}>{formatWeight(displayGvw)}</Text>
                    </View>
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
                onPress={openDropdownMenu}
              >
                <View style={styles.menuButtonContainer}>
                  <Text style={styles.menuIcon}>☰</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {initialLoading && (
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

        {connectionState === "connected" && deviceDetails && deviceDetails.weightBroadcast !== false && displayAxleGroups && displayAxleGroups.length > 0 && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Axle Weights</Text>
            </View>

            <View style={styles.axleWeightsList}>
              {(() => {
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
                      value={formatWeight(0)}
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
                      value={formatWeight(axleGroup.weight)}
                      valueColor={getWeightStatusColor(axleGroup.weight)}
                      styles={styles}
                    />
                  )
                })
              })()}
            </View>
          </>
        )}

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

        {connectionState === "connected" && deviceDetails?.linkedAssets && deviceDetails.linkedAssets.length > 0 && (
          <>
            <View style={styles.axleWeightsHeader}>
              <Text style={styles.axleWeightsTitle}>Linked Assets</Text>
            </View>
            <View style={styles.axleWeightsList}>
              {deviceDetails.linkedAssets.map((asset) => (
                <LinkedAssetItem key={`linked-${asset.vehicleIndex}`} asset={asset} />
              ))}
            </View>
          </>
        )}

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
          <TouchableOpacity style={styles.dropdownItem} onPress={handleAppSettings}>
            <Text style={styles.dropdownItemText}>App Settings</Text>
          </TouchableOpacity>
        </DropdownMenu>
      </View>
    </ScrollView>
    </View>
  )
}

export default DeviceDetailsScreen
