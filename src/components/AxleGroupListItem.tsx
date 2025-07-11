import React from "react"
import { View, Text, TouchableOpacity } from "react-native"
import { AxleGroupListItemProps } from "../types/ComponentInterfaces"

const AxleGroupListItem: React.FC<AxleGroupListItemProps> = ({
  group,
  selected,
  onPress,
  disabled,
  getCalibrationStatus,
  getCalibrationStatusColor,
  styles,
}) => (
  <TouchableOpacity
    style={[
      styles.axleGroupItem,
      selected && styles.axleGroupItemSelected,
    ]}
    onPress={onPress}
    disabled={disabled}
  >
    <View style={styles.axleGroupItemHeader}>
      <Text style={styles.axleGroupItemTitle}>Group {group.groupNumber}</Text>
      <View style={[styles.statusDot, { backgroundColor: getCalibrationStatusColor(group) }]} />
    </View>
    <Text style={styles.axleGroupItemName}>{group.name}</Text>
    <Text style={styles.axleGroupItemStatus}>{getCalibrationStatus(group)}</Text>
    {group.isCalibrating && (
      <View style={styles.calibratingBadge}>
        <Text style={styles.calibratingText}>Calibrating</Text>
      </View>
    )}
  </TouchableOpacity>
)

export default AxleGroupListItem
