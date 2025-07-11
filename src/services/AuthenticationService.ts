import AsyncStorage from "@react-native-async-storage/async-storage"
import { store } from "../store/store"
import { apiSlice } from "../store/apiSlice"

export interface AuthTokens {
  token: string
  refresh_token: string
  expires_in: number
  issued: string
}

export interface AuthResponse {
  tokens: AuthTokens
  status: string
  username: string
  user_email: string
  user_domain: string
  user_type: string
  root_user: boolean
  user_name: string
  client_id: string
  updated_at: string
  aw_permissions: any
  corporate_permissions: any
  iweigh_permissions: any
}

const AUTH_TOKEN_KEY = "AUTH_TOKEN"
const REFRESH_TOKEN_KEY = "REFRESH_TOKEN"
const USER_KEY = "USER_ACCOUNT"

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
      await AsyncStorage.multiRemove([AUTH_TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY])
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
      if (!user) return true
      const { tokens } = user
      if (!tokens || !tokens.issued || !tokens.expires_in) return true
      const issued = new Date(tokens.issued).getTime()
      const expiresInMs = tokens.expires_in * 1000
      const now = Date.now()
      return now > issued + expiresInMs
    } catch (error) {
      logError('isTokenExpired', error)
      return true
    }
  }

  static async tryAutoLogin(): Promise<'authenticated' | 'refreshing' | 'unauthenticated'> {
    try {
      const user = await AuthenticationService.getUser()
      if (!user) return 'unauthenticated'
      const expired = await AuthenticationService.isTokenExpired()
      if (!expired) return 'authenticated'
      // Try refresh
      try {
        await AuthenticationService.refreshToken(user.username)
        return 'authenticated'
      } catch {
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
    let group: any;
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
    return group && typeof group[permissionKey] === 'boolean' ? group[permissionKey] : false;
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
    aw_permissions: any;
    corporate_permissions: any;
    iweigh_permissions: any;
  } | null> {
    const user = await AuthenticationService.getUser();
    if (!user) return null;
    return {
      aw_permissions: user.aw_permissions,
      corporate_permissions: user.corporate_permissions,
      iweigh_permissions: user.iweigh_permissions,
    };
  }
}
