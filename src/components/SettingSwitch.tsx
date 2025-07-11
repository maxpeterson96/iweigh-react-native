import React from "react"
import { View, Text, Switch } from "react-native"
import { SettingSwitchProps } from "../types/ComponentInterfaces"

const SettingSwitch: React.FC<SettingSwitchProps> = ({
  label,
  description,
  value,
  onValueChange,
  trackColor = { false: "#E5E5E5", true: "#41851d" },
  thumbColor = "#FFFFFF",
  styles,
}) => (
  <View style={styles.settingItem}>
    <View style={styles.settingRow}>
      <View style={styles.settingInfo}>
        <Text style={styles.settingLabel}>{label}</Text>
        {description && <Text style={styles.settingDescription}>{description}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={trackColor}
        thumbColor={value ? thumbColor : "#6A7283"}
      />
    </View>
  </View>
)

export default SettingSwitch
