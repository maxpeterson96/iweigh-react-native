"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import { View, Text, ScrollView, TouchableOpacity, Dimensions, Alert } from "react-native"
import { useRoute, useNavigation, useFocusEffect } from "@react-navigation/native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BleManager } from "../services/BleManager"
import { useDeviceConnection } from "../hooks/useDeviceConnection"
import { useWeightFormatter } from "../hooks/useWeightFormatter"
import type { RootStackParamList } from "../../App"
import type { StackNavigationProp } from "@react-navigation/stack"
import type { RouteProp } from "@react-navigation/native"
import type { DeviceDiagnostics } from "../types/Device"
import { styles } from "./styles/DiagnosticsStyle"
import LoadingScreen from "../components/LoadingScreen"
import StatusCard from "../components/StatusCard"
import InfoRow from "../components/InfoRow"

type DiagnosticsScreenRouteProp = RouteProp<RootStackParamList, "Diagnostics">
type DiagnosticsNavigationProp = StackNavigationProp<RootStackParamList, "Diagnostics">

type ConnectionState = "disconnected" | "connecting" | "connected" | "failed"

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

const DiagnosticsScreen = () => {
  const route = useRoute<DiagnosticsScreenRouteProp>()
  const navigation = useNavigation<DiagnosticsNavigationProp>()
  const insets = useSafeAreaInsets()
  const { device: initialDevice } = route.params
  const isMountedRef = useRef(true)
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const configuredAxleGroupsRef = useRef<{ groupNumber: number; enabledSensors: number[] }[]>([])
  const { formatWeight } = useWeightFormatter()

  // Use shared device connection (not as owner - DeviceDetailsScreen owns it)
  const {
    device,
    isConnected,
  } = useDeviceConnection(initialDevice, {
    isOwner: false,
    autoConnect: false,
    autoDisconnect: false,
  })

  // Keep latest connection state in a ref to avoid stale closure in setInterval
  const isConnectedRef = useRef<boolean>(isConnected)
  useEffect(() => {
    isConnectedRef.current = isConnected
  }, [isConnected])

  // Use the connected device or fallback to initial device
  const activeDevice = device || initialDevice

  const [diagnostics, setDiagnostics] = useState<DeviceDiagnostics | null>(null)
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected")
  const [connectionProgress, setConnectionProgress] = useState<string>("")
  const [isLoading, setIsLoading] = useState(true)
  const [isPolling, setIsPolling] = useState(false)
  const [configuredAxleGroups, setConfiguredAxleGroups] = useState<{ groupNumber: number; enabledSensors: number[] }[]>([])

  // Focus/unfocus handling with polling management
  useFocusEffect(
    useCallback(() => {
      console.log(`[DiagnosticsScreen] Screen focused for device ${activeDevice.name}`)
      
      return () => {
        console.log(`[DiagnosticsScreen] Screen unfocused for device ${activeDevice.name}`)
        stopPolling()
      }
    }, [activeDevice.id, activeDevice.name]),
  )

  useEffect(() => {
    console.log(`[DiagnosticsScreen] Component mounted for device: ${activeDevice.name}`)
    loadDiagnosticsData()

    return () => {
      console.log(`[DiagnosticsScreen] Component unmounting for device: ${activeDevice.name}`)
      isMountedRef.current = false
      stopPolling()
      if (activeDevice?.id) {
        console.log(`[DiagnosticsScreen] Cancelling operations for device: ${activeDevice.name}`)
        BleManager.cancelDeviceOperations(activeDevice.id)
      }
    }
  }, [activeDevice?.id])

  const startPolling = (configuredGroupsOverride?: { groupNumber: number; enabledSensors: number[] }[]) => {
    const groupsToUse = configuredGroupsOverride || configuredAxleGroups
    console.log("[DiagnosticsScreen] startPolling called - configuredAxleGroups.length:", configuredAxleGroups.length)
    console.log("[DiagnosticsScreen] startPolling called - groupsToUse.length:", groupsToUse.length)
    console.log("[DiagnosticsScreen] startPolling called - pollingIntervalRef.current:", !!pollingIntervalRef.current)
    console.log("[DiagnosticsScreen] startPolling called - groupsToUse:", groupsToUse)
    
    if (pollingIntervalRef.current || groupsToUse.length === 0) {
      console.log("[DiagnosticsScreen] startPolling exiting early - already polling or no configured axle groups")
      return // Already polling or no configured axle groups
    }

    console.log("[DiagnosticsScreen] Starting 1-second lightweight polling for diagnostics data")
    setIsPolling(true)
    
    pollingIntervalRef.current = setInterval(() => {
      // Use ref to get latest connection state, avoiding stale closure
      if (isMountedRef.current && isConnectedRef.current) {
        console.log("[DiagnosticsScreen] Polling lightweight diagnostics data...")
        pollLightweightDiagnostics()
      }
    }, 1000) as unknown as NodeJS.Timeout
  }

  const pollLightweightDiagnostics = async () => {
    try {
      const pollingData = await BleManager.readDiagnosticsPollingData(
        activeDevice.id,
        activeDevice.rssi || -100,
        configuredAxleGroupsRef.current
      )

      // Update only the polled values in the existing diagnostics data
      if (diagnostics) {
        const updatedDiagnostics = {
          ...diagnostics,
          signalStrength: pollingData.signalStrength,
          axleGroups: diagnostics.axleGroups.map(existingGroup => {
            const polledGroup = pollingData.axleGroups.find(g => g.groupNumber === existingGroup.groupNumber)
            if (polledGroup) {
              return {
                ...existingGroup,
                weight: polledGroup.weight,
                ratio: polledGroup.ratio,
                offset: polledGroup.offset,
                sensors: existingGroup.sensors.map(existingSensor => {
                  const polledSensor = polledGroup.sensors.find(s => s.sensorNumber === existingSensor.sensorNumber)
                  if (polledSensor) {
                    return {
                      ...existingSensor,
                      currentAdc: polledSensor.currentAdc,
                      ratio: polledSensor.ratio,
                    }
                  }
                  return existingSensor
                })
              }
            }
            return existingGroup
          })
        }
        setDiagnostics(updatedDiagnostics)
      }
    } catch (error) {
      console.warn("[DiagnosticsScreen] Failed to poll lightweight diagnostics:", error)
      // Don't show error alerts for polling failures to avoid spam
    }
  }

  const stopPolling = () => {
    if (pollingIntervalRef.current) {
      console.log("[DiagnosticsScreen] Stopping diagnostics polling")
      clearInterval(pollingIntervalRef.current)
      pollingIntervalRef.current = null
      setIsPolling(false)
    }
  }

  // Load diagnostics data from shared device connection
  const loadDiagnosticsData = async (isPollingUpdate = false) => {
    if (!isPollingUpdate) {
      setConnectionState("connecting")
      setConnectionProgress("Waiting for device connection...")
    }

    try {
      // Wait for shared connection to be established (don't trigger new connection)
      let retryCount = 0
      const maxRetries = 10 // Wait up to 5 seconds (500ms * 10)
      
      while (!isConnected && retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 500))
        retryCount++
        if (!isPollingUpdate) {
          setConnectionProgress(`Waiting for connection... (${retryCount}/${maxRetries})`)
        }
      }

      if (!isConnected) {
        setConnectionState("failed")
        if (!isPollingUpdate) {
          setConnectionProgress("Connection failed")
        }
        throw new Error("Device connection not available. Please ensure device is connected from Device Details screen.")
      }

      setConnectionState("connected")
      if (!isPollingUpdate) {
        setConnectionProgress("Loading diagnostics data...")
      }

      await loadDiagnosticsInformation(isPollingUpdate)
      
      // Note: startPolling() is now called from within loadDiagnosticsInformation() after configuredAxleGroups is set
    } catch (error) {
      console.error("[DiagnosticsScreen] Connection error:", error)
      setConnectionState("failed")
      if (!isPollingUpdate) {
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
              onPress: () => loadDiagnosticsData()
            }
          ]
        )
      }
    } finally {
      if (!isPollingUpdate) {
        setIsLoading(false)
      }
    }
  }

  const loadDiagnosticsInformation = async (isPollingUpdate = false) => {
    try {
      console.log("[DiagnosticsScreen] Loading diagnostics information...")
      
      if (!isPollingUpdate) {
        setConnectionProgress("Reading device information...")
      }

      // Always use the full diagnostics method for initial load and periodic full refreshes
      // The lightweight polling is handled separately in pollLightweightDiagnostics
      const diagnosticsData = await BleManager.readDeviceDiagnostics(
        activeDevice.id,
        activeDevice.serialNumber,
        activeDevice.vin || "",
        activeDevice.rssi || -100,
        (message, attempt) => {
          if (!isPollingUpdate) {
            setConnectionProgress(message)
          }
        }
      )

      setDiagnostics(diagnosticsData)

      // Store configured axle groups for lightweight polling
      if (!isPollingUpdate) {
        const configuredGroups = diagnosticsData.axleGroups.map(group => ({
          groupNumber: group.groupNumber,
          enabledSensors: group.enabledSensors
        }))
        console.log(`[DiagnosticsScreen] Raw diagnosticsData.axleGroups:`, diagnosticsData.axleGroups)
        console.log(`[DiagnosticsScreen] Mapped configuredGroups:`, configuredGroups)
        setConfiguredAxleGroups(configuredGroups)
        configuredAxleGroupsRef.current = configuredGroups // Update ref for immediate access in polling
        console.log(`[DiagnosticsScreen] Stored configuration for ${configuredGroups.length} axle groups for polling`)
        
        // Start polling after configuredAxleGroups is set (but state update is async, so pass configuredGroups directly)
        if (configuredGroups.length > 0 && !pollingIntervalRef.current) {
          console.log(`[DiagnosticsScreen] Starting polling with ${configuredGroups.length} configured axle groups`)
          startPolling(configuredGroups)
        }
      }
      
      if (!isPollingUpdate) {
        setConnectionProgress("Diagnostics data loaded successfully")
      }

      console.log(`[DiagnosticsScreen] Successfully loaded diagnostics for ${diagnosticsData.axleGroups.length} axle groups`)
    } catch (error) {
      console.error("[DiagnosticsScreen] Failed to load diagnostics information:", error)
      if (!isPollingUpdate && isMountedRef.current) {
        Alert.alert("Error", "Failed to load diagnostics information")
      }
    }
  }

  const getSensorTypeName = (sensorNumber: number): string => {
    switch (sensorNumber) {
      case 1: return "Air Sensor #1"
      case 2: return "Air Sensor #2"
      case 3: return "Air Sensor #3"
      case 4: return "Mechanical Sensor #1"
      case 5: return "Mechanical Sensor #2"
      case 6: return "Mechanical Sensor #3"
      case 7: return "Mechanical Sensor #4"
      default: return `Sensor #${sensorNumber}`
    }
  }

  const isOnline = activeDevice.isOnline !== false

  if (isLoading) {
    return (
      <LoadingScreen
        loadingText="Loading diagnostics data..."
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
          deviceName={activeDevice.name}
          deviceSerial={activeDevice.serialNumber}
          connectionProgress={isPolling ? "Polling weights, ADC values, ratio & offset..." : connectionProgress}
          styles={styles}
        />

        {connectionState === "connected" && diagnostics && (
          <>
            <View style={styles.infoCard}>
              <Text style={styles.cardTitle}>Device Diagnostics</Text>

              <InfoRow 
                label="Serial Number" 
                value={diagnostics.serialNumber} 
                rowStyle={styles.infoRow} 
                labelStyle={styles.infoLabel} 
                valueStyle={styles.infoValue} 
              />
              <InfoRow 
                label="Firmware Version" 
                value={diagnostics.firmwareVersion || "Unknown"} 
                rowStyle={styles.infoRow} 
                labelStyle={styles.infoLabel} 
                valueStyle={styles.infoValue} 
              />
              <InfoRow 
                label="Signal Strength" 
                value={`${diagnostics.signalStrength} dBm`} 
                rowStyle={styles.infoRow} 
                labelStyle={styles.infoLabel} 
                valueStyle={styles.infoValue} 
              />
              <InfoRow 
                label="VIN" 
                value={diagnostics.vin || "Not Set"} 
                rowStyle={styles.infoRow} 
                labelStyle={styles.infoLabel} 
                valueStyle={styles.infoValue} 
              />
            </View>

            {diagnostics.axleGroups.length === 0 ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardTitle}>Sensor Diagnostics</Text>
                <View style={styles.emptyState}>
                  <Text style={styles.emptyStateText}>No configured axle groups</Text>
                  <Text style={styles.emptyStateSubtext}>
                    Configure axle groups in sensor setup to view diagnostics
                  </Text>
                </View>
              </View>
            ) : (
              diagnostics.axleGroups.map((axleGroup) => (
                <View key={axleGroup.groupNumber} style={styles.infoCard}>
                  <Text style={styles.cardTitle}>
                    {axleGroup.name} (Group {axleGroup.groupNumber})
                  </Text>

                  <InfoRow 
                    label="Weight" 
                    value={formatWeight(axleGroup.weight)} 
                    rowStyle={styles.infoRow} 
                    labelStyle={styles.infoLabel} 
                    valueStyle={styles.infoValue} 
                  />
                  <InfoRow 
                    label="Ratio" 
                    value={axleGroup.ratio.toFixed(6)} 
                    rowStyle={styles.infoRow} 
                    labelStyle={styles.infoLabel} 
                    valueStyle={styles.infoValue} 
                  />
                  <InfoRow 
                    label="Offset" 
                    value={axleGroup.offset.toFixed(2)} 
                    rowStyle={styles.infoRow} 
                    labelStyle={styles.infoLabel} 
                    valueStyle={styles.infoValue} 
                  />
                  <InfoRow 
                    label="Enabled Sensors" 
                    value={axleGroup.enabledSensors.map(s => getSensorTypeName(s)).join(", ")} 
                    rowStyle={styles.infoRow} 
                    labelStyle={styles.infoLabel} 
                    valueStyle={styles.infoValue} 
                  />

                  {axleGroup.sensors.map((sensor) => (
                    <View key={sensor.sensorNumber} style={styles.sensorCard}>
                      <Text style={styles.sensorTitle}>{getSensorTypeName(sensor.sensorNumber)}</Text>
                      
                      <View style={styles.sensorDataGrid}>
                        <View style={styles.sensorDataRow}>
                          <View style={styles.sensorDataItem}>
                            <Text style={styles.sensorDataLabel}>Current ADC</Text>
                            <Text style={styles.sensorDataValue}>{sensor.currentAdc}</Text>
                          </View>
                          <View style={styles.sensorDataItem}>
                            <Text style={styles.sensorDataLabel}>Heavy Cal</Text>
                            <Text style={styles.sensorDataValue}>{formatWeight(sensor.heavyCalWeight)}</Text>
                          </View>
                        </View>
                        
                        <View style={styles.sensorDataRow}>
                          <View style={styles.sensorDataItem}>
                            <Text style={styles.sensorDataLabel}>Empty Cal</Text>
                            <Text style={styles.sensorDataValue}>{formatWeight(sensor.emptyCalWeight)}</Text>
                          </View>
                          <View style={styles.sensorDataItem}>
                            <Text style={styles.sensorDataLabel}>Heavy ADC</Text>
                            <Text style={styles.sensorDataValue}>{sensor.heavyAdc}</Text>
                          </View>
                        </View>
                        
                        <View style={styles.sensorDataRow}>
                          <View style={styles.sensorDataItem}>
                            <Text style={styles.sensorDataLabel}>Empty ADC</Text>
                            <Text style={styles.sensorDataValue}>{sensor.emptyAdc}</Text>
                          </View>
                          <View style={styles.sensorDataItem}>
                            <Text style={styles.sensorDataLabel}>Ratio</Text>
                            <Text style={styles.sensorDataValue}>{sensor.ratio.toFixed(6)}</Text>
                          </View>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </View>
  )
}

export default DiagnosticsScreen
