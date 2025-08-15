import React from "react"
import { View, Text, TouchableOpacity, StyleSheet, Alert } from "react-native"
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
  _getQualityColor: (quality: number) => string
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
  _getQualityColor,
  getTimeSinceLastSeen,
  ribbonWidth,
}) => {
  const { formatWeight } = useWeightFormatter()

  const hasFskLinkedVehicles = parentDevice.fskLinkedVehicles && parentDevice.fskLinkedVehicles.length > 0
  const hasRegularLinkedDevices = linkedDevices.length > 0

  if (!hasRegularLinkedDevices && !hasFskLinkedVehicles) {
    return null
  }

  const renderFskGhostVehicle = (vehicle: any, index: number, isLast: boolean) => {
    const totalWeight = vehicle.weights.reduce((sum: number, w: any) => sum + w.weight, 0)
    const showWeights = parentDevice.weightBroadcastEnabled !== false && totalWeight > 0

    const configuredAxleGroups = vehicle.weights.filter((w: any) => w.weight > 0) || []

    return (
      <TouchableOpacity
        key={`fsk-${vehicle.serialNumber}`}
        style={[
          styles.linkedDeviceCard,
          isLast && styles.lastLinkedCard
        ]}
        onPress={() => {
          Alert.alert(
            "Device Not Connectable",
            `This device is not directly connectable. It receives weight data via FSK from ${parentDevice.serialNumber}. Only viewing weights is available for this device.`,
            [{ text: "OK" }]
          )
        }}
        activeOpacity={0.7}
      >
        <View style={[
          styles.linkedDeviceBadge,
          { width: ribbonWidth - 20 },
          isLast && styles.lastLinkedBadge
        ]}>
          <Text style={styles.badgeText}>iWeigh FSK®{'\n'}TRAILER</Text>
        </View>

        <View style={styles.linkedDeviceContent}>
          <View style={styles.linkedDeviceHeader}>
            <View style={styles.linkedDeviceInfo}>
              <Text style={styles.linkedDeviceName}>
                Trailer {vehicle.rank}
              </Text>
            </View>

          </View>

          <View style={styles.linkedDeviceWeights}>
            {parentDevice.weightBroadcastEnabled === false ? (
              <Text style={styles.weightDisabledText}>WEIGHT BROADCAST DISABLED</Text>
            ) : showWeights ? (
              <View style={styles.weightSection}>
                <View style={styles.weightRow}>
                  <Text style={styles.weightLabel}>GVW: </Text>
                  <Text style={[styles.weightValue, { color: getWeightStatusColor(totalWeight) }]}>
                    {formatWeight(totalWeight)}
                  </Text>
                </View>

                {configuredAxleGroups.length > 0 && (
                  <View style={styles.axleWeights}>
                    {configuredAxleGroups.slice(0, 3).map((axleGroup: any, axleIndex: number) => {
                      const axleWeight = typeof axleGroup.weight === "number" && !isNaN(axleGroup.weight) ? axleGroup.weight : 0

                      let axleName = `Axle ${axleIndex + 1}`
                      if (axleGroup.name?.trim()) {
                        const displayName = AxleGroupsService.getDisplayForValue(axleGroup.name.trim())
                        if (displayName) {
                          axleName = displayName
                        } else {
                          axleName = axleGroup.name.charAt(0).toUpperCase() + axleGroup.name.slice(1)
                        }
                      }

                      return (
                        <View key={`${vehicle.serialNumber}-axle-${axleIndex}`} style={styles.axleWeightItem}>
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
            ) : (
              <Text style={styles.noWeightText}>No weight data</Text>
            )}
          </View>
        </View>
      </TouchableOpacity>
    )
  }

  const renderLinkedDevice = (device: IWeighDevice, index: number, isLast: boolean = false) => {
    const isOnline = device.isOnline !== false

    const deviceTypeDisplay = device.supportsFsk
      ? "iWeigh® FSK"
      : "iWeigh®"

    const scaleTypeDisplay = device.scaleType && device.isConfigured
      ? device.scaleType.toUpperCase()
      : "TRAILER"

    const badgeText = `${deviceTypeDisplay}\n${scaleTypeDisplay}`

    const deviceName = device.friendlyName || device.name || `Device ${device.serialNumber}`
    const gvw = device.gvw || 0
    const hasWeightData = gvw > 0 && device.weightBroadcastEnabled !== false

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
        <View style={[
          styles.linkedDeviceBadge,
          { width: ribbonWidth - 20 },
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

  // Filter FSK ghost vehicles to only show those not already represented by real devices
  const realDeviceSerials = new Set(linkedDevices.map(d => d.serialNumber))
  const ghostVehiclesToShow = parentDevice.fskLinkedVehicles?.filter(v =>
    !realDeviceSerials.has(v.serialNumber)
  ) || []

  // Create combined list of all devices with their ranks for proper sorting
  const allLinkedItems: Array<{ type: 'device' | 'ghost', data: any, rank: string }> = []

  // Add regular devices with their FSK ranks if available
  linkedDevices.forEach(device => {
    // Try to find the rank for this device from FSK data
    const fskVehicle = parentDevice.fskLinkedVehicles?.find(v => v.serialNumber === device.serialNumber)
    const rank = fskVehicle?.rank || 'Z' // Default to 'Z' to sort after ranked items
    allLinkedItems.push({ type: 'device', data: device, rank })
  })

  // Add ghost vehicles
  ghostVehiclesToShow.forEach(vehicle => {
    allLinkedItems.push({ type: 'ghost', data: vehicle, rank: vehicle.rank })
  })

  // Sort all items by rank (A, B, C, etc.)
  const sortedLinkedItems = allLinkedItems.sort((a, b) => {
    return a.rank.localeCompare(b.rank)
  })

  return (
    <View style={styles.linkedAssetsContainer}>
      {sortedLinkedItems.map((item, index) => {
        const isLast = index === sortedLinkedItems.length - 1

        if (item.type === 'device') {
          return renderLinkedDevice(item.data, index, isLast)
        } else {
          return renderFskGhostVehicle(item.data, index, isLast)
        }
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  linkedAssetsContainer: {
    marginLeft: 20,
    marginRight: 10,
    marginTop: 0,
  },
  linkedDeviceCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    marginHorizontal: 0,
    marginVertical: 0,
    elevation: 2,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    minHeight: 60,
    borderRadius: 0,
    borderTopWidth: 0.5,
    borderTopColor: "#E5E5E5",
  },
  lastLinkedCard: {
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
  },
  linkedDeviceBadge: {
    backgroundColor: "#6A7283",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 0,
  },
  lastLinkedBadge: {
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
    paddingVertical: 12,
    paddingHorizontal: 16,
    justifyContent: "space-between",
  },
  linkedDeviceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 4,
  },
  linkedDeviceInfo: {
    flex: 1,
  },
  linkedDeviceName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 1,
  },
  linkedDeviceSignals: {
    marginLeft: 8,
  },
  linkedDeviceWeights: {
    marginTop: 2,
  },
  weightSection: {
    // Container for all weight information
  },
  weightRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 1,
  },
  weightLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
  },
  weightValue: {
    fontSize: 18,
    fontWeight: "700",
  },
  axleWeights: {
    marginTop: 2,
  },
  axleWeightItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 1,
    paddingVertical: 0,
  },
  axleWeightLabel: {
    fontSize: 14,
    color: "#6A7283",
    fontWeight: "500",
  },
  axleWeightValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4185",
    marginLeft: 4,
    flex: 1,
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

  linkedDeviceBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
  },
  linkedDeviceDisabled: {
    fontSize: 12,
    color: "#666",
    fontStyle: "italic",
    textAlign: "center",
    paddingVertical: 8,
  },
  linkedDeviceNoWeight: {
    fontSize: 12,
    color: "#666",
    textAlign: "center",
    paddingVertical: 8,
  },
  linkedAxleInfo: {
    fontSize: 11,
    color: "#666",
    marginTop: 4,
    textAlign: "center",
  },
  linkedDeviceSerial: {
    fontSize: 12,
    color: "#6A7283",
    marginBottom: 2,
  },
  linkedDeviceType: {
    fontSize: 11,
    color: "#6A7283",
    marginBottom: 4,
  },
  axleInfo: {
    fontSize: 11,
    color: "#666",
    marginTop: 4,
    textAlign: "center",
  },
})

export default LinkedAssetsCard
