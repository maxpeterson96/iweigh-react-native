"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import {
  View,
  Text,
  ScrollView,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { BleManager } from "../services/BleManager"
import { BleConstants } from "../constants/BleConstants"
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
import { usePermissions, getPermissionErrorMessage } from "../hooks/usePermissions"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import { useCreateDeviceConfigurationMutation } from "../store/apiSlice"
import AxleGroupsService from "../services/AxleGroupsService"

type SettingsScreenRouteProp = RouteProp<RootStackParamList, "Settings">
type SettingsNavigationProp = StackNavigationProp<RootStackParamList, "Settings">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"
type SaveState = "idle" | "saving" | "success" | "error"

// Helper function to format axle group names for device
const formatAxleGroupNameForDevice = (name: string, groupNumber: number, deviceType: 'truck' | 'trailer' | 'tractor' = 'truck'): string => {
  // First try to get the value from the AxleGroupsService
  const serviceValue = AxleGroupsService.getValueForDisplay(name, deviceType)
  if (serviceValue) {
    return serviceValue
  }
  
  // Fall back to legacy mapping for backward compatibility
  const nameMap: { [key: string]: string } = {
    Steer: "steer",
    Lift: "lift",
    Pusher: "pusher",
    Drive: "drive",
    Tag: "tag",
  }
  const baseName = nameMap[name] || name.toLowerCase()
  const paddedNumber = groupNumber.toString().padStart(2, "0")
  return `${baseName}${paddedNumber}`
}

// SettingsScreen: View and update device settings
const SettingsScreen = () => {
  // Imports and setup
  const route = useRoute<SettingsScreenRouteProp>()
  const navigation = useNavigation<SettingsNavigationProp>()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)

  // Use shared device connection (not as owner - DeviceDetailsScreen owns it)
  const {
    device,
    isConnected,
    refresh,
  } = useDeviceConnection(initialDevice, {
    isOwner: false,
    autoConnect: false,
    autoDisconnect: false,
  })

  // Use the connected device or fallback to initial device
  const activeDevice = device || initialDevice

  // State and refs for device connection and settings
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [saveProgress, setSaveProgress] = useState<string>("")
  const [isLoading, setIsLoading] = useState(true)
  const configPollingCleanupRef = useRef<(() => void) | null>(null)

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
  const [refreshing, setRefreshing] = useState(false)

  // Permissions using custom hook
  const { permissions, loading: permissionsLoading } = usePermissions()

  // API mutation hook
  const [createDeviceConfiguration] = useCreateDeviceConfigurationMutation()

  // Transform settings to API configuration format
  const transformSettingsToApiConfiguration = async (
    settings: DeviceSettings, 
    deviceSerial: string, 
    deviceId: string
  ): Promise<{ serial: string; configuration: any }> => {
    // Read actual device values for data_stream_enabled from GATT
    let dataStreamEnabled = false

    try {
      // Read datastream enabled setting from device
      const datastreamValue = await BleManager.readCharacteristic(
        deviceId,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.DATASTREAM_ENABLED_UUID
      )
      if (datastreamValue) {
        const datastreamBytes = BleManager.decodeBase64ToBytes(datastreamValue)
        if (datastreamBytes.length > 0) {
          dataStreamEnabled = datastreamBytes[0] === 1
        }
      }
    } catch (error) {
      console.warn("Failed to read datastream enabled setting from device, using current settings value:", error)
      dataStreamEnabled = settings.datastreamEnabled || false
    }

    // Get device type - ensure we have a valid device type
    const deviceType: 'truck' | 'trailer' | 'tractor' = activeDevice.isConfigured 
      ? (activeDevice.scaleType as 'truck' | 'trailer' | 'tractor' || "truck") 
      : "truck"

    // Read current axle groups and sensors from device
    const sensors: Array<{ type: string; port: number }> = []
    const groups: Array<{ 
      group_name: string; 
      group_number: number; 
      sensor_ports: Array<{ type: string; port: number }> 
    }> = []

    try {
      // Read current axle group configurations from device
      for (let groupNumber = 1; groupNumber <= 7; groupNumber++) {
        try {
          // Read axle group configuration (sensor bitfield)
          const configUuid = BleConstants.getAxleGroupConfigUuid(groupNumber)
          const configValue = await BleManager.readCharacteristic(
            deviceId,
            BleConstants.IWEIGH_SERVICE_UUID,
            configUuid
          )
          
          if (configValue) {
            const configBytes = BleManager.decodeBase64ToBytes(configValue)
            const sensorBitfield = configBytes.length > 0 ? configBytes[0] : 0
            
            // Skip unconfigured axle groups
            if (sensorBitfield === 0) {
              continue
            }

            // Read axle group name
            const nameUuid = BleConstants.getAxleGroupNameUuid(groupNumber)
            const nameValue = await BleManager.readCharacteristic(
              deviceId,
              BleConstants.IWEIGH_SERVICE_UUID,
              nameUuid
            )
            
            let groupName = `axle #${groupNumber}`
            if (nameValue) {
              const nameBytes = BleManager.decodeBase64ToBytes(nameValue)
              const nullIndex = nameBytes.indexOf(0)
              const validBytes = nullIndex >= 0 ? nameBytes.slice(0, nullIndex) : nameBytes
              const deviceName = String.fromCharCode(...validBytes).trim()
              if (deviceName) {
                groupName = deviceName
              }
            }

            // Convert bitfield to individual sensors
            const groupSensors: Array<{ type: string; port: number }> = []
            for (let bit = 0; bit < 8; bit++) {
              if (sensorBitfield & (1 << bit)) {
                let sensorType = "air"
                let portNumber = bit
                
                // Map bitfield positions to sensor types and ports
                if (bit < 3) {
                  sensorType = "air"
                  portNumber = bit // Air ports 0, 1, 2
                } else {
                  sensorType = "mech"
                  portNumber = bit - 3 // Mechanical ports 0, 1, 2, 3
                }
                
                const sensor = { type: sensorType, port: portNumber }
                groupSensors.push(sensor)
                sensors.push(sensor)
              }
            }

            // Add group to API payload
            groups.push({
              group_name: formatAxleGroupNameForDevice(groupName, groupNumber, deviceType),
              group_number: groupNumber - 1, // API uses 0-based indexing
              sensor_ports: groupSensors
            })
          }
        } catch (error) {
          console.warn(`Failed to read axle group ${groupNumber} configuration:`, error)
        }
      }
    } catch (error) {
      console.warn("Failed to read axle group configurations from device:", error)
    }

    const configuration = {
      device_type: deviceType,
      vin: activeDevice.vin,
      asset_id: settings.assetId,
      baudrate: settings.j1939Baudrate,
      weight_display: settings.weightBroadcast,
      sensors,
      groups,
      enw086: deviceSerial.substring(0, 3), // First 3 digits of serial number
      fsk_enabled: settings.fskEnabled,
      data_stream_enabled: dataStreamEnabled
    }

    return { serial: deviceSerial, configuration }
  }

  // No polling needed - SettingsScreen only does initial read and manual refresh
  useFocusEffect(
    useCallback(() => {
      console.log(`SettingsScreen focused for device ${activeDevice.name}`)
      // No continuous polling needed, DeviceDetailsScreen handles that

      return () => {
        console.log(`SettingsScreen unfocused for device ${activeDevice.name}`)
        // No polling to stop
      }
    }, [activeDevice.id, activeDevice.name]),
  )

  useEffect(() => {
    loadSettingsData()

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

  const loadSettingsData = async () => {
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

      setConnectionState("connected")
      setConnectionProgress("Connection ready")

      // Load current settings from device using direct GATT read (no cache)
      await loadDeviceSettings()
    } catch (error) {
      console.error("Connection error:", error)
      setConnectionState("failed")
      setConnectionProgress("Connection failed")
      if (isMountedRef.current) {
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
              onPress: () => loadSettingsData()
            }
          ]
        )
      }
    } finally {
      setIsLoading(false)
    }
  }

  const loadDeviceSettings = async () => {
    try {
      setConnectionProgress("Reading device settings...")

      // Use direct GATT read to get settings-relevant characteristics (no cache)
      const settingsData = await BleManager.readSettingsScreenData(
        activeDevice.id,
        (message, attempt) => {
          // Show more user-friendly messages for settings screen
          if (message.includes("Reading settings screen data")) {
            setConnectionProgress("Loading settings...")
          } else if (message.includes("Almost there")) {
            setConnectionProgress("Almost ready...")
          } else if (message.includes("taking longer")) {
            setConnectionProgress("Still loading settings...")
          } else {
            setConnectionProgress(message)
          }
        }
      )

      // Update settings state with GATT data
      const newSettings = {
        assetId: settingsData.assetId,
        weightBroadcast: settingsData.weightBroadcast,
        j1939Baudrate: settingsData.j1939Baudrate,
        fskEnabled: settingsData.fskEnabled || false,
        datastreamEnabled: settingsData.datastreamEnabled || false,
        datastreamMode: settingsData.datastreamMode || "RES10",
      }

      setSettings(newSettings)
      setConnectionProgress("Settings loaded successfully")
      
      // Note: Don't start config polling here - it's handled by connection logic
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
    setSaveProgress("Saving settings...")

    try {
      // First, save configuration to API
      console.log("Saving settings configuration to API...")
      const apiPayload = await transformSettingsToApiConfiguration(
        settings, 
        activeDevice.serialNumber || activeDevice.id, 
        activeDevice.id
      )
      console.log("Settings API payload:", JSON.stringify(apiPayload, null, 2))
      
      try {
        const apiResult = await createDeviceConfiguration(apiPayload).unwrap()
        console.log("Settings configuration saved to API successfully:", apiResult)
      } catch (apiError) {
        console.error("Failed to save settings configuration to API:", apiError)
        throw new Error(`Failed to save settings to server: ${apiError instanceof Error ? apiError.message : "Unknown error"}`)
      }
      
      // Only proceed to save to device if API call was successful
      console.log("API save successful, proceeding to save settings to device...")
      setSaveProgress("Saving settings to device...")

      // Save Asset ID (Friendly Name)
      setSaveProgress("Saving Asset ID...")
      const assetIdBytes = new TextEncoder().encode(settings.assetId.padEnd(15, "\0").substring(0, 15))
      await BleManager.writeCharacteristic(
        activeDevice.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.FRIENDLY_NAME_UUID,
        assetIdBytes,
        (message, attempt) => {
          setSaveProgress(`${message}`)
        },
      )

      // Save Weight Broadcast setting
      setSaveProgress("Saving weight broadcast setting...")
      const weightBroadcastBytes = new Uint8Array([settings.weightBroadcast ? 1 : 0])
      await BleManager.writeCharacteristic(
        activeDevice.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.WEIGHT_BROADCAST_UUID,
        weightBroadcastBytes,
        (message, attempt) => {
          setSaveProgress(`${message}`)
        },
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
        activeDevice.id,
        BleConstants.IWEIGH_SERVICE_UUID,
        BleConstants.J1939_BAUDRATE_UUID,
        baudrateBytes,
        (message, attempt) => {
          setSaveProgress(`${message}`)
        },
      )

      // Save FSK settings if device supports FSK
      if (activeDevice.supportsFsk) {
        // Save FSK Enabled
        setSaveProgress("Saving FSK settings...")
        const fskEnabledBytes = new Uint8Array([settings.fskEnabled ? 1 : 0])
        await BleManager.writeCharacteristic(
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.FSK_ENABLED_UUID,
          fskEnabledBytes,
          (message, attempt) => {
            setSaveProgress(`${message}`)
          },
        )

        // Save Datastream Enabled
        setSaveProgress("Saving datastream settings...")
        const datastreamEnabledBytes = new Uint8Array([settings.datastreamEnabled ? 1 : 0])
        await BleManager.writeCharacteristic(
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.DATASTREAM_ENABLED_UUID,
          datastreamEnabledBytes,
          (message, attempt) => {
            setSaveProgress(`${message}`)
          },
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
          activeDevice.id,
          BleConstants.IWEIGH_SERVICE_UUID,
          BleConstants.DATASTREAM_MODE_UUID,
          datastreamModeBytes,
          (message, attempt) => {
            setSaveProgress(`${message}`)
          },
        )
      }

      setSaveState("success")
      setSaveProgress("Settings saved successfully!")
      setHasUnsavedChanges(false)

      // Clear device cache to force refresh of device data
      setSaveProgress("Updating device cache...")

      // Update local device state immediately with all changed settings
      const updatedDevice: IWeighDevice = {
        ...activeDevice,
        friendlyName: settings.assetId.trim(),
        name: settings.assetId.trim() || activeDevice.name,
        weightBroadcastEnabled: settings.weightBroadcast,
        isFskEnabled: settings.fskEnabled,
      }

      // Force clear the device cache and update with new settings
      setSaveProgress("Refreshing device status...")
      try {
        // Update the device in cache with new settings - this will trigger callbacks
        await BleManager.updateDeviceInCache(activeDevice.id, updatedDevice)
        
        // Also refresh the global device list for scan screen
        await BleManager.refreshDevices()
        
        console.log("Device cache updated after settings save")
      } catch (refreshError) {
        console.warn("Failed to refresh device after settings save:", refreshError)
      }

      // Refresh the shared device connection before showing the alert
      // This ensures DeviceDetailsScreen has updated data when user navigates back
      try {
        if (refresh) {
          await refresh()
          console.log("Shared device connection refreshed after settings save")
        }
      } catch (refreshError) {
        console.warn("Failed to refresh shared connection:", refreshError)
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

  const isOnline = activeDevice.isOnline !== false

  // Refresh settings data from device when user pulls to refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await loadDeviceSettings()
    } catch (error) {
      console.error("Refresh failed:", error)
    } finally {
      setRefreshing(false)
    }
  }, [])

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
        deviceName={activeDevice.name}
        deviceSerial={activeDevice.serialNumber}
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
          {activeDevice.supportsFsk && (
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