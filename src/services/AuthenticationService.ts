import AsyncStorage from "@react-native-async-storage/async-storage"
import { store } from "../store/store"
import { apiSlice } from "../store/apiSlice"

export interface AuthTokens {
  token: string
  refresh_token: string
  expires_in: number
  issued: string
}

export interface AwPermissions {
  clients_read?: boolean
  clients_create?: boolean
  clients_edit?: boolean
  clients_delete?: boolean
  dashboard_read?: boolean
  device_create?: boolean
  device_edit?: boolean
  device_delete?: boolean
  firmware_create?: boolean
  firmware_edit?: boolean
  firmware_read?: boolean
  integrations_read?: boolean
  integrations_edit?: boolean
  integrations_trigger_update?: boolean
  report_read?: boolean
  service_plan_create?: boolean
  service_plan_edit?: boolean
  service_plan_delete?: boolean
  users_read?: boolean
  user_create?: boolean
  user_edit?: boolean
  vehicle_create?: boolean
  vehicle_edit?: boolean
  vehicle_delete?: boolean
  vehicle_tickets_create?: boolean
  vehicle_tickets_edit?: boolean
  vehicle_tickets_delete?: boolean
  weight_record_edit?: boolean
  weight_record_delete?: boolean
}

export interface CorporatePermissions {
  users_create?: boolean
  users_edit?: boolean
  users_read?: boolean
}

export interface IweighPermissions {
  calibration_read?: boolean
  calibration_edit?: boolean
  configuration_profiles_read?: boolean
  configuration_profiles_edit?: boolean
  device_registration?: boolean
  device_unregister?: boolean
  linked_assets_read?: boolean
  linked_assets_edit?: boolean
  preferences_read?: boolean
  preferences_edit?: boolean
  sensor_setup_read?: boolean
  sensor_setup_edit?: boolean
  update_firmware?: boolean
}

export interface AuthResponse {
  tokens: AuthTokens
  status: string
  username: string
  user_email: string
  user_domain: string
  user_type: string
  user_id?: string
  root_user: boolean
  user_name: string
  client_id: string
  updated_at: string
  aw_permissions: AwPermissions
  corporate_permissions: CorporatePermissions
  iweigh_permissions: IweighPermissions
}

const AUTH_TOKEN_KEY = "AUTH_TOKEN"
const REFRESH_TOKEN_KEY = "REFRESH_TOKEN"
const USER_KEY = "USER_ACCOUNT"
const PERMISSIONS_CACHE_KEY = "PERMISSIONS_CACHE"

// Default permissions when user is not signed in
const DEFAULT_IWEIGH_PERMISSIONS: IweighPermissions = {
  calibration_edit: false,
  calibration_read: false,
  configuration_profiles_edit: false,
  configuration_profiles_read: false,
  device_registration: false,
  device_unregister: false,
  linked_assets_edit: false,
  linked_assets_read: false,
  preferences_edit: false,
  preferences_read: false,
  sensor_setup_edit: false,
  sensor_setup_read: false,
  update_firmware: false
}

// All valid iweigh permission keys (including device_registration, device_unregister, update_firmware)
const VALID_IWEIGH_PERMISSION_KEYS: (keyof IweighPermissions)[] = [
  'calibration_edit',
  'calibration_read', 
  'configuration_profiles_edit',
  'configuration_profiles_read',
  'device_registration',
  'device_unregister',
  'linked_assets_edit',
  'linked_assets_read',
  'preferences_edit',
  'preferences_read',
  'sensor_setup_edit',
  'sensor_setup_read',
  'update_firmware'
]

// Utility for error logging
function logError(context: string, error: any) {
  console.error(`[AuthService] ${context}:`, error?.message || error)
}

// Utility for input validation
function validateStringInput(input: string, name: string) {
  if (!input || typeof input !== 'string' || input.trim() === '') {
    throw new Error(`${name} is required and must be a non-empty string`)
  }
}

// Utility for API call timeout
async function withTimeout<T>(promise: Promise<T>, ms = 15000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Request timed out')), ms)),
  ])
}

export default class AuthenticationService {
  static _refreshing: boolean = false;
  static _refreshPromise: Promise<any> | null = null;

  static async login(
    username: string,
    password: string,
    debugCallback?: (resp: string) => void,
  ): Promise<AuthResponse> {
    try {
      validateStringInput(username, 'Username')
      validateStringInput(password, 'Password')
      const result = await withTimeout(
        store.dispatch(
          apiSlice.endpoints.login.initiate({ username, password })
        ).unwrap()
      )
      if (debugCallback) debugCallback(JSON.stringify(result))
      console.log('Login response received')
      await AuthenticationService.saveAuthData(result)
      return result
    } catch (error: any) {
      if (debugCallback) debugCallback(error?.toString() || 'Unknown error')
      logError('login', error)
      throw error
    }
  }

  static async saveAuthData(data: AuthResponse) {
    try {
      await AsyncStorage.setItem(AUTH_TOKEN_KEY, data.tokens.token)
      await AsyncStorage.setItem(REFRESH_TOKEN_KEY, data.tokens.refresh_token)
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(data))
      
      // Cache permissions when saving auth data
      await AuthenticationService.cachePermissions(data)
    } catch (error) {
      logError('saveAuthData', error)
      throw error
    }
  }

  static async getAuthToken(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(AUTH_TOKEN_KEY)
    } catch (error) {
      logError('getAuthToken', error)
      return null
    }
  }

  static async getRefreshToken(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(REFRESH_TOKEN_KEY)
    } catch (error) {
      logError('getRefreshToken', error)
      return null
    }
  }

  static async refreshToken(username: string): Promise<AuthResponse> {
    validateStringInput(username, 'Username')
    const refresh_token = await AuthenticationService.getRefreshToken()
    if (!refresh_token) throw new Error('No refresh token')
    if (AuthenticationService._refreshing) {
      if (AuthenticationService._refreshPromise) {
        return AuthenticationService._refreshPromise
      }
    }
    AuthenticationService._refreshing = true
    AuthenticationService._refreshPromise = (async () => {
      try {
        const result = await withTimeout(
          store.dispatch(
            apiSlice.endpoints.refreshToken.initiate({ refresh_token, username })
          ).unwrap()
        )
        console.log('Refresh token response received')
        await AuthenticationService.saveAuthData(result)
        return result
      } catch (error: any) {
        logError('refreshToken', error)
        throw error
      } finally {
        AuthenticationService._refreshing = false
        AuthenticationService._refreshPromise = null
      }
    })()
    return AuthenticationService._refreshPromise
  }

  static async signOut() {
    try {
      await AsyncStorage.multiRemove([AUTH_TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY, PERMISSIONS_CACHE_KEY])
      // Set default permissions when signing out
      await AuthenticationService.setDefaultPermissions()
      console.log('[AuthService] Sign out complete, permissions reset to defaults')
    } catch (error) {
      logError('signOut', error)
    }
  }

  static async getUser(): Promise<AuthResponse | null> {
    try {
      const user = await AsyncStorage.getItem(USER_KEY)
      return user ? JSON.parse(user) : null
    } catch (error) {
      logError('getUser', error)
      return null
    }
  }

  static async isTokenExpired(): Promise<boolean> {
    try {
      const user = await AuthenticationService.getUser()
      if (!user) {
        console.log('[AuthService] isTokenExpired: No user found')
        return true
      }
      
      const { tokens } = user
      if (!tokens || !tokens.issued || !tokens.expires_in) {
        console.log('[AuthService] isTokenExpired: Invalid token data')
        return true
      }
      
      const issued = new Date(tokens.issued).getTime()
      const expiresInMs = tokens.expires_in * 1000
      const now = Date.now()
      const expiresAt = issued + expiresInMs
      
      // Add 5 minute buffer before token actually expires
      const bufferMs = 5 * 60 * 1000 // 5 minutes
      const isExpired = now > (expiresAt - bufferMs)
      
      console.log('[AuthService] isTokenExpired:', {
        issued: new Date(issued).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
        now: new Date(now).toISOString(),
        isExpired,
        secondsUntilExpiry: Math.floor((expiresAt - now) / 1000)
      })
      
      return isExpired
    } catch (error) {
      logError('isTokenExpired', error)
      return true
    }
  }

  static async tryAutoLogin(): Promise<'authenticated' | 'refreshing' | 'unauthenticated'> {
    try {
      console.log('[AuthService] tryAutoLogin: Starting authentication check')
      const user = await AuthenticationService.getUser()
      if (!user) {
        console.log('[AuthService] tryAutoLogin: No user found in storage')
        return 'unauthenticated'
      }
      
      console.log('[AuthService] tryAutoLogin: User found, checking token expiration')
      const expired = await AuthenticationService.isTokenExpired()
      
      if (!expired) {
        console.log('[AuthService] tryAutoLogin: Token is still valid')
        return 'authenticated'
      }
      
      // Token is expired, check if refresh token is also expired
      console.log('[AuthService] tryAutoLogin: Token expired, checking refresh token')
      const refreshTokenExpired = await AuthenticationService.isRefreshTokenExpired()
      
      if (refreshTokenExpired) {
        console.log('[AuthService] tryAutoLogin: Refresh token is expired, signing out')
        await AuthenticationService.signOut()
        return 'unauthenticated'
      }
      
      // Token is expired but refresh token is valid, try to refresh
      console.log('[AuthService] tryAutoLogin: Attempting token refresh')
      try {
        await AuthenticationService.refreshToken(user.username)
        console.log('[AuthService] tryAutoLogin: Token refresh successful')
        return 'authenticated'
      } catch (refreshError) {
        console.error('[AuthService] tryAutoLogin: Token refresh failed:', refreshError)
        await AuthenticationService.signOut()
        return 'unauthenticated'
      }
    } catch (error) {
      logError('tryAutoLogin', error)
      return 'unauthenticated'
    }
  }

  static async getStoredAuthData(): Promise<{ access_token: string; refresh_token: string; username: string } | null> {
    try {
      const user = await AuthenticationService.getUser()
      if (user && user.tokens) {
        return {
          access_token: user.tokens.token,
          refresh_token: user.tokens.refresh_token,
          username: user.username,
        }
      }
      return null
    } catch (error) {
      logError('getStoredAuthData', error)
      return null
    }
  }

  static async isAuthenticated(): Promise<boolean> {
    try {
      const authToken = await AuthenticationService.getAuthToken()
      return authToken !== null
    } catch (error) {
      logError('isAuthenticated', error)
      return false
    }
  }

  /**
   * Checks if the user has a specific permission.
   * @param permissionKey The permission key (e.g., 'device_create')
   * @param permissionGroup The group: 'aw', 'corporate', or 'iweigh'.
   */
  static async hasPermission(
    permissionKey: string,
    permissionGroup: 'aw' | 'corporate' | 'iweigh'
  ): Promise<boolean> {
    const user = await AuthenticationService.getUser();
    if (!user) return false;
    let group: AwPermissions | CorporatePermissions | IweighPermissions | undefined;
    switch (permissionGroup) {
      case 'aw':
        group = user.aw_permissions;
        break;
      case 'corporate':
        group = user.corporate_permissions;
        break;
      case 'iweigh':
        group = user.iweigh_permissions;
        break;
      default:
        return false;
    }
    return group && typeof (group as any)[permissionKey] === 'boolean' ? (group as any)[permissionKey] : false;
  }

  /**
   * Throws an error if the user does not have the required permission.
   * @param permissionKey The permission key (e.g., 'device_create')
   * @param permissionGroup The group: 'aw', 'corporate', or 'iweigh'.
   * @param action Optional action description for error message.
   */
  static async requirePermission(
    permissionKey: string,
    permissionGroup: 'aw' | 'corporate' | 'iweigh',
    action?: string
  ): Promise<void> {
    const has = await AuthenticationService.hasPermission(permissionKey, permissionGroup);
    if (!has) {
      throw new Error(
        `You do not have permission to${action ? ' ' + action : ''}. (${permissionGroup} permission: ${permissionKey})`
      );
    }
  }

  /**
   * Returns all permissions for the current user.
   */
  static async getAllPermissions(): Promise<{
    aw_permissions: AwPermissions;
    corporate_permissions: CorporatePermissions;
    iweigh_permissions: IweighPermissions;
  } | null> {
    const user = await AuthenticationService.getUser();
    if (!user) return null;
    return {
      aw_permissions: user.aw_permissions,
      corporate_permissions: user.corporate_permissions,
      iweigh_permissions: user.iweigh_permissions,
    };
  }

  /**
   * Caches permissions from auth response for faster access
   */
  static async cachePermissions(authData: AuthResponse): Promise<void> {
    try {
      // Filter iweigh_permissions to only include valid permission keys
      const filteredIweighPermissions: IweighPermissions = {}
      const sourcePermissions = authData.iweigh_permissions || {}
      
      console.log('[AuthService] Source iweigh_permissions:', sourcePermissions)
      console.log('[AuthService] Valid permission keys:', VALID_IWEIGH_PERMISSION_KEYS)
      
      VALID_IWEIGH_PERMISSION_KEYS.forEach(key => {
        filteredIweighPermissions[key] = sourcePermissions[key] || false
      })
      
      const permissionsToCache = {
        aw_permissions: authData.aw_permissions || {},
        corporate_permissions: authData.corporate_permissions || {},
        iweigh_permissions: filteredIweighPermissions,
        cached_at: new Date().toISOString()
      }
      
      console.log('[AuthService] Caching permissions (filtered):', {
        aw_permissions: permissionsToCache.aw_permissions,
        corporate_permissions: permissionsToCache.corporate_permissions,
        iweigh_permissions: permissionsToCache.iweigh_permissions,
        cached_at: permissionsToCache.cached_at
      })
      
      await AsyncStorage.setItem(PERMISSIONS_CACHE_KEY, JSON.stringify(permissionsToCache))
      console.log('[AuthService] Permissions cached successfully')
    } catch (error) {
      logError('cachePermissions', error)
    }
  }

  /**
   * Gets cached permissions without making API calls
   */
  static async getCachedPermissions(): Promise<{
    aw_permissions: AwPermissions;
    corporate_permissions: CorporatePermissions;
    iweigh_permissions: IweighPermissions;
  } | null> {
    try {
      const cached = await AsyncStorage.getItem(PERMISSIONS_CACHE_KEY)
      if (cached) {
        const parsedCache = JSON.parse(cached)
        
        // Ensure we only return valid permission keys for iweigh_permissions
        const filteredIweighPermissions: IweighPermissions = {}
        const sourcePermissions = parsedCache.iweigh_permissions || {}
        
        VALID_IWEIGH_PERMISSION_KEYS.forEach(key => {
          filteredIweighPermissions[key] = sourcePermissions[key] || false
        })
        
        // Check if the cached data contains invalid keys and needs to be refreshed
        const hasInvalidKeys = Object.keys(sourcePermissions).some((key: string) => 
          !VALID_IWEIGH_PERMISSION_KEYS.includes(key as keyof IweighPermissions)
        )
        
        if (hasInvalidKeys) {
          console.log('[AuthService] Found invalid keys in cache, refreshing cache')
          // Re-cache with filtered permissions only
          const cleanedCache = {
            aw_permissions: parsedCache.aw_permissions || {},
            corporate_permissions: parsedCache.corporate_permissions || {},
            iweigh_permissions: filteredIweighPermissions,
            cached_at: new Date().toISOString()
          }
          await AsyncStorage.setItem(PERMISSIONS_CACHE_KEY, JSON.stringify(cleanedCache))
        }
        
        const result = {
          aw_permissions: parsedCache.aw_permissions || {},
          corporate_permissions: parsedCache.corporate_permissions || {},
          iweigh_permissions: filteredIweighPermissions
        }
        
        console.log('[AuthService] Retrieved cached permissions (filtered):', {
          aw_permissions: result.aw_permissions,
          corporate_permissions: result.corporate_permissions,
          iweigh_permissions: result.iweigh_permissions,
          cached_at: parsedCache.cached_at,
          had_invalid_keys: hasInvalidKeys
        })
        
        return result
      }
      console.log('[AuthService] No cached permissions found')
      return null
    } catch (error) {
      logError('getCachedPermissions', error)
      return null
    }
  }

  /**
   * Cleans the permissions cache by removing any invalid permission keys
   */
  static async cleanPermissionsCache(): Promise<void> {
    try {
      const cached = await AsyncStorage.getItem(PERMISSIONS_CACHE_KEY)
      if (!cached) {
        console.log('[AuthService] No permissions cache to clean')
        return
      }

      const parsedCache = JSON.parse(cached)
      const sourcePermissions = parsedCache.iweigh_permissions || {}
      
      // Check if cache contains invalid keys
      const invalidKeys = Object.keys(sourcePermissions).filter((key: string) => 
        !VALID_IWEIGH_PERMISSION_KEYS.includes(key as keyof IweighPermissions)
      )
      
      if (invalidKeys.length > 0) {
        console.log('[AuthService] Found invalid keys in cache:', invalidKeys)
        console.log('[AuthService] Cleaning permissions cache...')
        
        // Filter to only include valid keys
        const filteredIweighPermissions: IweighPermissions = {}
        VALID_IWEIGH_PERMISSION_KEYS.forEach(key => {
          filteredIweighPermissions[key] = sourcePermissions[key] || false
        })
        
        const cleanedCache = {
          aw_permissions: parsedCache.aw_permissions || {},
          corporate_permissions: parsedCache.corporate_permissions || {},
          iweigh_permissions: filteredIweighPermissions,
          cached_at: new Date().toISOString()
        }
        
        await AsyncStorage.setItem(PERMISSIONS_CACHE_KEY, JSON.stringify(cleanedCache))
        console.log('[AuthService] Permissions cache cleaned successfully')
        console.log('[AuthService] New cached permissions:', cleanedCache.iweigh_permissions)
      } else {
        console.log('[AuthService] Permissions cache is already clean')
      }
    } catch (error) {
      logError('cleanPermissionsCache', error)
    }
  }

  /**
   * Sets default permissions when user is not authenticated
   */
  static async setDefaultPermissions(): Promise<void> {
    try {
      const defaultPermissions = {
        aw_permissions: {},
        corporate_permissions: {},
        iweigh_permissions: DEFAULT_IWEIGH_PERMISSIONS,
        cached_at: new Date().toISOString()
      }
      
      console.log('[AuthService] Setting default permissions:', {
        aw_permissions: defaultPermissions.aw_permissions,
        corporate_permissions: defaultPermissions.corporate_permissions,
        iweigh_permissions: defaultPermissions.iweigh_permissions,
        cached_at: defaultPermissions.cached_at
      })
      
      await AsyncStorage.setItem(PERMISSIONS_CACHE_KEY, JSON.stringify(defaultPermissions))
      console.log('[AuthService] Default permissions set')
    } catch (error) {
      logError('setDefaultPermissions', error)
    }
  }

  /**
   * Checks if the user has a specific permission using cached data first
   */
  static async hasPermissionCached(
    permissionKey: string,
    permissionGroup: 'aw' | 'corporate' | 'iweigh'
  ): Promise<boolean> {
    try {
      // First try to get from cache
      const cachedPermissions = await AuthenticationService.getCachedPermissions()
      if (cachedPermissions) {
        let group: any
        switch (permissionGroup) {
          case 'aw':
            group = cachedPermissions.aw_permissions
            break
          case 'corporate':
            group = cachedPermissions.corporate_permissions
            break
          case 'iweigh':
            group = cachedPermissions.iweigh_permissions
            break
          default:
            return false
        }
        return group && typeof (group as any)[permissionKey] === 'boolean' ? (group as any)[permissionKey] : false
      }
      
      // Fallback to original method if cache is not available
      return await AuthenticationService.hasPermission(permissionKey, permissionGroup)
    } catch (error) {
      logError('hasPermissionCached', error)
      return false
    }
  }

  /**
   * Initialize permissions cache - called on app start
   */
  static async initializePermissionsCache(): Promise<void> {
    try {
      const isAuth = await AuthenticationService.isAuthenticated()
      if (!isAuth) {
        await AuthenticationService.setDefaultPermissions()
      }
    } catch (error) {
      logError('initializePermissionsCache', error)
      // Set default permissions on error
      await AuthenticationService.setDefaultPermissions()
    }
  }

  /**
   * Clear permissions cache and reset to defaults - useful for testing/debugging
   */
  static async clearPermissionsCache(): Promise<void> {
    try {
      await AsyncStorage.removeItem(PERMISSIONS_CACHE_KEY)
      await AuthenticationService.setDefaultPermissions()
      console.log('[AuthService] Permissions cache cleared and reset to defaults')
    } catch (error) {
      logError('clearPermissionsCache', error)
    }
  }

  /**
   * Force refresh permissions cache from current user data
   */
  static async refreshPermissionsCache(): Promise<void> {
    try {
      const user = await AuthenticationService.getUser()
      if (user) {
        await AuthenticationService.cachePermissions(user)
        console.log('[AuthService] Permissions cache refreshed from user data')
      } else {
        await AuthenticationService.setDefaultPermissions()
        console.log('[AuthService] No user found, set default permissions')
      }
    } catch (error) {
      logError('refreshPermissionsCache', error)
    }
  }

  /**
   * Checks if refresh token is expired or missing
   * Refresh tokens typically have longer expiry (30 days vs 1 hour for access tokens)
   */
  static async isRefreshTokenExpired(): Promise<boolean> {
    try {
      const refreshToken = await AuthenticationService.getRefreshToken()
      if (!refreshToken) {
        console.log('[AuthService] isRefreshTokenExpired: No refresh token found')
        return true
      }
      
      const user = await AuthenticationService.getUser()
      if (!user || !user.tokens) {
        console.log('[AuthService] isRefreshTokenExpired: No user or token data found')
        return true
      }
      
      // If the user data doesn't have refresh token expiry info, assume it's valid
      // This is because refresh tokens typically last much longer (30 days)
      // and the server will reject it if it's actually expired
      console.log('[AuthService] isRefreshTokenExpired: Refresh token found, assuming valid')
      return false
    } catch (error) {
      logError('isRefreshTokenExpired', error)
      return true
    }
  }

  /**
   * Checks current authentication status without attempting refresh
   * Useful for components that just need to know auth state
   */
  static async getAuthenticationStatus(): Promise<{
    isAuthenticated: boolean;
    tokenExpired: boolean;
    refreshTokenExpired: boolean;
  }> {
    try {
      const user = await AuthenticationService.getUser()
      if (!user) {
        return {
          isAuthenticated: false,
          tokenExpired: true,
          refreshTokenExpired: true,
        }
      }
      
      const tokenExpired = await AuthenticationService.isTokenExpired()
      const refreshTokenExpired = await AuthenticationService.isRefreshTokenExpired()
      
      return {
        isAuthenticated: !tokenExpired,
        tokenExpired,
        refreshTokenExpired,
      }
    } catch (error) {
      logError('getAuthenticationStatus', error)
      return {
        isAuthenticated: false,
        tokenExpired: true,
        refreshTokenExpired: true,
      }
    }
  }
}
