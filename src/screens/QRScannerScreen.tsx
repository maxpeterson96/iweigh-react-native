import React, { useState } from "react"
import { View, Text, StyleSheet, TouchableOpacity, Alert } from "react-native"
import { useNavigation } from "@react-navigation/native"
import { StackNavigationProp } from "@react-navigation/stack"
import QRCodeScanner from "../components/QRCodeScanner"
import { BleManager } from "../services/BleManager"
import type { RootStackParamList } from "../../App"

type NavigationProp = StackNavigationProp<RootStackParamList>

// QR Scanner screen with full camera functionality
const QRScannerScreen = () => {
  const [isScanning, setIsScanning] = useState(false)
  const navigation = useNavigation<NavigationProp>()

  const handleQRCodeScanned = (serialNumber: string) => {
    console.log('QRScannerScreen: QR Code scanned, serial number:', serialNumber)
    
    // Find device with matching serial number
    const discoveredDevices = BleManager.getDiscoveredDevices()
    console.log('QRScannerScreen: Available devices:', discoveredDevices.map(d => ({
      name: d.name,
      serialNumber: d.serialNumber,
      id: d.id,
      isOnline: d.isOnline
    })))
    
    const matchingDevice = discoveredDevices.find(device => 
      device.serialNumber === serialNumber
    )

    if (matchingDevice) {
      console.log('QRScannerScreen: Device found:', matchingDevice.name, 'ID:', matchingDevice.id, 'Online:', matchingDevice.isOnline)
      
      // Check if device is online before navigating
      if (matchingDevice.isOnline !== false) {
        // Device is online, navigate to its details
        console.log('QRScannerScreen: Device is online, navigating to details')
        navigation.navigate("DeviceDetails", { device: matchingDevice })
      } else {
        // Device is offline
        console.log('QRScannerScreen: Device is offline')
        Alert.alert(
          "Device Not Found",
          `Device with serial number ${serialNumber} is not in range or not found.`,
          [{ text: "OK" }]
        )
      }
    } else {
      // Device not found
      console.log('QRScannerScreen: Device not found with serial number:', serialNumber)
      Alert.alert(
        "Device Not Found",
        `Device with serial number ${serialNumber} is not in range or not found.`,
        [{ text: "OK" }]
      )
    }
  }

  const startScanning = () => {
    console.log('QRScannerScreen: Starting QR scanner')
    setIsScanning(true)
  }

  const stopScanning = () => {
    console.log('QRScannerScreen: Stopping QR scanner')
    setIsScanning(false)
  }

  return (
    <View style={styles.container}>
      {!isScanning ? (
        <View style={styles.placeholderContainer}>
          <Text style={styles.placeholderTitle}>QR Scanner</Text>
          <Text style={styles.placeholderSubtitle}>
            Scan Air-Weigh QR codes to quickly access device information
          </Text>
          <TouchableOpacity style={styles.scanButton} onPress={startScanning}>
            <Text style={styles.scanButtonText}>Start Scanning</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <QRCodeScanner
          isVisible={isScanning}
          onQRCodeScanned={handleQRCodeScanned}
          onClose={stopScanning}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  placeholderContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 32,
  },
  placeholderTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: "#1F2937",
    marginTop: 16,
    marginBottom: 8,
  },
  placeholderSubtitle: {
    fontSize: 16,
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 24,
  },
  scanButton: {
    backgroundColor: "#1D4185",
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 8,
    marginTop: 24,
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  scanButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
})

export default QRScannerScreen
