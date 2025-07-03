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
import { DeviceConfigCache } from "../services/DeviceConfigCache"
import type { DeviceSettings, IWeighDevice } from "../types/Device"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import { styles } from "./styles/SettingStyle"

type SettingsScreenRouteProp = RouteProp<RootStackParamList, "Settings">
type SettingsNavigationProp = StackNavigationProp<RootStackParamList, "Settings">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"
type SaveState = "idle" | "saving" | "success" | "error"

const SettingsScreen = () => {
  const route = useRoute<SettingsScreenRouteProp>()
  const navigation = useNavigation<SettingsNavigationProp>()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)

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

  // Register for device updates when focused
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

    // Disconnect when component unmounts
    return () => {
      isMountedRef.current = false
      if (device?.id) {
        console.log(`SettingsScreen unmounting, disconnecting from device: ${device.name}`)
        BleManager.cancelDeviceOperations(device.id)
        BleManager.disconnect(device.id).catch((error) => {
          console.warn("Failed to disconnect during SettingsScreen cleanup:", error)
        })
      }
    }
  }, [])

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
      await BleManager.connect(device.id, (message, attempt) => {
        setConnectionProgress(`${message}`)
      })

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

  const handleSettingChange = (key: keyof DeviceSettings, value: any) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }))
    setHasUnsavedChanges(true)
  }

  const handleSaveSettings = async () => {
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
      await DeviceConfigCache.clearCache(device.id)
      console.log("Cleared device config cache after settings save")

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
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1D4185" />
        <Text style={styles.loadingText}>Loading device settings...</Text>
        {connectionProgress && <Text style={styles.loadingSubtext}>{connectionProgress}</Text>}
      </View>
    )
  }

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Connection Status */}
      <View style={styles.statusCard}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>Connection Status</Text>
          <View
            style={[
              styles.statusIndicator,
              connectionState === "connected" && styles.statusIndicatorConnected,
              connectionState === "connecting" && styles.statusIndicatorConnecting,
              connectionState === "failed" && styles.statusIndicatorFailed,
            ]}
          />
        </View>
        <Text style={styles.deviceName}>{device.name}</Text>
        <Text style={styles.deviceSerial}>S/N: {device.serialNumber}</Text>
        {connectionProgress && <Text style={styles.progressText}>{connectionProgress}</Text>}
      </View>

      {/* Settings Form */}
      {connectionState === "connected" && (
        <View style={styles.settingsCard}>
          <Text style={styles.settingsTitle}>Device Settings</Text>

          {/* Asset ID (Device Name) */}
          <View style={styles.settingItem}>
            <Text style={styles.settingLabel}>Asset ID</Text>
            <Text style={styles.settingDescription}>Friendly name to help identify this device</Text>
            <TextInput
              style={styles.textInput}
              value={settings.assetId}
              onChangeText={(value) => handleSettingChange("assetId", value)}
              placeholder="Enter device name"
              placeholderTextColor="#6A7283"
              maxLength={15}
              autoCapitalize="words"
            />
          </View>

          {/* Weight Broadcast */}
          <View style={styles.settingItem}>
            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>Weight Broadcast</Text>
                <Text style={styles.settingDescription}>Enable real-time weight data in BLE advertisements</Text>
              </View>
              <Switch
                value={settings.weightBroadcast}
                onValueChange={(value) => handleSettingChange("weightBroadcast", value)}
                trackColor={{ false: "#E5E5E5", true: "#41851d" }}
                thumbColor={settings.weightBroadcast ? "#FFFFFF" : "#6A7283"}
              />
            </View>
          </View>

          {/* J1939 Baudrate */}
          <View style={styles.settingItem}>
            <Text style={styles.settingLabel}>J1939 Baudrate</Text>
            <Text style={styles.settingDescription}>Communication speed for J1939 CAN bus</Text>
            <TouchableOpacity style={styles.selectButton} onPress={() => setShowBaudrateModal(true)}>
              <Text style={styles.selectButtonText}>{getBaudrateDisplayText(settings.j1939Baudrate)}</Text>
              <Text style={styles.selectButtonArrow}>▼</Text>
            </TouchableOpacity>
          </View>

          {/* FSK Settings - only show if device supports FSK */}
          {device.supportsFsk && (
            <>
              {/* FSK Enabled */}
              <View style={styles.settingItem}>
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingLabel}>FSK Communication</Text>
                    <Text style={styles.settingDescription}>Enable FSK radio communication between vehicles</Text>
                  </View>
                  <Switch
                    value={settings.fskEnabled}
                    onValueChange={(value) => handleSettingChange("fskEnabled", value)}
                    trackColor={{ false: "#E5E5E5", true: "#41851d" }}
                    thumbColor={settings.fskEnabled ? "#FFFFFF" : "#6A7283"}
                  />
                </View>
              </View>

              {/* Datastream Enabled */}
              <View style={styles.settingItem}>
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingLabel}>Datastream Output</Text>
                    <Text style={styles.settingDescription}>Enable RS-232 datastream output</Text>
                  </View>
                  <Switch
                    value={settings.datastreamEnabled}
                    onValueChange={(value) => handleSettingChange("datastreamEnabled", value)}
                    trackColor={{ false: "#E5E5E5", true: "#41851d" }}
                    thumbColor={settings.datastreamEnabled ? "#FFFFFF" : "#6A7283"}
                  />
                </View>
              </View>

              {/* Datastream Mode */}
              {settings.datastreamEnabled && (
                <View style={styles.settingItem}>
                  <Text style={styles.settingLabel}>Datastream Mode</Text>
                  <Text style={styles.settingDescription}>Output packet type for datastream</Text>
                  <TouchableOpacity style={styles.selectButton} onPress={() => setShowDatastreamModeModal(true)}>
                    <Text style={styles.selectButtonText}>
                      {getDatastreamModeDisplayText(settings.datastreamMode ?? "RES10")}
                    </Text>
                    <Text style={styles.selectButtonArrow}>▼</Text>
                  </TouchableOpacity>
                </View>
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
              !hasUnsavedChanges && styles.saveButtonDisabled,
              saveState === "saving" && styles.saveButtonSaving,
            ]}
            onPress={handleSaveSettings}
            disabled={!hasUnsavedChanges || saveState === "saving"}
          >
            {saveState === "saving" ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.saveButtonText}>Save Settings</Text>
            )}
          </TouchableOpacity>
          {saveProgress && <Text style={styles.saveProgressText}>{saveProgress}</Text>}
          {hasUnsavedChanges && <Text style={styles.unsavedChangesText}>You have unsaved changes</Text>}
        </View>
      )}

      {/* Retry Connection */}
      {connectionState === "failed" && (
        <View style={styles.retrySection}>
          <TouchableOpacity style={styles.retryButton} onPress={connectAndLoadSettings}>
            <Text style={styles.retryButtonText}>Retry Connection</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Baudrate Selection Modal */}
      <Modal
        visible={showBaudrateModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowBaudrateModal(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowBaudrateModal(false)}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select J1939 Baudrate</Text>

            <TouchableOpacity
              style={[styles.modalOption, settings.j1939Baudrate === "auto" && styles.modalOptionSelected]}
              onPress={() => {
                handleSettingChange("j1939Baudrate", "auto")
                setShowBaudrateModal(false)
              }}
            >
              <Text
                style={[styles.modalOptionText, settings.j1939Baudrate === "auto" && styles.modalOptionTextSelected]}
              >
                Auto Detect
              </Text>
              <Text style={styles.modalOptionDescription}>Automatically detect the optimal baudrate</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalOption, settings.j1939Baudrate === "250kbps" && styles.modalOptionSelected]}
              onPress={() => {
                handleSettingChange("j1939Baudrate", "250kbps")
                setShowBaudrateModal(false)
              }}
            >
              <Text
                style={[styles.modalOptionText, settings.j1939Baudrate === "250kbps" && styles.modalOptionTextSelected]}
              >
                250 kbps
              </Text>
              <Text style={styles.modalOptionDescription}>Standard baudrate for most applications</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalOption, settings.j1939Baudrate === "500kbps" && styles.modalOptionSelected]}
              onPress={() => {
                handleSettingChange("j1939Baudrate", "500kbps")
                setShowBaudrateModal(false)
              }}
            >
              <Text
                style={[styles.modalOptionText, settings.j1939Baudrate === "500kbps" && styles.modalOptionTextSelected]}
              >
                500 kbps
              </Text>
              <Text style={styles.modalOptionDescription}>High-speed baudrate for advanced systems</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Datastream Mode Selection Modal */}
      <Modal
        visible={showDatastreamModeModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDatastreamModeModal(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowDatastreamModeModal(false)}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Datastream Mode</Text>

            <TouchableOpacity
              style={[styles.modalOption, settings.datastreamMode === "RES10" && styles.modalOptionSelected]}
              onPress={() => {
                handleSettingChange("datastreamMode", "RES10")
                setShowDatastreamModeModal(false)
              }}
            >
              <Text
                style={[styles.modalOptionText, settings.datastreamMode === "RES10" && styles.modalOptionTextSelected]}
              >
                RES 10
              </Text>
              <Text style={styles.modalOptionDescription}>RES format with 10 resolution</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalOption, settings.datastreamMode === "RES20" && styles.modalOptionSelected]}
              onPress={() => {
                handleSettingChange("datastreamMode", "RES20")
                setShowDatastreamModeModal(false)
              }}
            >
              <Text
                style={[styles.modalOptionText, settings.datastreamMode === "RES20" && styles.modalOptionTextSelected]}
              >
                RES 20
              </Text>
              <Text style={styles.modalOptionDescription}>RES format with 20 resolution</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalOption, settings.datastreamMode === "OBM10" && styles.modalOptionSelected]}
              onPress={() => {
                handleSettingChange("datastreamMode", "OBM10")
                setShowDatastreamModeModal(false)
              }}
            >
              <Text
                style={[styles.modalOptionText, settings.datastreamMode === "OBM10" && styles.modalOptionTextSelected]}
              >
                OBM 10
              </Text>
              <Text style={styles.modalOptionDescription}>OBM format with 10 resolution</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalOption, settings.datastreamMode === "OBM20" && styles.modalOptionSelected]}
              onPress={() => {
                handleSettingChange("datastreamMode", "OBM20")
                setShowDatastreamModeModal(false)
              }}
            >
              <Text
                style={[styles.modalOptionText, settings.datastreamMode === "OBM20" && styles.modalOptionTextSelected]}
              >
                OBM 20
              </Text>
              <Text style={styles.modalOptionDescription}>OBM format with 20 resolution</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </ScrollView>
  )
}

export default SettingsScreen