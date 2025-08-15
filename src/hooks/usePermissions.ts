import { useState, useEffect } from 'react'
import AuthenticationService from '../services/AuthenticationService'

export interface IWeighPermissions {
  // Calibration permissions
  calibrationRead: boolean
  calibrationEdit: boolean
  
  // Configuration profiles permissions
  configurationProfilesRead: boolean
  configurationProfilesEdit: boolean
  
  // Device registration permissions
  deviceRegistration: boolean
  deviceUnregister: boolean
  
  // Linked assets permissions
  linkedAssetsRead: boolean
  linkedAssetsEdit: boolean
  
  // Preferences permissions
  preferencesRead: boolean
  preferencesEdit: boolean
  
  // Sensor setup permissions
  sensorSetupRead: boolean
  sensorSetupEdit: boolean
}

export function usePermissions() {
  const [permissions, setPermissions] = useState<IWeighPermissions>({
    calibrationRead: false,
    calibrationEdit: false,
    configurationProfilesRead: false,
    configurationProfilesEdit: false,
    deviceRegistration: false,
    deviceUnregister: false,
    linkedAssetsRead: false,
    linkedAssetsEdit: false,
    preferencesRead: false,
    preferencesEdit: false,
    sensorSetupRead: false,
    sensorSetupEdit: false
  })

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  console.log("[usePermissions] Current permissions state:", permissions)

  useEffect(() => {
    initializePermissions()
  }, [])

  const initializePermissions = async () => {
    try {
      setLoading(true)
      setError(null)

      // First check if user is authenticated
      const isAuthenticated = await AuthenticationService.isAuthenticated()
      
      if (!isAuthenticated) {
        // Set default permissions for unauthenticated users
        await AuthenticationService.setDefaultPermissions()
        console.log("[usePermissions] User not authenticated, using default permissions")
        setPermissions({
          calibrationRead: false,
          calibrationEdit: false,
          configurationProfilesRead: false,
          configurationProfilesEdit: false,
          deviceRegistration: false,
          deviceUnregister: false,
          linkedAssetsRead: false,
          linkedAssetsEdit: false,
          preferencesRead: false,
          preferencesEdit: false,
          sensorSetupRead: false,
          sensorSetupEdit: false
        })
      } else {
        // User is authenticated, load permissions
        await loadPermissions()
      }
    } catch (err) {
      console.error("[usePermissions] Error initializing permissions:", err)
      setError(err instanceof Error ? err.message : 'Failed to initialize permissions')
      
      // Set default permissions on error
      setPermissions({
        calibrationRead: false,
        calibrationEdit: false,
        configurationProfilesRead: false,
        configurationProfilesEdit: false,
        deviceRegistration: false,
        deviceUnregister: false,
        linkedAssetsRead: false,
        linkedAssetsEdit: false,
        preferencesRead: false,
        preferencesEdit: false,
        sensorSetupRead: false,
        sensorSetupEdit: false
      })
    } finally {
      setLoading(false)
    }
  }

  const loadPermissions = async () => {
    try {
      setLoading(true)
      setError(null)

      // First try to get cached permissions for faster loading
      const cachedPermissions = await AuthenticationService.getCachedPermissions()
      
      if (cachedPermissions && cachedPermissions.iweigh_permissions) {
        // Use cached permissions if available
        const iweighPerms = cachedPermissions.iweigh_permissions
        const newPermissions: IWeighPermissions = {
          calibrationRead: iweighPerms.calibration_read || false,
          calibrationEdit: iweighPerms.calibration_edit || false,
          configurationProfilesRead: iweighPerms.configuration_profiles_read || false,
          configurationProfilesEdit: iweighPerms.configuration_profiles_edit || false,
          deviceRegistration: iweighPerms.device_registration || false,
          deviceUnregister: iweighPerms.device_unregister || false,
          linkedAssetsRead: iweighPerms.linked_assets_read || false,
          linkedAssetsEdit: iweighPerms.linked_assets_edit || false,
          preferencesRead: iweighPerms.preferences_read || false,
          preferencesEdit: iweighPerms.preferences_edit || false,
          sensorSetupRead: iweighPerms.sensor_setup_read || false,
          sensorSetupEdit: iweighPerms.sensor_setup_edit || false
        }

        console.log("[usePermissions] Loaded cached permissions:", newPermissions)
        console.log("[usePermissions] Setting permissions state:", newPermissions)
        setPermissions(newPermissions)
      } else {
        // Fallback to individual permission checks if cache is not available
        const [
          calibrationRead,
          calibrationEdit,
          configurationProfilesRead,
          configurationProfilesEdit,
          deviceRegistration,
          deviceUnregister,
          linkedAssetsRead,
          linkedAssetsEdit,
          preferencesRead,
          preferencesEdit,
          sensorSetupRead,
          sensorSetupEdit
        ] = await Promise.all([
          AuthenticationService.hasPermission("calibration_read", "iweigh"),
          AuthenticationService.hasPermission("calibration_edit", "iweigh"),
          AuthenticationService.hasPermission("configuration_profiles_read", "iweigh"),
          AuthenticationService.hasPermission("configuration_profiles_edit", "iweigh"),
          AuthenticationService.hasPermission("device_registration", "iweigh"),
          AuthenticationService.hasPermission("device_unregister", "iweigh"),
          AuthenticationService.hasPermission("linked_assets_read", "iweigh"),
          AuthenticationService.hasPermission("linked_assets_edit", "iweigh"),
          AuthenticationService.hasPermission("preferences_read", "iweigh"),
          AuthenticationService.hasPermission("preferences_edit", "iweigh"),
          AuthenticationService.hasPermission("sensor_setup_read", "iweigh"),
          AuthenticationService.hasPermission("sensor_setup_edit", "iweigh")
        ])

        const newPermissions: IWeighPermissions = {
          calibrationRead,
          calibrationEdit,
          configurationProfilesRead,
          configurationProfilesEdit,
          deviceRegistration,
          deviceUnregister,
          linkedAssetsRead,
          linkedAssetsEdit,
          preferencesRead,
          preferencesEdit,
          sensorSetupRead,
          sensorSetupEdit
        }

        console.log("[usePermissions] Loaded permissions from API:", newPermissions)
        setPermissions(newPermissions)
      }
    } catch (err) {
      console.error("[usePermissions] Error loading permissions:", err)
      setError(err instanceof Error ? err.message : 'Failed to load permissions')
      
      // Set default permissions on error
      setPermissions({
        calibrationRead: false,
        calibrationEdit: false,
        configurationProfilesRead: false,
        configurationProfilesEdit: false,
        deviceRegistration: false,
        deviceUnregister: false,
        linkedAssetsRead: false,
        linkedAssetsEdit: false,
        preferencesRead: false,
        preferencesEdit: false,
        sensorSetupRead: false,
        sensorSetupEdit: false
      })
    } finally {
      setLoading(false)
    }
  }

  const checkPermission = (permission: keyof IWeighPermissions): boolean => {
    return permissions[permission]
  }

  const requirePermission = (
    permission: keyof IWeighPermissions,
    action?: string
  ): boolean => {
    const hasPermission = permissions[permission]
    if (!hasPermission) {
      console.warn(`[usePermissions] Permission denied: ${permission}${action ? ` for ${action}` : ''}`)
    }
    return hasPermission
  }

  return {
    permissions,
    loading,
    error,
    checkPermission,
    requirePermission,
    reloadPermissions: initializePermissions
  }
}

// Helper function to get permission error message
export function getPermissionErrorMessage(permission: keyof IWeighPermissions): string {
  const messages: Record<keyof IWeighPermissions, string> = {
    calibrationRead: "You do not have permission to view calibration. Please contact your administrator.",
    calibrationEdit: "You do not have permission to edit calibration. Please contact your administrator.",
    configurationProfilesRead: "You do not have permission to view system information. Please contact your administrator.",
    configurationProfilesEdit: "You do not have permission to edit system configuration. Please contact your administrator.",
    deviceRegistration: "You do not have permission to register devices. Please contact your administrator.",
    deviceUnregister: "You do not have permission to unregister devices. Please contact your administrator.",
    linkedAssetsRead: "You do not have permission to view linked assets. Please contact your administrator.",
    linkedAssetsEdit: "You do not have permission to edit linked assets. Please contact your administrator.",
    preferencesRead: "You do not have permission to view device settings. Please contact your administrator.",
    preferencesEdit: "You do not have permission to edit device settings. Please contact your administrator.",
    sensorSetupRead: "You do not have permission to view sensor setup. Please contact your administrator.",
    sensorSetupEdit: "You do not have permission to edit sensor setup. Please contact your administrator."
  }

  return messages[permission] || "You do not have permission to perform this action. Please contact your administrator."
}
