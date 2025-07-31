import React from "react"
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native"

interface LinkedVehicleCardProps {
  linkedVehicle: any
  isUnlinking: boolean
  onUnlink: () => void
  formatWeight: (weightInKg: number, options?: { showUnit?: boolean; decimals?: number }) => string
  styles: any
}

const LinkedVehicleCard: React.FC<LinkedVehicleCardProps> = ({ linkedVehicle, isUnlinking, onUnlink, formatWeight, styles }) => (
  <View style={styles.linkedVehicleCard}>
    <View style={styles.linkedVehicleHeader}>
      <View style={styles.linkedVehicleInfo}>
        <Text style={styles.linkedVehicleName}>
          {linkedVehicle.device?.name || `Trailer ${linkedVehicle.serialNumber}`}
        </Text>
        <Text style={styles.linkedVehicleSerial}>S/N: {linkedVehicle.serialNumber}</Text>
      </View>
      <View style={styles.linkedVehicleActions}>
        <View
          style={[
            styles.statusBadge,
            linkedVehicle.isConnected ? styles.statusOnline : styles.statusOffline,
          ]}
        >
          <Text
            style={[styles.statusText, { color: linkedVehicle.isConnected ? "#FFFFFF" : "#FFFFFF" }]}
          >
            {linkedVehicle.isConnected ? "ONLINE" : "OFFLINE"}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.unlinkButton, isUnlinking && styles.unlinkButtonDisabled]}
          onPress={onUnlink}
          disabled={isUnlinking}
        >
          {isUnlinking ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.unlinkButtonText}>UNLINK</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
    {linkedVehicle.device && (
      <View style={styles.linkedVehicleDetails}>
        <Text style={styles.linkedVehicleType}>{linkedVehicle.device.scaleType.toUpperCase()}</Text>
        {linkedVehicle.device.gvw > 0 && (
          <Text style={styles.linkedVehicleWeight}>
            Weight: {formatWeight(linkedVehicle.device.gvw, { showUnit: true })}
          </Text>
        )}
      </View>
    )}
  </View>
)

export default LinkedVehicleCard
