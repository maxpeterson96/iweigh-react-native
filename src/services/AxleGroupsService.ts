import { store } from '../store/store'
import { setLoading, setAxleGroups, setError } from '../store/axleGroupsSlice'
import { apiSlice } from '../store/apiSlice'

const AXLE_GROUPS_CACHE_DURATION = 24 * 60 * 60 * 1000 // 24 hours in milliseconds

class AxleGroupsService {
  private static instance: AxleGroupsService
  private fetchPromise: Promise<void> | null = null

  private constructor() {}

  static getInstance(): AxleGroupsService {
    if (!AxleGroupsService.instance) {
      AxleGroupsService.instance = new AxleGroupsService()
    }
    return AxleGroupsService.instance
  }

  /**
   * Initialize axle groups data on app startup
   * This should be called once when the app starts
   */
  async initialize(): Promise<void> {
    const state = store.getState()
    const { data, lastFetched } = state.axleGroups

    // Check if we have valid cached data
    if (data && lastFetched && (Date.now() - lastFetched) < AXLE_GROUPS_CACHE_DURATION) {
      console.log('AxleGroupsService: Using cached axle groups data')
      return
    }

    // If we're already fetching, return the existing promise
    if (this.fetchPromise) {
      return this.fetchPromise
    }

    // Fetch new data
    this.fetchPromise = this.fetchAxleGroups()
    try {
      await this.fetchPromise
    } finally {
      this.fetchPromise = null
    }
  }

  /**
   * Force refresh axle groups data
   */
  async refresh(): Promise<void> {
    this.fetchPromise = this.fetchAxleGroups()
    try {
      await this.fetchPromise
    } finally {
      this.fetchPromise = null
    }
  }

  private async fetchAxleGroups(): Promise<void> {
    try {
      console.log('AxleGroupsService: Fetching axle groups from API using RTK Query')
      store.dispatch(setLoading(true))

      // Use RTK Query to fetch the data
      const result = await store.dispatch(apiSlice.endpoints.getAxleGroups.initiate())
      
      if (result.error) {
        throw new Error('Failed to fetch axle groups from API')
      }

      if (!result.data) {
        throw new Error('No data received from axle groups API')
      }

      const data = result.data
      
      // Validate the response structure
      if (!data || typeof data !== 'object' || !Array.isArray(data.truck) || !Array.isArray(data.trailer)) {
        throw new Error('Invalid axle groups response format')
      }

      console.log('AxleGroupsService: Successfully fetched axle groups', {
        truckCount: data.truck.length,
        trailerCount: data.trailer.length,
      })

      store.dispatch(setAxleGroups(data))
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to fetch axle groups'
      console.error('AxleGroupsService: Error fetching axle groups:', errorMessage)
      store.dispatch(setError(errorMessage))
      throw error
    }
  }

  /**
   * Get axle groups for a specific device type
   * Returns cached data if available, otherwise returns empty array
   */
  getAxleGroupsForDeviceType(deviceType: 'truck' | 'trailer' | 'tractor'): Array<{display: string, value: string, available: boolean}> {
    const state = store.getState()
    const { data } = state.axleGroups

    if (!data) {
      console.log('AxleGroupsService: No axle groups data available, returning empty array')
      return []
    }

    // For tractor, use truck axle groups
    const type = deviceType === 'tractor' ? 'truck' : deviceType
    return data[type] || []
  }

  /**
   * Get display names for a device type (for backward compatibility)
   */
  getDisplayNamesForDeviceType(deviceType: 'truck' | 'trailer' | 'tractor'): string[] {
    const axleGroups = this.getAxleGroupsForDeviceType(deviceType)
    return axleGroups.filter(group => group.available).map(group => group.display)
  }

  /**
   * Convert display name to device value
   */
  getValueForDisplay(displayName: string, deviceType: 'truck' | 'trailer' | 'tractor'): string | null {
    const axleGroups = this.getAxleGroupsForDeviceType(deviceType)
    const group = axleGroups.find(group => group.display === displayName)
    return group ? group.value : null
  }

  /**
   * Convert device value to display name
   */
  getDisplayForValue(value: string, deviceType?: 'truck' | 'trailer' | 'tractor'): string | null {
    const state = store.getState()
    const { data } = state.axleGroups

    if (!data) return null

    // If device type is specified, search only in that type
    if (deviceType) {
      const type = deviceType === 'tractor' ? 'truck' : deviceType
      const group = data[type].find(group => group.value === value)
      return group ? group.display : null
    }

    // Search in both truck and trailer
    const allGroups = [...data.truck, ...data.trailer]
    const group = allGroups.find(group => group.value === value)
    return group ? group.display : null
  }

  /**
   * Check if the service has valid cached data
   */
  hasValidData(): boolean {
    const state = store.getState()
    const { data, lastFetched } = state.axleGroups

    return !!(data && lastFetched && (Date.now() - lastFetched) < AXLE_GROUPS_CACHE_DURATION)
  }
}

export default AxleGroupsService.getInstance()
