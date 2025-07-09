import React from "react"
import { View, Text } from "react-native"

interface InfoRowProps {
  label: string
  value: string | number | React.ReactNode
  rowStyle?: any
  labelStyle?: any
  valueStyle?: any
}

const InfoRow: React.FC<InfoRowProps> = ({ label, value, rowStyle, labelStyle, valueStyle }) => (
  <View style={rowStyle}>
    <Text style={labelStyle}>{label}</Text>
    <Text style={valueStyle}>{value}</Text>
  </View>
)

export default InfoRow
