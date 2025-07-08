import React from "react"
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native"

interface ModalActionsProps {
  cancelText?: string
  confirmText?: string
  onCancel: () => void
  onConfirm: () => void
  isConfirming?: boolean
  cancelButtonStyle?: any
  confirmButtonStyle?: any
  cancelButtonTextStyle?: any
  confirmButtonTextStyle?: any
  disabled?: boolean
}

const ModalActions: React.FC<ModalActionsProps> = ({
  cancelText = "Cancel",
  confirmText = "Confirm",
  onCancel,
  onConfirm,
  isConfirming = false,
  cancelButtonStyle,
  confirmButtonStyle,
  cancelButtonTextStyle,
  confirmButtonTextStyle,
  disabled = false,
}) => (
  <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center" }}>
    <TouchableOpacity style={cancelButtonStyle} onPress={onCancel}>
      <Text style={cancelButtonTextStyle}>{cancelText}</Text>
    </TouchableOpacity>
    <TouchableOpacity
      style={[confirmButtonStyle, disabled && { opacity: 0.5 }]}
      onPress={onConfirm}
      disabled={disabled}
    >
      {isConfirming ? (
        <ActivityIndicator color="#FFFFFF" size="small" />
      ) : (
        <Text style={confirmButtonTextStyle}>{confirmText}</Text>
      )}
    </TouchableOpacity>
  </View>
)

export default ModalActions
