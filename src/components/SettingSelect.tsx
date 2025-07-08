import React from "react"
import { View, Text, TouchableOpacity } from "react-native"

interface SettingSelectProps {
  label: string
  description?: string
  value: string
  onPress: () => void
  displayValue: string
  styles: any
}

const SettingSelect: React.FC<SettingSelectProps> = ({
  label,
  description,
  value,
  onPress,
  displayValue,
  styles,
}) => (
  <View style={styles.settingItem}>
    <Text style={styles.settingLabel}>{label}</Text>
    {description && <Text style={styles.settingDescription}>{description}</Text>}
    <TouchableOpacity style={styles.selectButton} onPress={onPress}>
      <Text style={styles.selectButtonText}>{displayValue}</Text>
      <Text style={styles.selectButtonArrow}>▼</Text>
    </TouchableOpacity>
  </View>
)

export default SettingSelect
