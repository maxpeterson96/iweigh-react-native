import React from "react"
import { View, Text, TextInput } from "react-native"

interface SettingInputProps {
  label: string
  description?: string
  value: string
  onChangeText: (value: string) => void
  placeholder?: string
  maxLength?: number
  autoCapitalize?: "none" | "sentences" | "words" | "characters"
  styles: any
}

const SettingInput: React.FC<SettingInputProps> = ({
  label,
  description,
  value,
  onChangeText,
  placeholder,
  maxLength,
  autoCapitalize = "none",
  styles,
}) => (
  <View style={styles.settingItem}>
    <Text style={styles.settingLabel}>{label}</Text>
    {description && <Text style={styles.settingDescription}>{description}</Text>}
    <TextInput
      style={styles.textInput}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#6A7283"
      maxLength={maxLength}
      autoCapitalize={autoCapitalize}
    />
  </View>
)

export default SettingInput
