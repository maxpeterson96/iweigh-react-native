import React, { useState, useEffect } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Alert, Dimensions } from 'react-native'
import { Camera, useCameraDevices, useCodeScanner } from 'react-native-vision-camera'

interface QRCodeScannerProps {
  isVisible: boolean
  onQRCodeScanned: (serialNumber: string) => void
  onClose: () => void
}

const QRCodeScanner: React.FC<QRCodeScannerProps> = ({ isVisible, onQRCodeScanned, onClose }) => {
  const [hasPermission, setHasPermission] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const devices = useCameraDevices()
  const device = devices.find(d => d.position === 'back')

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: (codes) => {
      if (isProcessing) {
        console.log('QR Scanner: Already processing a code, ignoring...')
        return
      }

      if (codes.length > 0 && codes[0].value) {
        const qrValue = codes[0].value
        console.log('QR Scanner: Code detected:', qrValue)
        
        setIsProcessing(true)
        
        const serialNumber = extractSerialFromQR(qrValue)
        console.log('QR Scanner: Extracted serial number:', serialNumber)
        
        if (serialNumber) {
          console.log('QR Scanner: Valid serial number found, calling callback')
          onQRCodeScanned(serialNumber)
          onClose()
        } else {
          console.log('QR Scanner: Invalid QR code format')
          Alert.alert(
            'Invalid QR Code',
            'This QR code does not contain a valid device serial number.',
            [{ 
              text: 'OK',
              onPress: () => {
                console.log('QR Scanner: Alert dismissed, ready for next scan')
                setIsProcessing(false)
              }
            }]
          )
        }
      } else {
        console.log('QR Scanner: No valid codes detected in scan result')
      }
    },
  })

  const extractSerialFromQR = (qrValue: string): string | null => {
    try {
      console.log('QR Scanner: Parsing QR value:', qrValue)
      
      // Convert to lowercase for URL parsing since QR codes might be in uppercase
      const normalizedQrValue = qrValue.toLowerCase()
      console.log('QR Scanner: Normalized QR value:', normalizedQrValue)
      
      // Expected format: "https://awcloud.air-weigh.com/QRSCAN?ACTION=VIEW&DESTINATION=IWEIGH&PAYLOAD=00400010"
      const url = new URL(normalizedQrValue)
      
      console.log('QR Scanner: URL hostname:', url.hostname)
      console.log('QR Scanner: URL pathname:', url.pathname)
      
      // Check if this is the expected Air-Weigh QR code
      if (!url.hostname.includes('awcloud.air-weigh.com') || !url.pathname.includes('qrscan')) {
        console.log('QR Scanner: Not an Air-Weigh QR code')
        return null
      }
      
      const payload = url.searchParams.get('payload') || url.searchParams.get('PAYLOAD')
      console.log('QR Scanner: PAYLOAD parameter:', payload)
      console.log('QR Scanner: PAYLOAD length:', payload?.length)
      console.log('QR Scanner: PAYLOAD characters:', payload ? payload.split('').map(c => `'${c}' (${c.charCodeAt(0)})`).join(', ') : 'no payload')
      
      // Clean the payload by removing all non-alphanumeric characters
      const cleanPayload = payload?.replace(/[^a-zA-Z0-9]/g, '')
      console.log('QR Scanner: Clean PAYLOAD:', cleanPayload)
      console.log('QR Scanner: Clean PAYLOAD length:', cleanPayload?.length)
      
      // Serial number is always 8 digits
      if (cleanPayload && cleanPayload.length === 8) {
        const result = cleanPayload.toUpperCase()
        console.log('QR Scanner: Valid payload extracted:', result)
        return result
      }
      
      console.log('QR Scanner: Invalid payload format - should be exactly 8 alphanumeric characters')
      return null
    } catch (error) {
      console.log('QR Scanner: Error parsing QR code:', error)
      // Invalid URL format
      return null
    }
  }

  const requestCameraPermission = async () => {
    try {
      const permission = await Camera.requestCameraPermission()
      
      if (permission === 'granted') {
        setHasPermission(true)
      } else {
        Alert.alert(
          'Camera Permission Required',
          'Please allow camera access to scan QR codes.',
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
      console.log('QR Scanner: Scanner became visible, resetting processing state')
      setIsProcessing(false)
      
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
        <View style={styles.permissionContent}>
          <View style={styles.permissionCard}>
            <Text style={styles.permissionTitle}>Camera Access Required</Text>
            <Text style={styles.permissionMessage}>
              Please allow camera access to scan QR codes for device lookup.
            </Text>
            <TouchableOpacity style={styles.primaryButton} onPress={requestCameraPermission}>
              <Text style={styles.primaryButtonText}>Grant Permission</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={onClose}>
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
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
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeButtonText}>✕</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.scanArea}>
          <View style={styles.scanFrame}>
            <View style={styles.scanCorner} />
            <View style={[styles.scanCorner, styles.scanCornerTopRight]} />
            <View style={[styles.scanCorner, styles.scanCornerBottomLeft]} />
            <View style={[styles.scanCorner, styles.scanCornerBottomRight]} />
          </View>
        </View>
        <View style={styles.footer}>
          <View style={styles.instructionCard}>
            <Text style={styles.instructionTitle}>QR Code Scanner</Text>
            <Text style={styles.instructionText}>
              • Point camera at Air-Weigh QR code{'\n'}
              • Keep QR code centered in the frame{'\n'}
              • Ensure good lighting for best results
            </Text>
          </View>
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
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
  },
  closeButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '600',
  },
  scanArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  scanFrame: {
    width: width * 0.7,
    height: width * 0.7,
    position: 'relative',
  },
  scanCorner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: '#1D4185',
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
  },
  scanCornerTopRight: {
    top: 0,
    right: 0,
    left: 'auto',
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderLeftWidth: 0,
  },
  scanCornerBottomLeft: {
    bottom: 0,
    top: 'auto',
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderTopWidth: 0,
  },
  scanCornerBottomRight: {
    bottom: 0,
    right: 0,
    top: 'auto',
    left: 'auto',
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 0,
    borderLeftWidth: 0,
  },
  footer: {
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  instructionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    width: '100%',
    shadowColor: '#1D4185',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  instructionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1D4185',
    marginBottom: 8,
  },
  instructionText: {
    fontSize: 14,
    color: '#6A7283',
    lineHeight: 20,
  },
  // Permission modal styles
  permissionContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    paddingHorizontal: 20,
  },
  permissionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    width: '100%',
    maxWidth: 320,
    shadowColor: '#1D4185',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
    alignItems: 'center',
  },
  permissionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1D4185',
    marginBottom: 12,
    textAlign: 'center',
  },
  permissionMessage: {
    fontSize: 16,
    color: '#6A7283',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  primaryButton: {
    backgroundColor: '#1D4185',
    borderRadius: 8,
    paddingVertical: 16,
    paddingHorizontal: 24,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#E5E5E5',
    borderRadius: 8,
    paddingVertical: 16,
    paddingHorizontal: 24,
    width: '100%',
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1D4185',
  },
})

export default QRCodeScanner
