// AuthenticationService.ts
// Handles login, token storage, refresh, and sign out, matching Kotlin logic

import AsyncStorage from "@react-native-async-storage/async-storage"
import { loginApi, refreshTokenApi } from "./api"

const BASE_URL = "https://awcloudapi.air-weigh.com/prod/"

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

export default class AuthenticationService {
  static async login(
    username: string,
    password: string,
    debugCallback?: (resp: string) => void,
  ): Promise<AuthResponse> {
    try {
      const response = await loginApi(username, password)
      if (debugCallback) debugCallback(JSON.stringify(response.data))
      console.log("Login response:", response.data)
      if (response.status !== 200) throw new Error("Login failed")
      await AuthenticationService.saveAuthData(response.data)
      return response.data
    } catch (error: any) {
      if (debugCallback) debugCallback(error?.toString() || "Unknown error")
      console.log("Login error:", error)
      throw error
    }
  }

  static async saveAuthData(data: AuthResponse) {
    await AsyncStorage.setItem(AUTH_TOKEN_KEY, data.tokens.token)
    await AsyncStorage.setItem(REFRESH_TOKEN_KEY, data.tokens.refresh_token)
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(data))
  }

  static async getAuthToken(): Promise<string | null> {
    return AsyncStorage.getItem(AUTH_TOKEN_KEY)
  }

  static async getRefreshToken(): Promise<string | null> {
    return AsyncStorage.getItem(REFRESH_TOKEN_KEY)
  }

  static async refreshToken(username: string): Promise<AuthResponse> {
    const refresh_token = await AuthenticationService.getRefreshToken()
    if (!refresh_token) throw new Error("No refresh token")
    try {
      const response = await refreshTokenApi(refresh_token, username)
      console.log("Refresh token response:", response.data)
      if (response.status !== 200) throw new Error("Token refresh failed")
      await AuthenticationService.saveAuthData(response.data)
      return response.data
    } catch (error: any) {
      console.log("Refresh token error:", error)
      throw error
    }
  }

  static async signOut() {
    await AsyncStorage.multiRemove([AUTH_TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY])
  }

  static async getUser(): Promise<AuthResponse | null> {
    const user = await AsyncStorage.getItem(USER_KEY)
    return user ? JSON.parse(user) : null
  }

  static async isTokenExpired(): Promise<boolean> {
    const user = await AuthenticationService.getUser()
    if (!user) return true
    const { tokens } = user
    if (!tokens || !tokens.issued || !tokens.expires_in) return true
    const issued = new Date(tokens.issued).getTime()
    const expiresInMs = tokens.expires_in * 1000
    const now = Date.now()
    return now > issued + expiresInMs
  }

  static async tryAutoLogin(): Promise<"authenticated" | "refreshing" | "unauthenticated"> {
    const user = await AuthenticationService.getUser()
    if (!user) return "unauthenticated"
    const expired = await AuthenticationService.isTokenExpired()
    if (!expired) return "authenticated"
    // Try refresh
    try {
      await AuthenticationService.refreshToken(user.username)
      return "authenticated"
    } catch {
      await AuthenticationService.signOut()
      return "unauthenticated"
    }
  }

  // Additional methods needed for API authentication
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
      console.error("Failed to get stored auth data:", error)
      return null
    }
  }

  static async isAuthenticated(): Promise<boolean> {
    try {
      const authToken = await AuthenticationService.getAuthToken()
      return authToken !== null
    } catch (error) {
      console.error("Failed to check authentication status:", error)
      return false
    }
  }
}
