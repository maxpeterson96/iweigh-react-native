"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  Modal,
  Dimensions,
} from "react-native"
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import type { RootStackParamList } from "../../App"
import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
import { DeviceConfigCache } from "../services/DeviceConfigCache"
import { styles } from "./styles/CalibrationStyle"
import type { IWeighDevice } from "../types/Device"
import AppModal from "../components/AppModal"
import ModalActions from "../components/ModalActions"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"

// CalibrationScreen: Handles calibration of axle groups for a device

// Types for navigation and axle group calibration
type CalibrationScreenRouteProp = RouteProp<RootStackParamList, "Calibration">
type CalibrationScreenNavigationProp = StackNavigationProp<RootStackParamList, "Calibration">

interface AxleGroupCalibration {
  groupNumber: number
  name: string
  heavyWeight: number
  emptyWeight: number
  isCalibrating: boolean
  isConfigured: boolean
}

type CalibrationType = "heavy" | "empty" | null
type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const { width: screenWidth, height: screenHeight } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

// Main functional component for calibration
const CalibrationScreen = () => {
  // Navigation and route hooks
  const navigation = useNavigation<CalibrationScreenNavigationProp>()
  const route = useRoute<CalibrationScreenRouteProp>()
  const { device } = route.params || {}

  // State for axle groups, calibration, and UI
  const [axleGroups, setAxleGroups] = useState<AxleGroupCalibration[]>([])
  const [selectedAxleGroup, setSelectedAxleGroup] = useState<AxleGroupCalibration | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [activeCalibrationType, setActiveCalibrationType] = useState<CalibrationType>(null)
  const [calibratingGroupNumber, setCalibratingGroupNumber] = useState<number | null>(null)
  const [calibrationWeight, setCalibrationWeight] = useState("")
  const [showCalibrationModal, setShowCalibrationModal] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [showGroupDropdown, setShowGroupDropdown] = useState(false)

  // Ref to track component mount status
  const isMountedRef = useRef(true)

  useEffect(() => {
    // Load axle group and calibration data on mount or device change
    if (device) {
      loadAxleGroupsAndCalibration()
    }

    // Clean up BLE connection on unmount
    return () => {
      isMountedRef.current = false
      if (device?.id) {
        console.log(`CalibrationScreen unmounting, disconnecting from device: ${device.name}`)
        BleManager.cancelDeviceOperations(device.id)
        BleManager.disconnect(device.id).catch((error) => {
          console.warn("Failed to disconnect during CalibrationScreen cleanup:", error)
        })
      }
    }
  }, [device])

  useFocusEffect(
    useCallback(() => {
      // Register/unregister BLE device update callback on focus
      console.log(`CalibrationScreen focused for device ${device?.name}`)
      if (device) {
        BleManager.registerDeviceUpdateCallback(device.id, handleDeviceUpdate)
      }

      return () => {
        console.log(`CalibrationScreen unfocused for device ${device?.name}`)
        if (device) {
          BleManager.unregisterDeviceUpdateCallback(device.id)
        }
      }
    }, [device]),
  )

  // BLE device update handler
  const handleDeviceUpdate = useCallback((updatedDevice: IWeighDevice) => {
    console.log("Calibration screen received device update:", updatedDevice.name)
    // Device update logic can be added here if needed
  }, [])

  // Load axle group configuration and calibration data from device
  const loadAxleGroupsAndCalibration = async () => {
    if (!device) return

    setIsLoading(true)
    setConnectionState("connecting")
    setConnectionProgress("Connecting to device...")

    try {
      await DeviceConfigCache.initialize()
      const cachedConfig = DeviceConfigCache.getCachedConfig(device.id)

      await BleManager.connect(device.id, (message, attempt) => {
        setConnectionProgress(`${message}`)
      })

      setConnectionState("connected")
      setConnectionProgress("Connected successfully")

      const configuredAxleGroups: AxleGroupCalibration[] = []

      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          // Read sensor bitfield to check if group is configured
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            device.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            configUuid,
            (message, attempt) => {
              setConnectionProgress(`${message}`)
            },
          )

          let sensorBitfield = 0
          if (configValue) {
            const bytes = BleManager.decodeBase64ToBytes(configValue)
            if (bytes.length > 0) {
              sensorBitfield = bytes[0]
            }
          }

          const isConfigured = sensorBitfield !== 0
          if (!isConfigured) continue

          // Read axle group name
          const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
          const nameValue = await BleManager.readCharacteristic(
            device.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            nameUuid,
            (message, attempt) => {
              setConnectionProgress(`${message}`)
            },
          )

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

          // Read calibration data
          let heavyWeight = 0
          let emptyWeight = 0

          try {
            const heavyCalUuid = BleConstants.getAxleGroupHeavyCalUuid(groupNumber)
            const heavyCalValue = await BleManager.readCharacteristic(
              device.id,
              BleConstants.IWEIGH_SERVICE_UUID,
              heavyCalUuid,
              (message, attempt) => {
                setConnectionProgress(`${message}`)
              },
            )

            if (heavyCalValue) {
              const bytes = BleManager.decodeBase64ToBytes(heavyCalValue)
              if (bytes.length >= 3) {
                heavyWeight = (bytes[0] << 16) | (bytes[1] << 8) | bytes[2]
              }
            }

            const emptyCalUuid = BleConstants.getAxleGroupEmptyCalUuid(groupNumber)
            const emptyCalValue = await BleManager.readCharacteristic(
              device.id,
              BleConstants.IWEIGH_SERVICE_UUID,
              emptyCalUuid,
              (message, attempt) => {
                setConnectionProgress(`${message}`)
              },
            )

            if (emptyCalValue) {
              const bytes = BleManager.decodeBase64ToBytes(emptyCalValue)
              if (bytes.length >= 3) {
                emptyWeight = (bytes[0] << 16) | (bytes[1] << 8) | bytes[2]
              }
            }
          } catch (error) {
            console.warn(`Failed to read calibration for axle group ${groupNumber}:`, error)
          }

          configuredAxleGroups.push({
            groupNumber,
            name: axleName,
            heavyWeight,
            emptyWeight,
            isCalibrating: false,
            isConfigured: true,
          })

          console.log(`Loaded axle group ${groupNumber}: ${axleName} - heavy=${heavyWeight}kg, empty=${emptyWeight}kg`)
        } catch (error) {
          console.warn(`Failed to read axle group ${groupNumber}:`, error)
        }
      }

      if (configuredAxleGroups.length === 0) {
        if (isMountedRef.current) {
          Alert.alert(
            "No Axle Groups Configured",
            "You need to configure axle groups before calibrating. Please set up axle groups first using the device configuration.",
            [{ text: "OK", style: "cancel", onPress: () => navigation.goBack() }],
          )
        }
        return
      }

      setAxleGroups(configuredAxleGroups)
      setSelectedAxleGroup(configuredAxleGroups[0])
      setConnectionProgress("Calibration loaded successfully")

      if (!cachedConfig || cachedConfig.axleGroups.length === 0) {
        const configToCache = {
          deviceId: device.id,
          serialNumber: device.serialNumber,
          vin: device.vin || "",
          friendlyName: device.friendlyName,
          scaleType: device.scaleType,
          axleGroups: configuredAxleGroups.map((ag) => ({
            groupNumber: ag.groupNumber,
            name: ag.name,
            sensors: [],
            sensorBitfield: 0x01,
          })),
          timestamp: Date.now(),
        }

        await DeviceConfigCache.cacheDeviceConfig(configToCache)
      }
    } catch (error) {
      console.error("Failed to load axle groups and calibration:", error)
      setConnectionState("failed")
      setConnectionProgress("Connection failed")
      if (isMountedRef.current) {
        Alert.alert("Connection Error", "Failed to connect to device. Please try again.")
      }
    } finally {
      setIsLoading(false)
    }
  }

  // Start calibration for selected axle group and type
  const startCalibration = (type: CalibrationType) => {
    if (!selectedAxleGroup) return

    if (activeCalibrationType && activeCalibrationType !== type) {
      Alert.alert(
        "Calibration in Progress",
        `You are currently calibrating ${activeCalibrationType} weights. Please finish or cancel the current calibration before starting a new one.`,
      )
      return
    }

    setActiveCalibrationType(type)
    setCalibratingGroupNumber(selectedAxleGroup.groupNumber)
    setCalibrationWeight(
      type === "heavy" ? selectedAxleGroup.heavyWeight.toString() : selectedAxleGroup.emptyWeight.toString(),
    )
    setShowCalibrationModal(true)

    setAxleGroups((prev) =>
      prev.map((g) => (g.groupNumber === selectedAxleGroup.groupNumber ? { ...g, isCalibrating: true } : g)),
    )
    setSelectedAxleGroup((prev) => (prev ? { ...prev, isCalibrating: true } : null))
  }

  // Cancel calibration and reset state
  const cancelCalibration = () => {
    setShowCalibrationModal(false)
    setActiveCalibrationType(null)
    setCalibratingGroupNumber(null)
    setCalibrationWeight("")

    setAxleGroups((prev) => prev.map((g) => ({ ...g, isCalibrating: false })))
    setSelectedAxleGroup((prev) => (prev ? { ...prev, isCalibrating: false } : null))
  }

  // Save calibration value to device
  const saveCalibration = async () => {
    if (!device || !activeCalibrationType || calibratingGroupNumber === null) return

    const weight = Number.parseInt(calibrationWeight, 10)
    if (isNaN(weight) || weight < 0 || weight > 16777215) {
      Alert.alert("Invalid Weight", "Please enter a valid weight between 0 and 16,777,215 kg.")
      return
    }

    setIsSaving(true)
    try {
      const weightBytes = new Uint8Array(3)
      weightBytes[0] = (weight >> 16) & 0xff
      weightBytes[1] = (weight >> 8) & 0xff
      weightBytes[2] = weight & 0xff

      const uuid =
        activeCalibrationType === "heavy"
          ? BleConstants.getAxleGroupHeavyCalUuid(calibratingGroupNumber)
          : BleConstants.getAxleGroupEmptyCalUuid(calibratingGroupNumber)

      await BleManager.writeCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        uuid,
        weightBytes,
        (message, attempt) => {
          console.log(`Writing calibration attempt ${attempt}: ${message}`)
        },
      )

      const updatedGroups = axleGroups.map((g) =>
        g.groupNumber === calibratingGroupNumber
          ? {
              ...g,
              [activeCalibrationType === "heavy" ? "heavyWeight" : "emptyWeight"]: weight,
              isCalibrating: false,
            }
          : g,
      )

      setAxleGroups(updatedGroups)

      const updatedSelected = updatedGroups.find((g) => g.groupNumber === calibratingGroupNumber)
      if (updatedSelected) {
        setSelectedAxleGroup(updatedSelected)
      }

      console.log(`Saved ${activeCalibrationType} calibration for group ${calibratingGroupNumber}: ${weight}kg`)

      setShowCalibrationModal(false)
      setActiveCalibrationType(null)
      setCalibratingGroupNumber(null)
      setCalibrationWeight("")

      Alert.alert("Calibration Saved", `${activeCalibrationType} weight calibration has been saved successfully.`)
    } catch (error) {
      console.error("Failed to save calibration:", error)
      Alert.alert(
        "Save Failed",
        `Failed to save calibration: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: () => saveCalibration() },
        ],
      )
    } finally {
      setIsSaving(false)
    }
  }

  // Get calibration status string for a group
  const getCalibrationStatus = (group: AxleGroupCalibration): string => {
    if (group.heavyWeight === 0 && group.emptyWeight === 0) return "Not Calibrated"
    if (group.heavyWeight === 0) return "Empty Only"
    if (group.emptyWeight === 0) return "Heavy Only"
    return "Fully Calibrated"
  }

  // Get color for calibration status
  const getCalibrationStatusColor = (group: AxleGroupCalibration): string => {
    if (group.heavyWeight === 0 && group.emptyWeight === 0) return "#FF4444"
    if (group.heavyWeight === 0 || group.emptyWeight === 0) return "#d9a322"
    return "#41851d"
  }

  // Handle selection of an axle group from the list
  const handleAxleGroupSelect = (group: AxleGroupCalibration) => {
    if (activeCalibrationType) {
      Alert.alert(
        "Calibration in Progress",
        "Please finish or cancel the current calibration before selecting a different axle group.",
      )
      return
    }
    setSelectedAxleGroup(group)
    setShowGroupDropdown(false)
  }

  // Retry connection to device
  const handleRetryConnection = () => {
    loadAxleGroupsAndCalibration()
  }

  // Show loading screen while fetching data
  if (isLoading) {
    return (
      <LoadingScreen
        loadingText="Loading calibration data..."
        subtext={connectionProgress}
        containerStyle={styles.loadingContainer}
        textStyle={styles.loadingText}
        subtextStyle={styles.loadingSubtext}
        indicatorColor="#1D4185"
      />
    )
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Connection status card for device */}
        <StatusCard
          connectionState={connectionState}
          deviceName={device?.name || "Unknown Device"}
          deviceSerial={device?.serialNumber}
          connectionProgress={connectionProgress}
          styles={styles}
        />

        {/* Main content: axle group selection and calibration controls */}
        {connectionState === "connected" && (
          <View style={[styles.mainContent, isSmallScreen && styles.mainContentSmall]}>
            {/* Small screen: dropdown for axle group selection */}
            {isSmallScreen ? (
              <View style={styles.smallScreenLayout}>
                {/* Dropdown for selecting axle group */}
                <View style={styles.dropdownContainer}>
                  <Text style={styles.dropdownLabel}>Select Axle Group</Text>
                  <TouchableOpacity
                    style={styles.dropdownButton}
                    onPress={() => setShowGroupDropdown(!showGroupDropdown)}
                    disabled={activeCalibrationType !== null}
                  >
                    <View style={styles.dropdownButtonContent}>
                      <View style={styles.dropdownButtonLeft}>
                        <Text style={styles.dropdownButtonText}>
                          {selectedAxleGroup
                            ? `Group ${selectedAxleGroup.groupNumber}: ${selectedAxleGroup.name}`
                            : "Select an axle group"}
                        </Text>
                        {selectedAxleGroup && (
                          <View style={styles.dropdownStatus}>
                            <View
                              style={[
                                styles.statusDot,
                                { backgroundColor: getCalibrationStatusColor(selectedAxleGroup) },
                              ]}
                            />
                            <Text style={styles.dropdownStatusText}>{getCalibrationStatus(selectedAxleGroup)}</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.dropdownArrow}>{showGroupDropdown ? "▲" : "▼"}</Text>
                    </View>
                  </TouchableOpacity>

                  {showGroupDropdown && (
                    <View style={styles.dropdownList}>
                      {axleGroups.map((group) => (
                        <TouchableOpacity
                          key={group.groupNumber}
                          style={[
                            styles.dropdownListItem,
                            selectedAxleGroup?.groupNumber === group.groupNumber && styles.dropdownListItemSelected,
                          ]}
                          onPress={() => handleAxleGroupSelect(group)}
                        >
                          <View style={styles.dropdownListItemContent}>
                            <View style={styles.dropdownListItemLeft}>
                              <Text style={styles.dropdownListItemTitle}>Group {group.groupNumber}</Text>
                              <Text style={styles.dropdownListItemName}>{group.name}</Text>
                            </View>
                            <View style={styles.dropdownListItemRight}>
                              <View style={[styles.statusDot, { backgroundColor: getCalibrationStatusColor(group) }]} />
                              <Text style={styles.dropdownListItemStatus}>{getCalibrationStatus(group)}</Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>

                {/* Calibration panel for selected axle group */}
                {selectedAxleGroup && (
                  <View style={styles.fullWidthCalibrationPanel}>
                    {/* Calibration header and status */}
                    <View style={styles.calibrationHeader}>
                      <Text style={styles.calibrationTitle}>
                        Group {selectedAxleGroup.groupNumber}: {selectedAxleGroup.name}
                      </Text>
                      <View style={styles.calibrationStatus}>
                        <View
                          style={[styles.statusDot, { backgroundColor: getCalibrationStatusColor(selectedAxleGroup) }]}
                        />
                        <Text style={styles.statusText}>{getCalibrationStatus(selectedAxleGroup)}</Text>
                      </View>
                    </View>

                    {/* Calibration controls for heavy and empty weights */}
                    <View style={styles.calibrationControls}>
                      {/* Heavy weight calibration card */}
                      <View style={styles.calibrationCard}>
                        <View style={styles.calibrationCardHeader}>
                          <Text style={styles.calibrationCardTitle}>Heavy Weight</Text>
                        </View>
                        <View style={styles.calibrationCardContent}>
                          <Text style={styles.calibrationCardValue}>
                            {selectedAxleGroup.heavyWeight > 0
                              ? `${selectedAxleGroup.heavyWeight.toLocaleString()} kg`
                              : "Not Set"}
                          </Text>
                          <TouchableOpacity
                            style={[
                              styles.calibrateButton,
                              (activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating) &&
                                styles.calibrateButtonDisabled,
                            ]}
                            onPress={() => startCalibration("heavy")}
                            disabled={activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating}
                          >
                            <Text style={styles.calibrateButtonText}>
                              {selectedAxleGroup.heavyWeight > 0 ? "Recalibrate" : "Calibrate"}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>

                      {/* Empty weight calibration card */}
                      <View style={styles.calibrationCard}>
                        <View style={styles.calibrationCardHeader}>
                          <Text style={styles.calibrationCardTitle}>Empty Weight</Text>
                        </View>
                        <View style={styles.calibrationCardContent}>
                          <Text style={styles.calibrationCardValue}>
                            {selectedAxleGroup.emptyWeight > 0
                              ? `${selectedAxleGroup.emptyWeight.toLocaleString()} kg`
                              : "Not Set"}
                          </Text>
                          <TouchableOpacity
                            style={[
                              styles.calibrateButton,
                              (activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating) &&
                                styles.calibrateButtonDisabled,
                            ]}
                            onPress={() => startCalibration("empty")}
                            disabled={activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating}
                          >
                            <Text style={styles.calibrateButtonText}>
                              {selectedAxleGroup.emptyWeight > 0 ? "Recalibrate" : "Calibrate"}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>

                    {/* Warning if calibration is in progress */}
                    {activeCalibrationType && (
                      <View style={styles.activeCalibrationWarning}>
                        <Text style={styles.activeCalibrationText}>
                          Currently calibrating {activeCalibrationType} weights. Complete or cancel before starting
                          another calibration.
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </View>
            ) : (
              <>
                {/* Left panel: list of axle groups */}
                <View style={styles.leftPanel}>
                  <Text style={styles.panelTitle}>Axle Groups</Text>
                  <View style={styles.groupSection}>
                    <Text style={styles.sectionTitle}>Configured ({axleGroups.length})</Text>
                    <ScrollView style={styles.groupList} showsVerticalScrollIndicator={false}>
                      {axleGroups.map((group) => (
                        <TouchableOpacity
                          key={group.groupNumber}
                          style={[
                            styles.axleGroupItem,
                            selectedAxleGroup?.groupNumber === group.groupNumber && styles.axleGroupItemSelected,
                          ]}
                          onPress={() => handleAxleGroupSelect(group)}
                          disabled={activeCalibrationType !== null}
                        >
                          <View style={styles.axleGroupItemHeader}>
                            <Text style={styles.axleGroupItemTitle}>Group {group.groupNumber}</Text>
                            <View style={[styles.statusDot, { backgroundColor: getCalibrationStatusColor(group) }]} />
                          </View>
                          <Text style={styles.axleGroupItemName}>{group.name}</Text>
                          <Text style={styles.axleGroupItemStatus}>{getCalibrationStatus(group)}</Text>
                          {group.isCalibrating && (
                            <View style={styles.calibratingBadge}>
                              <ActivityIndicator size="small" color="#1D4185" />
                              <Text style={styles.calibratingText}>Calibrating</Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                </View>

                {/* Right panel: calibration controls for selected group */}
                <View style={styles.rightPanel}>
                  {selectedAxleGroup ? (
                    <View style={styles.calibrationPanel}>
                      <View style={styles.calibrationHeader}>
                        <Text style={styles.calibrationTitle}>
                          Group {selectedAxleGroup.groupNumber}: {selectedAxleGroup.name}
                        </Text>
                        <View style={styles.calibrationStatus}>
                          <View
                            style={[
                              styles.statusDot,
                              { backgroundColor: getCalibrationStatusColor(selectedAxleGroup) },
                            ]}
                          />
                          <Text style={styles.statusText}>{getCalibrationStatus(selectedAxleGroup)}</Text>
                        </View>
                      </View>

                      <View style={styles.calibrationControls}>
                        {/* Heavy weight calibration card */}
                        <View style={styles.calibrationCard}>
                          <View style={styles.calibrationCardHeader}>
                            <Text style={styles.calibrationCardTitle}>Heavy Weight</Text>
                          </View>
                          <View style={styles.calibrationCardContent}>
                            <Text style={styles.calibrationCardValue}>
                              {selectedAxleGroup.heavyWeight > 0
                                ? `${selectedAxleGroup.heavyWeight.toLocaleString()} kg`
                                : "Not Set"}
                            </Text>
                            <TouchableOpacity
                              style={[
                                styles.calibrateButton,
                                (activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating) &&
                                  styles.calibrateButtonDisabled,
                              ]}
                              onPress={() => startCalibration("heavy")}
                              disabled={activeCalibrationType === "empty" || selectedAxleGroup.isCalibrating}
                            >
                              <Text style={styles.calibrateButtonText}>
                                {selectedAxleGroup.heavyWeight > 0 ? "Recalibrate" : "Calibrate"}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>

                        {/* Empty weight calibration card */}
                        <View style={styles.calibrationCard}>
                          <View style={styles.calibrationCardHeader}>
                            <Text style={styles.calibrationCardTitle}>Empty Weight</Text>
                          </View>
                          <View style={styles.calibrationCardContent}>
                            <Text style={styles.calibrationCardValue}>
                              {selectedAxleGroup.emptyWeight > 0
                                ? `${selectedAxleGroup.emptyWeight.toLocaleString()} kg`
                                : "Not Set"}
                            </Text>
                            <TouchableOpacity
                              style={[
                                styles.calibrateButton,
                                (activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating) &&
                                  styles.calibrateButtonDisabled,
                              ]}
                              onPress={() => startCalibration("empty")}
                              disabled={activeCalibrationType === "heavy" || selectedAxleGroup.isCalibrating}
                            >
                              <Text style={styles.calibrateButtonText}>
                                {selectedAxleGroup.emptyWeight > 0 ? "Recalibrate" : "Calibrate"}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>

                      {/* Warning if calibration is in progress */}
                      {activeCalibrationType && (
                        <View style={styles.activeCalibrationWarning}>
                          <Text style={styles.activeCalibrationText}>
                            Currently calibrating {activeCalibrationType} weights. Complete or cancel before starting
                            another calibration.
                          </Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={styles.noSelectionPanel}>
                      <Text style={styles.noSelectionTitle}>Select an Axle Group</Text>
                      <Text style={styles.noSelectionMessage}>
                        Choose an axle group from the left to view calibration options.
                      </Text>
                    </View>
                  )}
                </View>
              </>
            )}
          </View>
        )}

        {/* Show retry button if connection failed */}
        {connectionState === "failed" && (
          <View style={styles.retrySection}>
            <TouchableOpacity style={styles.retryButton} onPress={handleRetryConnection}>
              <Text style={styles.retryButtonText}>Retry Connection</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Calibration modal for entering weight */}
      <Modal visible={showCalibrationModal} transparent animationType="slide" onRequestClose={cancelCalibration}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {activeCalibrationType === "heavy" ? "Heavy" : "Empty"} Weight Calibration
              </Text>
              <TouchableOpacity style={styles.modalClose} onPress={cancelCalibration}>
                <Text style={styles.modalCloseText}>×</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.modalDescription}>
                Enter the {activeCalibrationType} weight for {selectedAxleGroup?.name}:
              </Text>

              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.weightInput}
                  value={calibrationWeight}
                  onChangeText={setCalibrationWeight}
                  placeholder="Enter weight in kg"
                  placeholderTextColor="#6A7283"
                  keyboardType="numeric"
                  selectTextOnFocus
                />
                <Text style={styles.inputUnit}>kg</Text>
              </View>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelButton} onPress={cancelCalibration}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
                onPress={saveCalibration}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveButtonText}>Save Calibration</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

export default CalibrationScreen