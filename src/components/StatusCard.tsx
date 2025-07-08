import React from "react"
import { View, Text } from "react-native"

interface StatusCardProps {
  connectionState: "disconnected" | "connecting" | "connected" | "failed"
  deviceName: string
  deviceSerial: string
  connectionProgress?: string
  styles: any
}

const StatusCard: React.FC<StatusCardProps> = ({
  connectionState,
  deviceName,
  deviceSerial,
  connectionProgress,
  styles,
}) => (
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
    <Text style={styles.deviceName}>{deviceName}</Text>
    <Text style={styles.deviceSerial}>S/N: {deviceSerial}</Text>
    {connectionProgress && <Text style={styles.progressText || styles.loadingSubtext}>{connectionProgress}</Text>}
  </View>
)

export default StatusCard
