import React from "react"
import { View, TouchableOpacity, Text } from "react-native"

interface DropdownMenuProps {
  visible: boolean
  onRequestClose: () => void
  overlayStyle?: any
  menuStyle?: any
  children: React.ReactNode
}

const DropdownMenu: React.FC<DropdownMenuProps> = ({ visible, onRequestClose, overlayStyle, menuStyle, children }) => {
  if (!visible) return null
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
      <TouchableOpacity style={overlayStyle} onPress={onRequestClose} activeOpacity={1} />
      <View style={menuStyle}>{children}</View>
    </View>
  )
}

export default DropdownMenu
