import React from "react"
import { View, Text } from "react-native"

interface SensorCardProps {
  groupNumber: number
  name: string
  sensors: string[]
  styles: any
}

const SensorCard: React.FC<SensorCardProps> = ({ groupNumber, name, sensors, styles }) => (
  <View style={styles.sensorCard}>
    <View style={styles.sensorHeader}>
      <Text style={styles.sensorTitle}>Group {groupNumber}</Text>
      <Text style={styles.sensorName}>{name}</Text>
    </View>
    <View style={styles.sensorDetails}>
      <Text style={styles.sensorLabel}>Sensors:</Text>
      <View style={styles.sensorList}>
        {sensors.map((sensorName, index) => (
          <View key={index} style={styles.sensorChip}>
            <Text style={styles.sensorChipText}>{sensorName}</Text>
          </View>
        ))}
      </View>
    </View>
  </View>
)

export default SensorCard
