import React, { useState, useEffect } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Alert, Dimensions } from 'react-native'
import { Camera, useCameraDevices, useCodeScanner } from 'react-native-vision-camera'

interface VinScannerProps {
  isVisible: boolean
  onVinScanned: (vin: string) => void
  onClose: () => void
}

const VinScanner: React.FC<VinScannerProps> = ({ isVisible, onVinScanned, onClose }) => {
  const [hasPermission, setHasPermission] = useState(false)
  const devices = useCameraDevices()
  const device = devices.find(d => d.position === 'back')

  const codeScanner = useCodeScanner({
    codeTypes: ['code-128', 'code-39', 'pdf-417', 'data-matrix'],
    onCodeScanned: (codes) => {
      if (codes.length > 0 && codes[0].value && codes[0].value.length === 17) {
        const potentialVin = codes[0].value.toUpperCase()
        if (validateVIN(potentialVin)) {
          onVinScanned(potentialVin)
          onClose()
        }
      }
    },
  })

  const validateVIN = (vin: string): boolean => {
    const cleanVin = vin.replace(/\s/g, "").toUpperCase()
    if (cleanVin.length !== 17) return false
    const invalidChars = /[IOQ]/
    if (invalidChars.test(cleanVin)) return false
    const validChars = /^[0-9A-HJ-NPR-Z]+$/
    if (!validChars.test(cleanVin)) return false
    
    // Check digit validation
    const weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]
    const transliteration: { [key: string]: number } = {
      'A': 1, 'B': 2, 'C': 3, 'D': 4, 'E': 5, 'F': 6, 'G': 7, 'H': 8,
      'J': 1, 'K': 2, 'L': 3, 'M': 4, 'N': 5, 'P': 7, 'R': 9,
      'S': 2, 'T': 3, 'U': 4, 'V': 5, 'W': 6, 'X': 7, 'Y': 8, 'Z': 9
    }
    
    let sum = 0
    for (let i = 0; i < 17; i++) {
      const char = cleanVin[i]
      const value = isNaN(Number(char)) ? transliteration[char] : Number(char)
      sum += value * weights[i]
    }
    
    const remainder = sum % 11
    const expectedCheckDigit = remainder === 10 ? 'X' : remainder.toString()
    
    return cleanVin[8] === expectedCheckDigit
  }

  const requestCameraPermission = async () => {
    try {
      const permission = await Camera.requestCameraPermission()
      
      if (permission === 'granted') {
        setHasPermission(true)
      } else {
        Alert.alert(
          'Camera Permission Required',
          'Please allow camera access to scan VIN barcodes.',
          [{ text: 'OK', onPress: onClose }]
        )
      }
    } catch (error) {
      console.error('Error requesting camera permission:', error)
      Alert.alert(
        'Permission Error',
        'Unable to request camera permission.',
        [{ text: 'OK', onPress: onClose }]
      )
    }
  }

  useEffect(() => {
    if (isVisible) {
      const checkPermission = async () => {
        const permission = Camera.getCameraPermissionStatus()
        if (permission === 'granted') {
          setHasPermission(true)
        } else {
          requestCameraPermission()
        }
      }
      checkPermission()
    }
  }, [isVisible])

  if (!isVisible) {
    return null
  }

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <Text style={styles.message}>Camera permission is required to scan VIN barcodes.</Text>
          <TouchableOpacity style={styles.button} onPress={requestCameraPermission}>
            <Text style={styles.buttonText}>Grant Permission</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {device != null && hasPermission && (
        <Camera
          style={styles.camera}
          device={device}
          isActive={isVisible}
          codeScanner={codeScanner}
        />
      )}
      <View style={styles.overlay}>
        <View style={styles.header}>
          <Text style={styles.headerText}>Scan VIN Barcode</Text>
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeButtonText}>✕</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.scanArea}>
          <View style={styles.scanFrame} />
        </View>
        <View style={styles.footer}>
          <Text style={styles.instructionText}>
            Position the VIN barcode within the frame to scan
          </Text>
        </View>
      </View>
    </View>
  )
}

const { width, height } = Dimensions.get('window')

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'black',
    zIndex: 1000,
  },
  camera: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  headerText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  closeButton: {
    padding: 10,
  },
  closeButtonText: {
    color: 'white',
    fontSize: 24,
    fontWeight: 'bold',
  },
  scanArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanFrame: {
    width: width * 0.8,
    height: 100,
    borderWidth: 2,
    borderColor: '#00ff00',
    backgroundColor: 'transparent',
  },
  footer: {
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingVertical: 30,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  instructionText: {
    color: 'white',
    fontSize: 16,
    textAlign: 'center',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    paddingHorizontal: 40,
  },
  message: {
    color: 'white',
    fontSize: 18,
    textAlign: 'center',
    marginBottom: 30,
  },
  button: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 8,
    marginBottom: 15,
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  cancelButton: {
    backgroundColor: 'transparent',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#666',
  },
  cancelButtonText: {
    color: '#666',
    fontSize: 16,
  },
})

export default VinScanner
