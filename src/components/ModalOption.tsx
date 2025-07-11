import React from "react"
import { View, Text, TouchableOpacity } from "react-native"
import { ModalOptionProps } from "../types/ComponentInterfaces"

const ModalOption: React.FC<ModalOptionProps> = ({
  label,
  description,
  selected = false,
  onPress,
  optionStyle,
  optionTextStyle,
  optionDescriptionStyle,
}) => (
  <TouchableOpacity style={optionStyle} onPress={onPress}>
    <Text style={optionTextStyle}>{label}</Text>
    {description && <Text style={optionDescriptionStyle}>{description}</Text>}
  </TouchableOpacity>
)

export default ModalOption
