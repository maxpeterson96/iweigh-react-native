import React from "react"
import { View, Text } from "react-native"
import { InfoRowProps } from "../types/ComponentInterfaces"

const InfoRow: React.FC<InfoRowProps> = ({ label, value, rowStyle, labelStyle, valueStyle }) => (
  <View style={rowStyle}>
    <Text style={labelStyle}>{label}</Text>
    <Text style={valueStyle}>{value}</Text>
  </View>
)

export default InfoRow
