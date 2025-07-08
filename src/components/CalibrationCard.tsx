import React from "react"
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native"

interface CalibrationCardProps {
  title: string
  value: string
  onPress: () => void
  disabled: boolean
  buttonText: string
  buttonStyle: any
  buttonTextStyle: any
  isCalibrating?: boolean
  children?: React.ReactNode
  styles: any
}

const CalibrationCard: React.FC<CalibrationCardProps> = ({
  title,
  value,
  onPress,
  disabled,
  buttonText,
  buttonStyle,
  buttonTextStyle,
  isCalibrating,
  children,
  styles,
}) => (
  <View style={styles.calibrationCard}>
    <View style={styles.calibrationCardHeader}>
      <Text style={styles.calibrationCardTitle}>{title}</Text>
    </View>
    <View style={styles.calibrationCardContent}>
      <Text style={styles.calibrationCardValue}>{value}</Text>
      <TouchableOpacity style={buttonStyle} onPress={onPress} disabled={disabled}>
        <Text style={buttonTextStyle}>{buttonText}</Text>
      </TouchableOpacity>
      {isCalibrating && (
        <View style={styles.calibratingBadge}>
          <ActivityIndicator size="small" color="#1D4185" />
          <Text style={styles.calibratingText}>Calibrating</Text>
        </View>
      )}
      {children}
    </View>
  </View>
)

export default CalibrationCard
