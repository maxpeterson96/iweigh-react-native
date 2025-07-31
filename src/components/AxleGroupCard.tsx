import React from "react"
import { View, Text, TouchableOpacity } from "react-native"
import AxleGroupsService from "../services/AxleGroupsService"

interface AxleGroupCardProps {
  axleGroup: any
  onEdit: () => void
  onRemove: () => void
  getSensorDisplayText: (sensors: any[]) => string
  styles: any
}

const AxleGroupCard: React.FC<AxleGroupCardProps> = ({ axleGroup, onEdit, onRemove, getSensorDisplayText, styles }) => {
  return (
    <View style={styles.axleGroupCard}>
      <View style={styles.axleGroupHeader}>
        <View style={styles.axleGroupInfo}>
          <Text style={styles.axleGroupTitle}>Axle Group {axleGroup.groupNumber}</Text>
          <Text style={styles.axleGroupName}>{AxleGroupsService.getDisplayForValue(axleGroup.name) || axleGroup.name}</Text>
        </View>
        <View style={styles.axleGroupActions}>
          <TouchableOpacity style={styles.editButton} onPress={onEdit}>
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.removeButton} onPress={onRemove}>
            <Text style={styles.removeButtonText}>×</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.sensorInfo}>
        <Text style={styles.sensorLabel}>Sensors:</Text>
        <Text style={styles.sensorText}>{getSensorDisplayText(axleGroup.sensors)}</Text>
        <Text style={styles.sensorBitfield}>(0x{axleGroup.sensorBitfield.toString(16).padStart(2, "0")})</Text>
      </View>
    </View>
  )
}

export default AxleGroupCard
