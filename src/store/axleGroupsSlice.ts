import { createSlice, PayloadAction } from '@reduxjs/toolkit'

interface AxleGroupOption {
  display: string
  value: string
  available: boolean
}

interface AxleGroupsResponse {
  truck: AxleGroupOption[]
  trailer: AxleGroupOption[]
}

interface AxleGroupsState {
  data: AxleGroupsResponse | null
  isLoading: boolean
  error: string | null
  lastFetched: number | null
}

const initialState: AxleGroupsState = {
  data: null,
  isLoading: false,
  error: null,
  lastFetched: null,
}

const axleGroupsSlice = createSlice({
  name: 'axleGroups',
  initialState,
  reducers: {
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload
    },
    setAxleGroups: (state, action: PayloadAction<AxleGroupsResponse>) => {
      state.data = action.payload
      state.isLoading = false
      state.error = null
      state.lastFetched = Date.now()
    },
    setError: (state, action: PayloadAction<string>) => {
      state.error = action.payload
      state.isLoading = false
    },
    clearError: (state) => {
      state.error = null
    },
  },
})

export const { setLoading, setAxleGroups, setError, clearError } = axleGroupsSlice.actions

// Selectors
export const selectAxleGroups = (state: { axleGroups: AxleGroupsState }) => state.axleGroups.data
export const selectAxleGroupsLoading = (state: { axleGroups: AxleGroupsState }) => state.axleGroups.isLoading
export const selectAxleGroupsError = (state: { axleGroups: AxleGroupsState }) => state.axleGroups.error
export const selectAxleGroupsLastFetched = (state: { axleGroups: AxleGroupsState }) => state.axleGroups.lastFetched

// Helper selectors for specific device types
export const selectTruckAxleGroups = (state: { axleGroups: AxleGroupsState }) => 
  state.axleGroups.data?.truck || []

export const selectTrailerAxleGroups = (state: { axleGroups: AxleGroupsState }) => 
  state.axleGroups.data?.trailer || []

// Get axle groups for a specific device type
export const selectAxleGroupsForDeviceType = (deviceType: 'truck' | 'trailer' | 'tractor') => 
  (state: { axleGroups: AxleGroupsState }) => {
    if (!state.axleGroups.data) return []
    
    // For tractor, use truck axle groups
    const type = deviceType === 'tractor' ? 'truck' : deviceType
    return state.axleGroups.data[type] || []
  }

export default axleGroupsSlice.reducer
