import React from "react"
import { View, Text } from "react-native"

interface AxleWeightItemProps {
  name: string
  value: string
  valueColor?: string
  styles: any
}

const AxleWeightItem: React.FC<AxleWeightItemProps> = ({ name, value, valueColor, styles }) => (
  <View style={styles.axleWeightItem}>
    <Text style={styles.axleWeightName}>{name}</Text>
    <Text style={[styles.axleWeightValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
  </View>
)

export default AxleWeightItem
