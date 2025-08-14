import React from "react"
import { View, Text, TouchableOpacity, StyleSheet } from "react-native"
import SignalBars from "./SignalBars"
import { useWeightFormatter } from "../hooks/useWeightFormatter"
import AxleGroupsService from "../services/AxleGroupsService"
import type { IWeighDevice } from "../types/Device"

interface LinkedAssetsCardProps {
  parentDevice: IWeighDevice
  linkedDevices: IWeighDevice[]
  onDevicePress: (device: IWeighDevice) => void
  getSignalBars: (rssi: number) => boolean[]
  getSignalColor: (rssi: number) => string
  getWeightStatusColor: (weight: number) => string
  getQualityColor: (quality: number) => string
  getTimeSinceLastSeen: (lastSeen?: number) => string
  ribbonWidth: number
}

const LinkedAssetsCard: React.FC<LinkedAssetsCardProps> = ({
  parentDevice,
  linkedDevices,
  onDevicePress,
  getSignalBars,
  getSignalColor,
  getWeightStatusColor,
  getQualityColor,
  getTimeSinceLastSeen,
  ribbonWidth,
}) => {
  const { formatWeight } = useWeightFormatter()

  if (linkedDevices.length === 0) {
    return null
  }

  console.log("scan_screen", `Rendering LinkedAssetsCard for ${parentDevice.serialNumber} with ${linkedDevices.length} linked devices:`,
    linkedDevices.map(d => ({ serial: d.serialNumber, name: d.name, isOnline: d.isOnline, axleGroups: d.axleGroups?.length }))
  )

  const renderLinkedDevice = (device: IWeighDevice, index: number) => {
    const isLast = index === linkedDevices.length - 1
    const isOnline = device.isOnline !== false

    // Get device type display text - show full type with scale type
    const deviceTypeDisplay = device.supportsFsk
      ? "iWeigh® FSK"
      : device.deviceType === "QuickWeigh"
        ? "QuickWeigh®"
        : "iWeigh®"

    const scaleTypeDisplay = device.scaleType && device.isConfigured
      ? device.scaleType.toUpperCase()
      : "TRAILER"

    // Always show device type and scale type for linked devices
    const badgeText = `${deviceTypeDisplay}\n${scaleTypeDisplay}`

    const deviceName = device.friendlyName || device.name || `Device ${device.serialNumber}`
    const gvw = device.gvw || 0
    const hasWeightData = gvw > 0 && device.weightBroadcastEnabled !== false

    // Get configured axle groups (filter out default "Axle X" names)
    const configuredAxleGroups = device.axleGroups?.filter(
      (axleGroup) =>
        axleGroup &&
        axleGroup.name &&
        typeof axleGroup.name === "string" &&
        axleGroup.name.trim() &&
        !axleGroup.name.match(/^Axle \d+$/i) &&
        !axleGroup.name.match(/^axle #\d*$/i),
    ) || []

    return (
      <TouchableOpacity
        key={device.id}
        style={[
          styles.linkedDeviceCard,
          isLast && styles.lastLinkedCard
        ]}
        onPress={() => onDevicePress(device)}
        activeOpacity={0.7}
      >
        {/* Left badge - right edge aligned with parent badge */}
        <View style={[
          styles.linkedDeviceBadge,
          { width: ribbonWidth - 20 }, // Reduce width by inset amount to maintain right edge alignment
          isLast && styles.lastLinkedBadge,
          !isOnline && styles.offlineBadge
        ]}>
          <Text style={styles.badgeText}>{badgeText}</Text>
          {!isOnline && (
            <Text style={styles.offlineIndicator}>●</Text>
          )}
        </View>

        {/* Device content */}
        <View style={styles.linkedDeviceContent}>
          {/* Header row */}
          <View style={styles.linkedDeviceHeader}>
            <View style={styles.linkedDeviceInfo}>
              <Text style={[styles.linkedDeviceName, !isOnline && styles.offlineText]}>
                {deviceName}
              </Text>
            </View>

            {/* Signal strength */}
            <View style={styles.linkedDeviceSignals}>
              {isOnline && (
                <SignalBars
                  bars={getSignalBars(device.rssi || -100)}
                  color={getSignalColor(device.rssi || -100)}
                />
              )}
            </View>
          </View>

          {/* Weight information */}
          <View style={styles.linkedDeviceWeights}>
            {device.weightBroadcastEnabled === false ? (
              <Text style={styles.weightDisabledText}>WEIGHT BROADCAST DISABLED</Text>
            ) : hasWeightData ? (
              <View style={styles.weightSection}>
                <View style={styles.weightRow}>
                  <Text style={styles.weightLabel}>GVW: </Text>
                  <Text style={[styles.weightValue, { color: getWeightStatusColor(gvw) }]}>
                    {formatWeight(gvw)}
                  </Text>
                </View>

                {/* Axle Group Weights - no quality indicators */}
                {configuredAxleGroups.length > 0 && (
                  <View style={styles.axleWeights}>
                    {configuredAxleGroups.slice(0, 3).map((axleGroup, axleIndex) => {
                      const axleWeight = typeof axleGroup.weight === "number" && !isNaN(axleGroup.weight) ? axleGroup.weight : 0

                      // Try to convert device value to display name using AxleGroupsService
                      let axleName = `Axle ${axleIndex + 1}` // fallback
                      if (axleGroup.name?.trim()) {
                        // First try to get display name from AxleGroupsService
                        const displayName = AxleGroupsService.getDisplayForValue(axleGroup.name.trim())
                        if (displayName) {
                          axleName = displayName
                        } else {
                          // Fall back to capitalizing the existing name
                          axleName = axleGroup.name.charAt(0).toUpperCase() + axleGroup.name.slice(1)
                        }
                      }

                      return (
                        <View key={`${device.id}-axle-${axleIndex}`} style={styles.axleWeightItem}>
                          <Text style={styles.axleWeightLabel}>{axleName}: </Text>
                          <Text style={[styles.axleWeightValue, { color: getWeightStatusColor(axleWeight) }]}>
                            {axleWeight > 0 ? formatWeight(axleWeight) : formatWeight(0)}
                          </Text>
                        </View>
                      )
                    })}
                    {configuredAxleGroups.length > 3 && (
                      <Text style={styles.moreAxlesText}>+{configuredAxleGroups.length - 3} more</Text>
                    )}
                  </View>
                )}
              </View>
            ) : isOnline ? (
              <Text style={styles.noWeightText}>No weight data</Text>
            ) : (
              <Text style={styles.offlineText}>
                Offline - {getTimeSinceLastSeen(device.lastSeen)}
              </Text>
            )}
          </View>
        </View>
      </TouchableOpacity>
    )
  }

  return (
    <View style={styles.linkedAssetsContainer}>
      {linkedDevices.map(renderLinkedDevice)}
    </View>
  )
}

const styles = StyleSheet.create({
  linkedAssetsContainer: {
    // Position trailer card with inset on both sides to show attachment to truck
    marginLeft: 20, // Inset from left to show attachment
    marginRight: 20, // Inset from right to match left side
    marginTop: 0, // No overlap - attach directly to truck card bottom
  },
  linkedDeviceCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    marginHorizontal: 0,
    marginVertical: 0,
    elevation: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 1,
    minHeight: 60, // Reduced height to compress cards
    borderRadius: 0, // No border radius on linked cards
    borderTopWidth: 0.5,
    borderTopColor: "#E5E5E5",
  },
  lastLinkedCard: {
    // Only the last card gets bottom rounded corners
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
  },
  linkedDeviceBadge: {
    // Width is set dynamically via inline style to match parent ribbon
    backgroundColor: "#6A7283", // Gray for trailers
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 6, // Reduced padding to compress
    paddingHorizontal: 4,
    borderRadius: 0, // No border radius
  },
  lastLinkedBadge: {
    // Only the last badge gets bottom left rounded corner
    borderBottomLeftRadius: 12,
  },
  offlineBadge: {
    backgroundColor: "#9E9E9E",
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 12,
  },
  offlineIndicator: {
    color: "#FF6B6B",
    fontSize: 8,
    marginTop: 2,
  },
  linkedDeviceContent: {
    flex: 1,
    paddingVertical: 12, // Match truck card vertical padding (slightly compressed)
    paddingHorizontal: 16, // Match truck card horizontal padding
    justifyContent: "space-between",
  },
  linkedDeviceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 4, // Slightly more space for better separation
  },
  linkedDeviceInfo: {
    flex: 1,
  },
  linkedDeviceName: {
    fontSize: 16, // Slightly smaller
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 1, // Reduced margin
  },
  linkedDeviceSignals: {
    marginLeft: 8, // Reduced margin
  },
  linkedDeviceWeights: {
    marginTop: 2, // Reduced margin
  },
  weightSection: {
    // Container for all weight information
  },
  weightRow: {
    flexDirection: "row",
    alignItems: "baseline", // Match truck card alignment
    marginBottom: 1, // Minimal margin to compress height
  },
  weightLabel: {
    fontSize: 16,
    fontWeight: "600", // Match truck card weight label
    color: "#1D4185", // Match truck card color
  },
  weightValue: {
    fontSize: 18,
    fontWeight: "700", // Match truck card weight value
  },
  axleWeights: {
    marginTop: 2, // Reduced margin
  },
  axleWeightItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 1, // Reduced margin
    paddingVertical: 0, // Remove padding
  },
  axleWeightLabel: {
    fontSize: 14,
    color: "#6A7283",
    fontWeight: "500",
    // Remove minWidth to allow labels to be closer to values
  },
  axleWeightValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4185", // Match truck card color
    marginLeft: 4, // Small gap between label and value
    flex: 1, // Take remaining space
  },
  moreAxlesText: {
    fontSize: 12,
    color: "#6A7283",
    fontStyle: "italic",
    marginTop: 2,
  },
  weightDisabledText: {
    fontSize: 12,
    color: "#FF6B6B",
    fontWeight: "600",
    textAlign: "center",
    paddingVertical: 8,
  },
  noWeightText: {
    fontSize: 12,
    color: "#6A7283",
    fontStyle: "italic",
    textAlign: "center",
    paddingVertical: 8,
  },
  offlineText: {
    color: "#6A7283",
    opacity: 0.7,
    fontSize: 12,
    textAlign: "center",
    paddingVertical: 8,
  },
})

export default LinkedAssetsCard
