import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit'
import AsyncStorage from '@react-native-async-storage/async-storage'

export type WeightUnit = 'kgs' | 'lbs'

interface SettingsState {
  weightUnit: WeightUnit
  isLoaded: boolean
}

const initialState: SettingsState = {
  weightUnit: 'kgs',
  isLoaded: false,
}

const SETTINGS_STORAGE_KEY = 'iweigh_app_settings'

export const loadSettings = createAsyncThunk(
  'settings/loadSettings',
  async () => {
    try {
      const storedSettings = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY)
      if (storedSettings) {
        const parsedSettings = JSON.parse(storedSettings)
        console.log('Loaded settings from storage:', parsedSettings)
        return parsedSettings
      }
      console.log('No stored settings found, using defaults')
      return initialState
    } catch (error) {
      console.error('Failed to load settings from storage:', error)
      return initialState
    }
  }
)

export const saveSettingsToStorage = createAsyncThunk(
  'settings/saveSettingsToStorage',
  async (settings: Partial<SettingsState>) => {
    try {
      await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
      console.log('Settings saved to storage:', settings)
      return settings
    } catch (error) {
      console.error('Failed to save settings to storage:', error)
      throw error
    }
  }
)

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    setWeightUnit: (state, action: PayloadAction<WeightUnit>) => {
      state.weightUnit = action.payload
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadSettings.fulfilled, (state, action) => {
        state.weightUnit = action.payload.weightUnit || 'kgs'
        state.isLoaded = true
      })
      .addCase(loadSettings.rejected, (state) => {
        state.isLoaded = true
      })
      .addCase(saveSettingsToStorage.fulfilled, (state, action) => {
        if (action.payload.weightUnit) {
          state.weightUnit = action.payload.weightUnit
        }
      })
  },
})

export const { setWeightUnit } = settingsSlice.actions
export default settingsSlice.reducer

export const selectWeightUnit = (state: { settings: SettingsState }) => state.settings.weightUnit
export const selectIsSettingsLoaded = (state: { settings: SettingsState }) => state.settings.isLoaded