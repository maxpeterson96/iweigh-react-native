"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import {
  View,
  Text,
  ScrollView,
  Alert,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Switch,
  Modal,
} from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
import AuthenticationService from "../services/AuthenticationService"
import type { DeviceSettings, IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/SettingStyle"
import AppModal from "../components/AppModal"
import ModalOption from "../components/ModalOption"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"
import SettingInput from "../components/SettingInput"
import SettingSwitch from "../components/SettingSwitch"
import SettingSelect from "../components/SettingSelect"
import RetryButton from "../components/RetryButton"
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"

type SettingsScreenRouteProp = RouteProp<RootStackParamList, "Settings">
type SettingsNavigationProp = StackNavigationProp<RootStackParamList, "Settings">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"
type SaveState = "idle" | "saving" | "success" | "error"

// SettingsScreen: View and update device settings
const SettingsScreen = () => {
  // Imports and setup
  const route = useRoute<SettingsScreenRouteProp>()
  const navigation = useNavigation<SettingsNavigationProp>()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)

  // State and refs for device connection and settings
  const [device, setDevice] = useState<IWeighDevice>(initialDevice)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [saveProgress, setSaveProgress] = useState<string>("")
  const [isLoading, setIsLoading] = useState(true)

  // Settings state
  const [settings, setSettings] = useState<DeviceSettings>({
    assetId: "",
    weightBroadcast: true,
    j1939Baudrate: "auto",
    fskEnabled: false,
    datastreamEnabled: false,
    datastreamMode: "RES10",
  })

  // UI state
  const [showBaudrateModal, setShowBaudrateModal] = useState(false)
  const [showDatastreamModeModal, setShowDatastreamModeModal] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)

  // Permissions using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // Register/unregister for BLE device updates on focus
  useFocusEffect(
    useCallback(() => {
      console.log(`SettingsScreen focused for device ${device.name}`)
      BleManager.registerDeviceUpdateCallback(device.id, handleDeviceUpdate)

      return () => {
        console.log(`SettingsScreen unfocused for device ${device.name}`)
        BleManager.unregisterDeviceUpdateCallback(device.id)
      }
    }, [device.id, device.name]),
  )

  useEffect(() => {
    connectAndLoadSettings()

    // Cancel operations when component unmounts
    return () => {
      isMountedRef.current = false
      if (device?.id) {
        console.log(`SettingsScreen unmounting, cancelling operations for device: ${device.name}`)
        BleManager.cancelDeviceOperations(device.id)
      }
    }
  }, [])

  // Check permissions on component mount
  useEffect(() => {
    if (!permissionsLoading && !permissions.preferencesRead) {
      Alert.alert(
        "Permission Denied",
        getPermissionErrorMessage("preferencesRead"),
        [
          {
            text: "OK",
            onPress: () => navigation.goBack(),
          },
        ],
        { cancelable: false },
      )
    }
  }, [permissions.preferencesRead, permissionsLoading])

  const handleDeviceUpdate = useCallback((updatedDevice: IWeighDevice) => {
    console.log(
      "Settings screen received device update:",
      updatedDevice.name,
      "broadcast enabled:",
      updatedDevice.weightBroadcastEnabled,
    )
    setDevice(updatedDevice)
  }, [])

  const connectAndLoadSettings = async () => {
    setConnectionState("connecting")
    setConnectionProgress("Connecting to device...")

    try {
      const isConnected = await BleManager.isDeviceConnected(device.id)
      if (!isConnected) {
        await BleManager.connect(device.id, (message, attempt) => {
          setConnectionProgress(`${message}`)
        })
      } else {
        console.log(`Device ${device.id} is already connected, skipping connection attempt`)
      }

      setConnectionState("connected")
      setConnectionProgress("Connected successfully")

      // Load current settings from device
      await loadDeviceSettings()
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

  const loadDeviceSettings = async () => {
    try {
      setConnectionProgress("Loading device settings...")

      // Read Friendly Name (Asset ID)
      const friendlyNameData = await BleManager.readCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.FRIENDLY_NAME_UUID,
      )

      // Read Weight Broadcast setting
      const weightBroadcastData = await BleManager.readCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.WEIGHT_BROADCAST_UUID,
      )

      // Read J1939 Baudrate setting
      const baudrateData = await BleManager.readCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.J1939_BAUDRATE_UUID,
      )

      // Parse the basic data
      const assetId = friendlyNameData ? decodeBase64ToString(friendlyNameData) : ""
      const weightBroadcast = weightBroadcastData ? BleManager.decodeBase64ToBytes(weightBroadcastData)[0] === 1 : true

      let j1939Baudrate: "auto" | "250kbps" | "500kbps" = "auto"
      if (baudrateData) {
        const baudrateValue = BleManager.decodeBase64ToBytes(baudrateData)[0]
        switch (baudrateValue) {
          case 0:
            j1939Baudrate = "auto"
            break
          case 1:
            j1939Baudrate = "250kbps"
            break
          case 2:
            j1939Baudrate = "500kbps"
            break
        }
      }

      // Initialize settings with basic values
      const newSettings = {
        assetId: assetId.trim(),
        weightBroadcast,
        j1939Baudrate,
        fskEnabled: false,
        datastreamEnabled: false,
        datastreamMode: "RES10" as "RES10" | "RES20" | "OBM10" | "OBM20",
      }

      // Read FSK settings if device supports FSK
      if (device.supportsFsk) {
        try {
          const fskEnabledData = await BleManager.readCharacteristic(
            device.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.FSK_ENABLED_UUID,
          )
          if (fskEnabledData) {
            newSettings.fskEnabled = BleManager.decodeBase64ToBytes(fskEnabledData)[0] === 1
          }
        } catch (error) {
          console.warn("Failed to read FSK enabled:", error)
        }

        try {
          const datastreamEnabledData = await BleManager.readCharacteristic(
            device.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.DATASTREAM_ENABLED_UUID,
          )
          if (datastreamEnabledData) {
            newSettings.datastreamEnabled = BleManager.decodeBase64ToBytes(datastreamEnabledData)[0] === 1
          }
        } catch (error) {
          console.warn("Failed to read datastream enabled:", error)
        }

        try {
          const datastreamModeData = await BleManager.readCharacteristic(
            device.id,
            BleConstants.IWEIGH_SERVICE_UUID,
            BleConstants.DATASTREAM_MODE_UUID,
          )
          if (datastreamModeData) {
            const modeValue = BleManager.decodeBase64ToBytes(datastreamModeData)[0]
            switch (modeValue) {
              case 0:
                newSettings.datastreamMode = "RES10"
                break
              case 1:
                newSettings.datastreamMode = "RES20"
                break
              case 2:
                newSettings.datastreamMode = "OBM10"
                break
              case 3:
                newSettings.datastreamMode = "OBM20"
                break
            }
          }
        } catch (error) {
          console.warn("Failed to read datastream mode:", error)
        }
      }

      setSettings(newSettings)
      setConnectionProgress("Settings loaded successfully")
    } catch (error) {
      console.error("Failed to load settings:", error)
      if (isMountedRef.current) {
        Alert.alert("Error", "Failed to load device settings")
      }
    }
  }

  const decodeBase64ToString = (base64: string): string => {
    try {
      const bytes = BleManager.decodeBase64ToBytes(base64)
      const nullIndex = bytes.indexOf(0)
      const validBytes = nullIndex >= 0 ? bytes.slice(0, nullIndex) : bytes
      return String.fromCharCode(...validBytes)
    } catch (error) {
      console.error("Decode base64 to string error:", error)
      return ""
    }
  }

  // Update local settings state when user changes a value
  const handleSettingChange = (key: keyof DeviceSettings, value: any) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }))
    setHasUnsavedChanges(true)
  }

  // Save updated settings to device and cache
  const handleSaveSettings = async () => {
    if (permissionsLoading) return // Wait for permissions to load
    if (!permissions.preferencesEdit) {
      Alert.alert("Permission Denied", getPermissionErrorMessage("preferencesEdit"))
      return
    }

    if (connectionState !== "connected") {
      Alert.alert("Error", "Device not connected. Please reconnect and try again.")
      return
    }

    setSaveState("saving")
    setSaveProgress("Saving settings to device...")

    try {
      // Save Asset ID (Friendly Name)
      setSaveProgress("Saving Asset ID...")
      const assetIdBytes = new TextEncoder().encode(settings.assetId.padEnd(15, "\0").substring(0, 15))
      await BleManager.writeCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.FRIENDLY_NAME_UUID,
        assetIdBytes,
      )

      // Save Weight Broadcast setting
      setSaveProgress("Saving weight broadcast setting...")
      const weightBroadcastBytes = new Uint8Array([settings.weightBroadcast ? 1 : 0])
      await BleManager.writeCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.WEIGHT_BROADCAST_UUID,
        weightBroadcastBytes,
      )

      // Save J1939 Baudrate setting
      setSaveProgress("Saving J1939 baudrate...")
      let baudrateValue = 0
      switch (settings.j1939Baudrate) {
        case "auto":
          baudrateValue = 0
          break
        case "250kbps":
          baudrateValue = 1
          break
        case "500kbps":
          baudrateValue = 2
          break
      }
      const baudrateBytes = new Uint8Array([baudrateValue])
      await BleManager.writeCharacteristic(
        device.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.J1939_BAUDRATE_UUID,
        baudrateBytes,
      )

      // Save FSK settings if device supports FSK
      if (device.supportsFsk) {
        // Save FSK Enabled
        setSaveProgress("Saving FSK settings...")
        const fskEnabledBytes = new Uint8Array([settings.fskEnabled ? 1 : 0])
        await BleManager.writeCharacteristic(
          device.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.FSK_ENABLED_UUID,
          fskEnabledBytes,
        )

        // Save Datastream Enabled
        setSaveProgress("Saving datastream settings...")
        const datastreamEnabledBytes = new Uint8Array([settings.datastreamEnabled ? 1 : 0])
        await BleManager.writeCharacteristic(
          device.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.DATASTREAM_ENABLED_UUID,
          datastreamEnabledBytes,
        )

        // Save Datastream Mode
        setSaveProgress("Saving datastream mode...")
        let datastreamModeValue = 0
        switch (settings.datastreamMode) {
          case "RES10":
            datastreamModeValue = 0
            break
          case "RES20":
            datastreamModeValue = 1
            break
          case "OBM10":
            datastreamModeValue = 2
            break
          case "OBM20":
            datastreamModeValue = 3
            break
        }
        const datastreamModeBytes = new Uint8Array([datastreamModeValue])
        await BleManager.writeCharacteristic(
          device.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.DATASTREAM_MODE_UUID,
          datastreamModeBytes,
        )
      }

      setSaveState("success")
      setSaveProgress("Settings saved successfully!")
      setHasUnsavedChanges(false)

      // Clear device cache to force refresh of device data
      setSaveProgress("Updating device cache...")

      // Update local device state immediately with new friendly name
      const updatedDevice: IWeighDevice = {
        ...device,
        friendlyName: settings.assetId.trim(),
        name: settings.assetId.trim() || device.name,
        weightBroadcastEnabled: settings.weightBroadcast,
      }
      setDevice(updatedDevice)

      // Force refresh the device to get updated broadcast status and friendly name
      setSaveProgress("Refreshing device status...")
      try {
        await BleManager.updateDeviceInCache(device.id, updatedDevice)
        const refreshedDevice = await BleManager.refreshDevice(device.id)
        if (refreshedDevice) {
          setDevice(refreshedDevice)
          console.log("Device refreshed after settings save")
        }
      } catch (refreshError) {
        console.warn("Failed to refresh device after settings save:", refreshError)
      }

      Alert.alert("Success", "Device settings have been saved successfully.", [
        {
          text: "OK",
          onPress: () => {
            setSaveState("idle")
            setSaveProgress("")
          },
        },
      ])
    } catch (error) {
      console.error("Save settings error:", error)
      setSaveState("error")
      setSaveProgress("Failed to save settings")
      Alert.alert(
        "Save Failed",
        `Failed to save settings to device: ${error instanceof Error ? error.message : "Unknown error"}. Would you like to retry?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Retry", onPress: () => handleSaveSettings() },
        ],
      )
    }
  }

  // Helper function for graceful connection attempts
  const ensureConnection = async (): Promise<boolean> => {
    if (!device?.id) return false

    try {
      const isConnected = await BleManager.isDeviceConnected(device.id)
      if (!isConnected) {
        console.log(`Silent reconnection attempt for ${device.name}...`)
        await BleManager.connect(device.id)
        console.log(`Silent reconnection successful for ${device.name}`)
      }
      return true
    } catch (error) {
      console.warn(`Silent reconnection failed for ${device.name}:`, error)
      return false
    }
  }

  // Helpers for displaying baudrate and datastream mode
  const getBaudrateDisplayText = (baudrate: string) => {
    switch (baudrate) {
      case "auto":
        return "Auto Detect"
      case "250kbps":
        return "250 kbps"
      case "500kbps":
        return "500 kbps"
      default:
        return "Auto Detect"
    }
  }

  const getDatastreamModeDisplayText = (mode: string) => {
    switch (mode) {
      case "RES10":
        return "RES 10"
      case "RES20":
        return "RES 20"
      case "OBM10":
        return "OBM 10"
      case "OBM20":
        return "OBM 20"
      default:
        return "RES 10"
    }
  }

  const isOnline = device.isOnline !== false

  if (isLoading) {
    return (
      <LoadingScreen
        loadingText="Loading device settings..."
        subtext={connectionProgress}
        containerStyle={styles.loadingContainer}
        textStyle={styles.loadingText}
        subtextStyle={styles.loadingSubtext}
        indicatorColor="#1D4185"
      />
    )
  }

  // Render loading, settings form, save button, and modals
  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Connection Status */}
      <StatusCard
        connectionState={connectionState}
        deviceName={device.name}
        deviceSerial={device.serialNumber}
        connectionProgress={connectionProgress}
        styles={styles}
      />

      {/* Settings Form */}
      {connectionState === "connected" && (
        <View style={styles.settingsCard}>
          <Text style={styles.settingsTitle}>Device Settings</Text>
          <SettingInput
            label="Asset ID"
            description="Friendly name to help identify this device"
            value={settings.assetId}
            onChangeText={(value) => handleSettingChange("assetId", value)}
            placeholder="Enter device name"
            maxLength={15}
            autoCapitalize="words"
            editable={permissions.preferencesEdit}
            styles={styles}
          />
          <SettingSwitch
            label="Weight Broadcast"
            description="Enable real-time weight data in BLE advertisements"
            value={settings.weightBroadcast}
            onValueChange={(value) => handleSettingChange("weightBroadcast", value)}
            trackColor={{ false: "#E5E5E5", true: "#41851d" }}
            thumbColor="#FFFFFF"
            styles={styles}
          />
          <SettingSelect
            label="J1939 Baudrate"
            description="Communication speed for J1939 CAN bus"
            value={settings.j1939Baudrate}
            onPress={() => setShowBaudrateModal(true)}
            displayValue={getBaudrateDisplayText(settings.j1939Baudrate)}
            styles={styles}
          />
          {device.supportsFsk && (
            <>
              <SettingSwitch
                label="FSK Communication"
                description="Enable FSK radio communication between vehicles"
                value={!!settings.fskEnabled}
                onValueChange={(value) => handleSettingChange("fskEnabled", value)}
                trackColor={{ false: "#E5E5E5", true: "#41851d" }}
                thumbColor="#FFFFFF"
                styles={styles}
              />
              <SettingSwitch
                label="Datastream Output"
                description="Enable RS-232 datastream output"
                value={!!settings.datastreamEnabled}
                onValueChange={(value) => handleSettingChange("datastreamEnabled", value)}
                trackColor={{ false: "#E5E5E5", true: "#41851d" }}
                thumbColor="#FFFFFF"
                styles={styles}
              />
              {settings.datastreamEnabled && (
                <SettingSelect
                  label="Datastream Mode"
                  description="Output packet type for datastream"
                  value={settings.datastreamMode || "RES10"}
                  onPress={() => setShowDatastreamModeModal(true)}
                  displayValue={getDatastreamModeDisplayText(settings.datastreamMode ?? "RES10")}
                  styles={styles}
                />
              )}
            </>
          )}
        </View>
      )}

      {/* Save Button */}
      {connectionState === "connected" && (
        <View style={styles.saveSection}>
          <TouchableOpacity
            style={[
              styles.saveButton,
              (!hasUnsavedChanges || !permissions.preferencesEdit) && styles.saveButtonDisabled,
              saveState === "saving" && styles.saveButtonSaving,
            ]}
            onPress={handleSaveSettings}
            disabled={!hasUnsavedChanges || saveState === "saving" || !permissions.preferencesEdit}
          >
            {saveState === "saving" ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.saveButtonText}>
                {!permissions.preferencesEdit ? "Read Only" : "Save Settings"}
              </Text>
            )}
          </TouchableOpacity>
          {saveProgress && <Text style={styles.saveProgressText}>{saveProgress}</Text>}
          {hasUnsavedChanges && <Text style={styles.unsavedChangesText}>You have unsaved changes</Text>}
        </View>
      )}

      {/* Retry Connection */}
      {connectionState === "failed" && (
        <RetryButton onPress={connectAndLoadSettings} />
      )}

      {/* Baudrate Selection Modal */}
      <AppModal
        visible={showBaudrateModal}
        onRequestClose={() => setShowBaudrateModal(false)}
        overlayStyle={styles.modalOverlay}
        contentStyle={styles.modalContent}
      >
        <Text style={styles.modalTitle}>Select J1939 Baudrate</Text>
        <ModalOption
          label="Auto Detect"
          description="Automatically detect the optimal baudrate"
          selected={settings.j1939Baudrate === "auto"}
          onPress={() => {
            handleSettingChange("j1939Baudrate", "auto")
            setShowBaudrateModal(false)
          }}
          optionStyle={[styles.modalOption, settings.j1939Baudrate === "auto" && styles.modalOptionSelected]}
          optionTextStyle={[styles.modalOptionText, settings.j1939Baudrate === "auto" && styles.modalOptionTextSelected]}
          optionDescriptionStyle={styles.modalOptionDescription}
        />
        <ModalOption
          label="250 kbps"
          description="Standard baudrate for most applications"
          selected={settings.j1939Baudrate === "250kbps"}
          onPress={() => {
            handleSettingChange("j1939Baudrate", "250kbps")
            setShowBaudrateModal(false)
          }}
          optionStyle={[styles.modalOption, settings.j1939Baudrate === "250kbps" && styles.modalOptionSelected]}
          optionTextStyle={[styles.modalOptionText, settings.j1939Baudrate === "250kbps" && styles.modalOptionTextSelected]}
          optionDescriptionStyle={styles.modalOptionDescription}
        />
        <ModalOption
          label="500 kbps"
          description="High-speed baudrate for advanced systems"
          selected={settings.j1939Baudrate === "500kbps"}
          onPress={() => {
            handleSettingChange("j1939Baudrate", "500kbps")
            setShowBaudrateModal(false)
          }}
          optionStyle={[styles.modalOption, settings.j1939Baudrate === "500kbps" && styles.modalOptionSelected]}
          optionTextStyle={[styles.modalOptionText, settings.j1939Baudrate === "500kbps" && styles.modalOptionTextSelected]}
          optionDescriptionStyle={styles.modalOptionDescription}
        />
      </AppModal>

      {/* Datastream Mode Selection Modal */}
      <AppModal
        visible={showDatastreamModeModal}
        onRequestClose={() => setShowDatastreamModeModal(false)}
        overlayStyle={styles.modalOverlay}
        contentStyle={styles.modalContent}
      >
        <Text style={styles.modalTitle}>Select Datastream Mode</Text>
        <ModalOption
          label="RES 10"
          description="RES format with 10 resolution"
          selected={settings.datastreamMode === "RES10"}
          onPress={() => {
            handleSettingChange("datastreamMode", "RES10")
            setShowDatastreamModeModal(false)
          }}
          optionStyle={[styles.modalOption, settings.datastreamMode === "RES10" && styles.modalOptionSelected]}
          optionTextStyle={[styles.modalOptionText, settings.datastreamMode === "RES10" && styles.modalOptionTextSelected]}
          optionDescriptionStyle={styles.modalOptionDescription}
        />
        <ModalOption
          label="RES 20"
          description="RES format with 20 resolution"
          selected={settings.datastreamMode === "RES20"}
          onPress={() => {
            handleSettingChange("datastreamMode", "RES20")
            setShowDatastreamModeModal(false)
          }}
          optionStyle={[styles.modalOption, settings.datastreamMode === "RES20" && styles.modalOptionSelected]}
          optionTextStyle={[styles.modalOptionText, settings.datastreamMode === "RES20" && styles.modalOptionTextSelected]}
          optionDescriptionStyle={styles.modalOptionDescription}
        />
        <ModalOption
          label="OBM 10"
          description="OBM format with 10 resolution"
          selected={settings.datastreamMode === "OBM10"}
          onPress={() => {
            handleSettingChange("datastreamMode", "OBM10")
            setShowDatastreamModeModal(false)
          }}
          optionStyle={[styles.modalOption, settings.datastreamMode === "OBM10" && styles.modalOptionSelected]}
          optionTextStyle={[styles.modalOptionText, settings.datastreamMode === "OBM10" && styles.modalOptionTextSelected]}
          optionDescriptionStyle={styles.modalOptionDescription}
        />
        <ModalOption
          label="OBM 20"
          description="OBM format with 20 resolution"
          selected={settings.datastreamMode === "OBM20"}
          onPress={() => {
            handleSettingChange("datastreamMode", "OBM20")
            setShowDatastreamModeModal(false)
          }}
          optionStyle={[styles.modalOption, settings.datastreamMode === "OBM20" && styles.modalOptionSelected]}
          optionTextStyle={[styles.modalOptionText, settings.datastreamMode === "OBM20" && styles.modalOptionTextSelected]}
          optionDescriptionStyle={styles.modalOptionDescription}
        />
      </AppModal>
    </ScrollView>
  )
}

export default SettingsScreen