import type { IWeighDevice } from '../types/Device'

interface CustomAlertButton {
  text: string
  onPress?: () => void
  style?: "default" | "cancel" | "destructive"
}

export interface DeviceRegistrationOptions {
  registerDevice: (serialNumber: string) => { unwrap: () => Promise<void> }
  onSuccess?: (device: IWeighDevice) => void
  onError?: (error: unknown, device: IWeighDevice) => void
  displayToast?: (message: string) => void
  showCustomAlert?: (title: string, message: string, buttons?: CustomAlertButton[]) => void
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
      // Pattern to match MAC address-like formats (partial or full)
      const macAddressPattern = /([0-9A-Fa-f]{2}[:-]){2,5}([0-9A-Fa-f]{2})/;
      const friendlyName = device.friendlyName;
      var displayName = device.friendlyName || device.serialNumber || "Unknown Device";

      // If friendlyName exists and contains MAC address pattern, use serialNumber instead
      if (friendlyName && macAddressPattern.test(friendlyName)) {
        displayName = device.serialNumber || "Unknown Device";
      }

      
      // Default error handling with retry option
      const title = "Registration Failed"
      const message = `Failed to register device ${displayName}. Would you like to try again?`
      const buttons: CustomAlertButton[] = [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Retry", 
          onPress: () => registerDeviceUtil(device, options),
          style: "default"
        }
      ]

      // Use CustomAlert function
      if (options.showCustomAlert) {
        options.showCustomAlert(title, message, buttons)
      }
    }

    return false
  }
}

/**
 * Shows the registration alert for an unregistered device using CustomAlert
 *
 * @param device - The device that needs registration
 * @param onRegister - Callback function to handle registration
 * @param showCustomAlert - Function to show custom alert
 */
export const showDeviceRegistrationAlert = (
  device: IWeighDevice | null | undefined,
  onRegister: () => void,
  showCustomAlert: (title: string, message: string, buttons?: CustomAlertButton[]) => void
) => {
  if (!device) {
    console.warn("DEVICE_REGISTRATION", "Cannot show registration alert - no device provided")
    return
  }

  console.log("DEVICE_REGISTRATION", "Showing registration alert", {
    deviceName: device.name,
    serialNumber: device.serialNumber
  })

  // Pattern to match MAC address-like formats (partial or full)
  const macAddressPattern = /([0-9A-Fa-f]{2}[:-]){2,5}([0-9A-Fa-f]{2})/;
  const friendlyName = device.friendlyName;
  var displayName = device.friendlyName || device.serialNumber || "Unknown Device";

  // If friendlyName exists and contains MAC address pattern, use serialNumber instead
  if (friendlyName && macAddressPattern.test(friendlyName)) {
    displayName = device.serialNumber || "Unknown Device";
  }

  const title = "Device Registration Required"
  const message = `This device (${displayName}) is not registered. Would you like to register it now?`
  const buttons: CustomAlertButton[] = [
    { text: "Cancel", style: "cancel" },
    { 
      text: "Register", 
      onPress: onRegister,
      style: "default"
    }
  ]

  // Use CustomAlert function
  showCustomAlert(title, message, buttons)
}
