import axios from "axios"
import AuthenticationService from "./AuthenticationService"

const BASE_URL = "https://awcloudapi.air-weigh.com/dev/"

export const api = axios.create({
  baseURL: BASE_URL,
  headers: { "Content-Type": "application/json" },
})

let isRefreshing = false
let refreshPromise: Promise<any> | null = null

// Request interceptor to include auth token
api.interceptors.request.use(
  async (config) => {
    try {
      // Check if token is expired before each request
      const expired = await AuthenticationService.isTokenExpired()
      if (expired) {
        if (!isRefreshing) {
          isRefreshing = true
          const user = await AuthenticationService.getUser()
          if (user) {
            refreshPromise = AuthenticationService.refreshToken(user.username)
            await refreshPromise
          }
          isRefreshing = false
        } else if (refreshPromise) {
          await refreshPromise
        }
      }
      const authData = await AuthenticationService.getStoredAuthData()
      if (authData?.access_token) {
        config.headers.Authorization = `Bearer ${authData.access_token}`
      }
    } catch (error) {
      console.log("Failed to get or refresh auth token for API request:", error)
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  },
)

// Response interceptor to handle token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true

      try {
        const authData = await AuthenticationService.getStoredAuthData()
        if (authData?.refresh_token && authData?.username) {
          const refreshResponse = await refreshTokenApi(authData.refresh_token, authData.username)
          if (refreshResponse.status === 200 && refreshResponse.data) {
            await AuthenticationService.saveAuthData(refreshResponse.data)
            const newAuthData = await AuthenticationService.getStoredAuthData()
            if (newAuthData?.access_token) {
              originalRequest.headers.Authorization = `Bearer ${newAuthData.access_token}`
              return api(originalRequest)
            }
          }
        }
      } catch (refreshError) {
        console.log("Token refresh failed:", refreshError)
        // Could trigger logout here if needed
      }
    }

    return Promise.reject(error)
  },
)

export async function loginApi(username: string, password: string) {
  return api.post("login", { username: username.trim(), password })
}

export async function refreshTokenApi(refresh_token: string, username: string) {
  return api.post("login/refresh", { refresh_token, username })
}

export async function signUpApi(username: string, password: string, email: string) {
  return api.post("users/new", { username, password, email })
}

export async function getDevicePortsApi(serialNumber: string) {
  // Use serial number as the id parameter in the URL
  return api.get(`iweigh/device/${serialNumber}/ports`)
}
