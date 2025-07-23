import React from "react"
import { View, Text, TextInput } from "react-native"
import { SettingInputProps } from "../types/ComponentInterfaces"

const SettingInput: React.FC<SettingInputProps> = ({
  label,
  description,
  value,
  onChangeText,
  placeholder,
  maxLength,
  autoCapitalize = "none",
  editable = true,
  styles,
}) => (
  <View style={styles.settingItem}>
    <Text style={styles.settingLabel}>{label}</Text>
    {description && <Text style={styles.settingDescription}>{description}</Text>}
    <TextInput
      style={[styles.textInput, !editable && styles.textInputDisabled]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#6A7283"
      maxLength={maxLength}
      autoCapitalize={autoCapitalize}
      editable={editable}
    />
  </View>
)

export default SettingInput
