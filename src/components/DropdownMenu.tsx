import React from "react"
import { Modal, TouchableOpacity, View } from "react-native"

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
    <Modal visible={visible} transparent animationType="none" onRequestClose={onRequestClose}>
      <TouchableOpacity style={[{ flex: 1 }, overlayStyle]} onPress={onRequestClose} activeOpacity={1} />
      <View style={[{ position: "absolute", zIndex: 9999 }, menuStyle]}>{children}</View>
    </Modal>
  )
}

export default DropdownMenu
