import React from "react"
import { View, Text } from "react-native"
import { AxleWeightItemProps } from "../types/ComponentInterfaces"

const AxleWeightItem: React.FC<AxleWeightItemProps> = ({ name, value, valueColor, styles }) => (
  <View style={styles.axleWeightItem}>
    <Text style={styles.axleWeightName}>{name}</Text>
    <Text style={[styles.axleWeightValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
  </View>
)

export default AxleWeightItem
