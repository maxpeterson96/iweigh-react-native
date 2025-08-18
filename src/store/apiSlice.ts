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

interface AxleGroupOption {
  display: string
  value: string
  available: boolean
}

interface AxleGroupsResponse {
  truck: AxleGroupOption[]
  trailer: AxleGroupOption[]
}

interface DeviceConfigurationSensor {
  type: string
  port: number
}

interface DeviceConfigurationGroup {
  group_name: string
  group_number: number
  sensor_ports: DeviceConfigurationSensor[]
}

interface DeviceConfigurationRequest {
  device_type: string
  vin?: string
  asset_id?: string
  baudrate: string
  weight_display: boolean
  sensors?: DeviceConfigurationSensor[]
  groups?: DeviceConfigurationGroup[]
  enw086?: string
  fsk_enabled?: boolean
  data_stream_enabled?: boolean
}

interface DeviceConfigurationResponse {
  id: string
  date_time: string
  updated_at: string
  device_type: string
  vin?: string
  asset_id?: string
  baudrate: string
  weight_display: boolean
  sensors?: DeviceConfigurationSensor[]
  groups?: DeviceConfigurationGroup[]
  enw086?: string
  fsk_enabled?: boolean
  data_stream_enabled?: boolean
}

interface DeviceRegistrationResponse {
  client_id: string
  client_name: string
  registration_date: string
  registration_status: boolean
}

interface IWCalibration {
  sensor_port: number
  empty_weight?: number
  empty_adc?: number
  heavy_weight?: number
  heavy_adc?: number
}

interface IWDeviceCalibrationRequestItem {
  axle_group_name: string
  axle_group_number: number
  sensor_calibrations?: IWCalibration[]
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
      const authState = await AuthenticationService.tryAutoLogin()
      if (authState === 'authenticated') {
        const authData = await AuthenticationService.getStoredAuthData()
        if (authData?.access_token) {
          headers.set('Authorization', `Bearer ${authData.access_token}`)
        }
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
      if (authData?.username) {
        await AuthenticationService.refreshToken(authData.username)
        // Retry the original query with new token
        result = await baseQuery(args, api, extraOptions)
      }
    } catch (refreshError) {
      console.error("Token refresh failed:", refreshError)
      // Sign out user on refresh failure
      await AuthenticationService.signOut()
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
        url: `iweigh/device/${deviceId}/configuration/latest`,
        method: 'GET',
      }),
    }),
    getAxleGroups: builder.query<AxleGroupsResponse, void>({
      query: () => 'iweigh/axlegroups',
    }),
    createDeviceConfiguration: builder.mutation<DeviceConfigurationResponse, { serial: string; configuration: DeviceConfigurationRequest }>({
      query: ({ serial, configuration }) => ({
        url: `iweigh/device/${serial}/configuration`,
        method: 'POST',
        body: configuration,
      }),
    }),
    checkDeviceRegistration: builder.query<DeviceRegistrationResponse, string>({
      query: (serial) => ({
        url: `iweigh/device/${serial}/register`,
        method: 'GET'
      }),
    }),
    registerDevice: builder.mutation<void, string>({
      query: (serial) => ({
        url: `iweigh/device/${serial}/register`,
        method: 'POST',
      }),
    }),
    unregisterDevice: builder.mutation<void, string>({
      query: (serial) => ({
        url: `iweigh/device/${serial}/register`,
        method: 'DELETE',
      }),
    }),
    saveDeviceCalibration: builder.mutation<void, { deviceId: string; calibrationData: IWDeviceCalibrationRequestItem[] }>({
      query: ({ deviceId, calibrationData }) => ({
        url: `iweigh/device/${deviceId}/calibration`,
        method: 'POST',
        body: calibrationData,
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
  useGetAxleGroupsQuery,
  useLazyGetAxleGroupsQuery,
  useCreateDeviceConfigurationMutation,
  useCheckDeviceRegistrationQuery,
  useLazyCheckDeviceRegistrationQuery,
  useRegisterDeviceMutation,
  useUnregisterDeviceMutation,
  useSaveDeviceCalibrationMutation,
} = apiSlice
