import React from "react"
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native"
import { useWeightFormatter } from "../hooks/useWeightFormatter"

interface NearbyTrailerCardProps {
  trailer: any
  isLinking: boolean
  onLink: () => void
  getSignalBars: (rssi: number) => boolean[]
  getSignalColor: (rssi: number) => string
  styles: any
}

const NearbyTrailerCard: React.FC<NearbyTrailerCardProps> = ({
  trailer,
  isLinking,
  onLink,
  getSignalBars,
  getSignalColor,
  styles,
}) => {
  const { formatWeight } = useWeightFormatter()

  return (
  <TouchableOpacity
    style={[styles.nearbyTrailerCard, isLinking && styles.nearbyTrailerCardDisabled]}
    onPress={onLink}
    disabled={isLinking}
  >
    <View style={styles.nearbyTrailerHeader}>
      <View style={styles.nearbyTrailerInfo}>
        <Text style={styles.nearbyTrailerName}>{trailer.name}</Text>
        <Text style={styles.nearbyTrailerSerial}>S/N: {trailer.serialNumber}</Text>
        <Text style={styles.nearbyTrailerType}>{trailer.scaleType.toUpperCase()}</Text>
      </View>
      <View style={styles.nearbyTrailerActions}>
        <View style={styles.signalBars}>
          {getSignalBars(trailer.rssi || -100).map((active, barIndex) => (
            <View
              key={barIndex}
              style={[
                styles.signalBar,
                { height: (barIndex + 1) * 2 + 3 },
                active && { backgroundColor: getSignalColor(trailer.rssi || -100) },
              ]}
            />
          ))}
        </View>
        <View style={[styles.linkButton, isLinking && styles.linkButtonDisabled]}>
          {isLinking ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.linkButtonText}>LINK</Text>
          )}
        </View>
      </View>
    </View>
    {trailer.gvw > 0 && (
      <View style={styles.nearbyTrailerDetails}>
        <Text style={styles.nearbyTrailerWeight}>
          Current Weight: {formatWeight(trailer.gvw)}
        </Text>
      </View>
    )}
  </TouchableOpacity>
  )
}

export default NearbyTrailerCard
