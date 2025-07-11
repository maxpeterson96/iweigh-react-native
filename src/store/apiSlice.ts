import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query'
import AuthenticationService from '../services/AuthenticationService'

const BASE_URL = "https://awcloudapi.air-weigh.com/dev/"

interface ApiPort {
  bitfield: number
  port_type: string
}

interface ApiPortsResponse {
  date_time: string
  device_id: string
  firmware_id: string
  id: string
  ports: ApiPort[]
  serial: string
  updated_at: string
}

interface LoginRequest {
  username: string
  password: string
}

interface RefreshTokenRequest {
  refresh_token: string
  username: string
}

interface SignUpRequest {
  username: string
  password: string
  email: string
}

interface AuthResponse {
  tokens: {
    token: string
    refresh_token: string
    expires_in: number
    issued: string
  }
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

let isRefreshing = false
let refreshPromise: Promise<any> | null = null

const baseQuery = fetchBaseQuery({
  baseUrl: BASE_URL,
  prepareHeaders: async (headers) => {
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
        headers.set('Authorization', `Bearer ${authData.access_token}`)
      }
    } catch (error) {
      console.log("Failed to get or refresh auth token for API request:", error)
    }
    headers.set('Content-Type', 'application/json')
    return headers
  },
})

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await baseQuery(args, api, extraOptions)

  if (result.error && result.error.status === 401) {
    try {
      const authData = await AuthenticationService.getStoredAuthData()
      if (authData?.refresh_token && authData?.username) {
        // Try to refresh the token
        const refreshResult = await baseQuery(
          {
            url: 'login/refresh',
            method: 'POST',
            body: {
              refresh_token: authData.refresh_token,
              username: authData.username
            }
          },
          api,
          extraOptions
        )

        if (refreshResult.data) {
          await AuthenticationService.saveAuthData(refreshResult.data as AuthResponse)
          // Retry the original query
          result = await baseQuery(args, api, extraOptions)
        }
      }
    } catch (refreshError) {
      console.log("Token refresh failed:", refreshError)
      // Could trigger logout here if needed
    }
  }

  return result
}

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  endpoints: (builder) => ({
    login: builder.mutation<AuthResponse, LoginRequest>({
      query: ({ username, password }) => ({
        url: 'login',
        method: 'POST',
        body: { username: username.trim(), password },
      }),
    }),
    refreshToken: builder.mutation<AuthResponse, RefreshTokenRequest>({
      query: ({ refresh_token, username }) => ({
        url: 'login/refresh',
        method: 'POST',
        body: { refresh_token, username },
      }),
    }),
    signUp: builder.mutation<any, SignUpRequest>({
      query: ({ username, password, email }) => ({
        url: 'users/new',
        method: 'POST',
        body: { username, password, email },
      }),
    }),
    getDevicePorts: builder.query<ApiPortsResponse, string>({
      query: (serialNumber) => `iweigh/device/${serialNumber}/ports`,
    }),
    getDeviceLatestConfiguration: builder.query<any, string>({
      query: (deviceId) => ({
        url: `iweigh/device/${deviceId}/configuration`,
        method: 'GET',
      }),
    }),
  }),
})

export const {
  useLoginMutation,
  useRefreshTokenMutation,
  useSignUpMutation,
  useGetDevicePortsQuery,
  useLazyGetDevicePortsQuery,
  useGetDeviceLatestConfigurationQuery,
  useLazyGetDeviceLatestConfigurationQuery,
} = apiSlice
