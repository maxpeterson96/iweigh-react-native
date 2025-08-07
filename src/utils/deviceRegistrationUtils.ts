import { Alert } from 'react-native'
import type { IWeighDevice } from '../types/Device'

export interface DeviceRegistrationOptions {
  registerDevice: (serialNumber: string) => { unwrap: () => Promise<void> }
  onSuccess?: (device: IWeighDevice) => void
  onError?: (error: unknown, device: IWeighDevice) => void
  displayToast?: (message: string) => void
}

/**
 * Shared utility function for registering a device
 *
 * @param device - The device to register (can be from device or initialDevice)
 * @param options - Configuration options for registration
 * @returns Promise<boolean> - true if registration was successful, false otherwise
 */
export const registerDeviceUtil = async (
  device: IWeighDevice | null | undefined,
  options: DeviceRegistrationOptions
): Promise<boolean> => {
  if (!device?.serialNumber) {
    console.warn("DEVICE_REGISTRATION", "Cannot register device - no serial number", {
      device: device
    })
    return false
  }

  console.log("DEVICE_REGISTRATION", "Starting device registration", {
    serialNumber: device.serialNumber,
    deviceName: device.name
  })

  try {
    await options.registerDevice(device.serialNumber).unwrap()
    
    console.log("DEVICE_REGISTRATION", "Device registered successfully", {
      serialNumber: device.serialNumber,
      deviceName: device.name
    })

    // Call success callback if provided
    if (options.onSuccess) {
      options.onSuccess(device)
    }

    // Show success toast if displayToast function is provided
    if (options.displayToast) {
      options.displayToast("Device registered successfully")
    }

    return true
  } catch (error) {
    console.error("DEVICE_REGISTRATION", "Error registering device", {
      serialNumber: device.serialNumber,
      deviceName: device.name,
      error: error,
      errorMessage: error instanceof Error ? error.message : String(error)
    })
    
    // Call error callback if provided
    if (options.onError) {
      options.onError(error, device)
    } else {
      // Default error handling with retry option
      Alert.alert(
        "Registration Failed",
        `Failed to register device ${device.name || device.serialNumber}. Would you like to try again?`,
        [
          { text: "Cancel", style: "cancel" },
          { 
            text: "Retry", 
            onPress: () => registerDeviceUtil(device, options)
          }
        ]
      )
    }

    return false
  }
}

/**
 * Shows the registration alert for an unregistered device
 *
 * @param device - The device that needs registration
 * @param onRegister - Callback function to handle registration
 */
export const showDeviceRegistrationAlert = (
  device: IWeighDevice | null | undefined,
  onRegister: () => void
) => {
  if (!device) {
    console.warn("DEVICE_REGISTRATION", "Cannot show registration alert - no device provided")
    return
  }

  console.log("DEVICE_REGISTRATION", "Showing registration alert", {
    deviceName: device.name,
    serialNumber: device.serialNumber
  })

  Alert.alert(
    "Device Registration Required",
    `This device (${device.name || "Unknown"}) is not registered. Would you like to register it now?`,
    [
      { text: "Cancel", style: "cancel" },
      { 
        text: "Register", 
        onPress: onRegister
      }
    ]
  )
}
