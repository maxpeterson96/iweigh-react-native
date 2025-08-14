import React from "react"
import { View, Text, TouchableOpacity } from "react-native"
import SignalBars from "./SignalBars"

interface DeviceCardProps {
  device: any
  isFavorite: boolean
  isOnline: boolean
  ribbon: string
  ribbonWidth: number
  onPress: () => void
  onToggleFavorite: (event: any) => void
  styles: any
  getSignalBars: (rssi: number) => boolean[]
  getSignalColor: (rssi: number) => string
  getWeightStatusColor: (weight: number) => string
  getQualityColor: (quality: number) => string
  getTimeSinceLastSeen: (lastSeen?: number) => string
  children?: React.ReactNode
  hasLinkedDevices?: boolean
}

const DeviceCard: React.FC<DeviceCardProps> = ({
  device,
  isFavorite,
  isOnline,
  ribbon,
  ribbonWidth,
  onPress,
  onToggleFavorite,
  styles,
  getSignalBars,
  getSignalColor,
  getWeightStatusColor,
  getQualityColor,
  getTimeSinceLastSeen,
  children,
  hasLinkedDevices = false,
}) => {

  return (
    <TouchableOpacity
      style={[
        styles.deviceCard,
        !isOnline && styles.deviceCardOffline,
        isFavorite && styles.deviceCardFavorite,
        hasLinkedDevices && styles.deviceCardWithLinkedDevices
      ]}
      onPress={onPress}
    >
      {/* Left Ribbon */}
      <View style={[
        styles.deviceRibbon,
        { width: ribbonWidth },
        hasLinkedDevices && styles.deviceRibbonWithLinkedDevices
      ]}>
        <Text style={[styles.ribbonText, styles.ribbonBrand]}>{ribbon}</Text>
      </View>
      <View style={[styles.deviceContent, { paddingLeft: ribbonWidth + 16 }]}>
        {children}
      </View>
    </TouchableOpacity>
  )
}

export default DeviceCard
