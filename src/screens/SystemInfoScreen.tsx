"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import { View, Text, ScrollView, Alert, TouchableOpacity, ActivityIndicator, Dimensions } from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
import { DeviceConfigCache } from "../services/DeviceConfigCache"
import type { IWeighDevice, DeviceDetails } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/SystemInfoStyle"
import AppModal from "../components/AppModal"
import ModalActions from "../components/ModalActions"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"

type SystemInfoScreenRouteProp = RouteProp<RootStackParamList, "SystemInfo">
type SystemInfoNavigationProp = StackNavigationProp<RootStackParamList, "SystemInfo">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

interface SensorInfo {
  groupNumber: number
  name: string
  sensors: string[]
  sensorBitfield: number
}

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

const SystemInfoScreen = () => {
  const route = useRoute<SystemInfoScreenRouteProp>()
  const navigation = useNavigation<SystemInfoNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)

  const [device, setDevice] = useState<IWeighDevice>(initialDevice)
  const [deviceDetails, setDeviceDetails] = useState<DeviceDetails | null>(null)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [sensorInfo, setSensorInfo] = useState<SensorInfo[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showFactoryResetModal, setShowFactoryResetModal] = useState(false)
  const [isResetting, setIsResetting] = useState(false)

  // Register/unregister for BLE device updates on focus
  useFocusEffect(
    useCallback(() => {
      console.log(`SystemInfoScreen focused for device ${device.name}`)
      BleManager.registerDeviceUpdateCallback(device.id, handleDeviceUpdate)

      return () => {
        console.log(`SystemInfoScreen unfocused for device ${device.name}`)
        BleManager.unregisterDeviceUpdateCallback(device.id)
      }
    }, [device.id, device.name]),
  )

  useEffect(() => {
    connectAndLoadSystemInfo()

    return () => {
      isMountedRef.current = false
      if (device?.id) {
        console.log(`SystemInfoScreen unmounting, disconnecting from device: ${device.name}`)
        BleManager.cancelDeviceOperations(device.id)
        BleManager.disconnect(device.id).catch((error) => {
          console.warn("Failed to disconnect during SystemInfoScreen cleanup:", error)
        })
      }
    }
  }, [])

  const handleDeviceUpdate = useCallback((updatedDevice: IWeighDevice) => {
    console.log("System info screen received device update:", updatedDevice.name)
    setDevice(updatedDevice)
  }, [])

  // Connect to device and load system information
  const connectAndLoadSystemInfo = async () => {
    setConnectionState("connecting")
    setConnectionProgress("Connecting to device...")

    try {
      await BleManager.connect(device.id, (message, attempt) => {
        setConnectionProgress(`${message}`)
      })

      setConnectionState("connected")
      setConnectionProgress("Connected successfully")

      await loadSystemInformation()
    } catch (error) {
      console.error("Connection error:", error)
      setConnectionState("failed")
      setConnectionProgress("Connection failed")
      if (isMountedRef.current) {
        Alert.alert("Connection Error", "Failed to connect to device. Please try again.")
      }
    } finally {
      setIsLoading(false)
    }
  }

  const loadSystemInformation = async () => {
    try {
      setConnectionProgress("Loading system information...")

      const details = await BleManager.readDeviceDetails(device.id, (message, attempt) => {
        setConnectionProgress(`${message}`)
      })

      setDeviceDetails(details)

      await loadSensorConfiguration()

      setConnectionProgress("System information loaded successfully")
    } catch (error) {
      console.error("Failed to load system information:", error)
      if (isMountedRef.current) {
        Alert.alert("Error", "Failed to load system information")
      }
    }
  }

  // Read and display sensor configuration
  const loadSensorConfiguration = async () => {
    try {
      const sensorConfigs: SensorInfo[] = []

      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            device.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            configUuid,
          )

          let sensorBitfield = 0
          if (configValue) {
            const bytes = BleManager.decodeBase64ToBytes(configValue)
            if (bytes.length > 0) {
              sensorBitfield = bytes[0]
            }
          }

          if (sensorBitfield === 0) {
            continue
          }

          const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
          const nameValue = await BleManager.readCharacteristic(device.id, BleConstants.IWEIGH_SERVICE_UUID, nameUuid)

          let axleName = `Axle ${groupNumber}`
          if (nameValue) {
            const bytes = BleManager.decodeBase64ToBytes(nameValue)
            const rawName = String.fromCharCode(...bytes.filter((b) => b > 0 && b < 127)).trim()

            if (rawName && rawName.length > 0) {
              const cleanName = rawName.replace(/\d+$/, "").trim()
              if (cleanName && cleanName !== "axle" && !cleanName.match(/^axle #\d*$/i)) {
                axleName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase()
              }
            }
          }

          const sensors = decodeSensorBitfield(sensorBitfield)

          sensorConfigs.push({
            groupNumber,
            name: axleName,
            sensors,
            sensorBitfield,
          })

          console.log(
            `Loaded sensor config for group ${groupNumber}: ${axleName} with sensors: ${sensors.join(", ")} (bitfield: 0x${sensorBitfield.toString(16).padStart(2, "0")})`,
          )
        } catch (error) {
          console.warn(`Failed to read sensor config for group ${groupNumber}:`, error)
        }
      }

      setSensorInfo(sensorConfigs)
    } catch (error) {
      console.error("Failed to load sensor configuration:", error)
    }
  }

  // Decode sensor bitfield to readable names
  const decodeSensorBitfield = (bitfield: number): string[] => {
    const sensors: string[] = []

    if (bitfield === 0x7f) {
      return ["All Sensors"]
    }

    if (bitfield & 0x01) sensors.push("Air Sensor #1")
    if (bitfield & 0x02) sensors.push("Air Sensor #2")
    if (bitfield & 0x04) sensors.push("Air Sensor #3")
    if (bitfield & 0x08) sensors.push("Mechanical Sensor #1")
    if (bitfield & 0x10) sensors.push("Mechanical Sensor #2")
    if (bitfield & 0x20) sensors.push("Mechanical Sensor #3")
    if (bitfield & 0x40) sensors.push("Mechanical Sensor #4")

    return sensors
  }

  // Handle factory reset action and confirmation
  const handleFactoryReset = async () => {
    if (connectionState !== "connected") {
      Alert.alert("Error", "Device not connected. Please reconnect and try again.")
      return
    }

    setIsResetting(true)

    try {
      const factoryResetBytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef])

      await BleManager.writeCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.FACTORY_RESET_UUID,
        factoryResetBytes,
        (message, attempt) => {
          console.log(`Factory reset attempt ${attempt}: ${message}`)
        },
      )

      await DeviceConfigCache.clearCache(device.id)
      console.log("Cleared device config cache after factory reset")

      setShowFactoryResetModal(false)

      Alert.alert(
        "Factory Reset Initiated",
        "The device has been reset to factory settings. The device will restart and all configuration will be lost.",
        [
          {
            text: "OK",
            onPress: () => navigation.goBack(),
          },
        ],
      )
    } catch (error) {
      console.error("Factory reset error:", error)
      Alert.alert(
        "Reset Failed",
        `Failed to perform factory reset: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: () => handleFactoryReset() },
        ],
      )
    } finally {
      setIsResetting(false)
    }
  }

  const confirmFactoryReset = () => {
    Alert.alert(
      "Confirm Factory Reset",
      "This will reset the device to factory settings and erase ALL configuration data including:\n\n• Axle group configurations\n• Calibration data\n• Device settings\n• VIN and asset information\n\nThis action cannot be undone. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset Device",
          style: "destructive",
          onPress: () => setShowFactoryResetModal(true),
        },
      ],
    )
  }

  const isOnline = device.isOnline !== false

  if (isLoading) {
    return (
      <LoadingScreen
        loadingText="Loading system information..."
        subtext={connectionProgress}
        containerStyle={styles.loadingContainer}
        textStyle={styles.loadingText}
        subtextStyle={styles.loadingSubtext}
        indicatorColor="#1D4185"
      />
    )
  }

  // Render loading, device info, sensor config, and actions
  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Math.max(20, insets.bottom + 20),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <StatusCard
          connectionState={connectionState}
          deviceName={device.name}
          deviceSerial={device.serialNumber}
          connectionProgress={connectionProgress}
          styles={styles}
        />

        {connectionState === "connected" && (
          <>
            <View style={styles.infoCard}>
              <Text style={styles.cardTitle}>Device Information</Text>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Device Name</Text>
                <Text style={styles.infoValue}>{device.name}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Serial Number</Text>
                <Text style={styles.infoValue}>{device.serialNumber}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Scale Type</Text>
                <Text style={styles.infoValue}>{device.scaleType.toUpperCase()}</Text>
              </View>

              {deviceDetails?.firmwareVersion && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Firmware Version</Text>
                  <Text style={styles.infoValue}>{deviceDetails.firmwareVersion}</Text>
                </View>
              )}

              {(deviceDetails?.vin || device.vin) && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>VIN</Text>
                  <Text style={styles.infoValue}>{deviceDetails?.vin || device.vin}</Text>
                </View>
              )}

              {device.friendlyName && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Asset ID</Text>
                  <Text style={styles.infoValue}>{device.friendlyName}</Text>
                </View>
              )}

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Configuration Status</Text>
                <View style={styles.statusBadgeContainer}>
                  <View
                    style={[
                      styles.statusBadge,
                      device.isConfigured ? styles.configuredBadge : styles.unconfiguredBadge,
                    ]}
                  >
                    <Text style={styles.statusBadgeText}>{device.isConfigured ? "CONFIGURED" : "SETUP REQUIRED"}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Weight Broadcast</Text>
                <Text style={styles.infoValue}>{device.weightBroadcastEnabled === false ? "Disabled" : "Enabled"}</Text>
              </View>
            </View>

            <View style={styles.infoCard}>
              <Text style={styles.cardTitle}>Sensor Configuration</Text>

              {sensorInfo.length === 0 ? (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyStateText}>No sensors configured</Text>
                  <Text style={styles.emptyStateSubtext}>
                    Use the sensor setup screen to configure axle groups and sensors
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.sensorSummary}>
                    {sensorInfo.length} axle group{sensorInfo.length === 1 ? "" : "s"} configured
                  </Text>

                  {sensorInfo.map((sensor) => (
                    <View key={sensor.groupNumber} style={styles.sensorCard}>
                      <View style={styles.sensorHeader}>
                        <Text style={styles.sensorTitle}>Group {sensor.groupNumber}</Text>
                        <Text style={styles.sensorName}>{sensor.name}</Text>
                      </View>

                      <View style={styles.sensorDetails}>
                        <Text style={styles.sensorLabel}>Sensors:</Text>
                        <View style={styles.sensorList}>
                          {sensor.sensors.map((sensorName, index) => (
                            <View key={index} style={styles.sensorChip}>
                              <Text style={styles.sensorChipText}>{sensorName}</Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    </View>
                  ))}
                </>
              )}
            </View>

            <View style={styles.actionsCard}>
              <Text style={styles.cardTitle}>System Actions</Text>

              <TouchableOpacity style={styles.dangerButton} onPress={confirmFactoryReset}>
                <View style={styles.dangerButtonContent}>
                  <View style={styles.dangerButtonTextContainer}>
                    <Text style={styles.dangerButtonTitle}>Factory Reset</Text>
                    <Text style={styles.dangerButtonSubtitle}>Reset device to factory settings</Text>
                  </View>
                </View>
              </TouchableOpacity>

              <View style={styles.warningBox}>
                <Text style={styles.warningText}>
                  Factory reset will permanently erase all device configuration, calibration data, and settings. This
                  action cannot be undone.
                </Text>
              </View>
            </View>
          </>
        )}

        {connectionState === "failed" && (
          <View style={styles.retrySection}>
            <TouchableOpacity style={styles.retryButton} onPress={connectAndLoadSystemInfo}>
              <Text style={styles.retryButtonText}>Retry Connection</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <AppModal
        visible={showFactoryResetModal}
        onRequestClose={() => setShowFactoryResetModal(false)}
        overlayStyle={styles.modalOverlay}
        contentStyle={styles.modalContent}
      >
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>⚠️ Final Confirmation</Text>
        </View>
        <View style={styles.modalBody}>
          <Text style={styles.modalText}>You are about to perform a factory reset on:</Text>
          <Text style={styles.modalDeviceInfo}>
            {device.name} (S/N: {device.serialNumber})
          </Text>
          <Text style={styles.modalWarning}>This will permanently erase ALL data and cannot be undone.</Text>
        </View>
        <ModalActions
          cancelText="Cancel"
          confirmText="Reset Device"
          onCancel={() => setShowFactoryResetModal(false)}
          onConfirm={handleFactoryReset}
          isConfirming={isResetting}
          cancelButtonStyle={styles.modalCancelButton}
          confirmButtonStyle={[styles.modalConfirmButton, isResetting && styles.modalConfirmButtonDisabled]}
          cancelButtonTextStyle={styles.modalCancelButtonText}
          confirmButtonTextStyle={styles.modalConfirmButtonText}
          disabled={isResetting}
        />
      </AppModal>
    </View>
  )
}

export default SystemInfoScreen