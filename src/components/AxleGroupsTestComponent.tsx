// Test component to verify axle groups API integration
// This can be temporarily added to any screen to test the integration

import React, { useEffect } from 'react'
import { View, Text } from 'react-native'
import { useSelector } from 'react-redux'
import { selectAxleGroups, selectAxleGroupsLoading, selectAxleGroupsError } from '../store/axleGroupsSlice'
import AxleGroupsService from '../services/AxleGroupsService'

export const AxleGroupsTestComponent: React.FC = () => {
  const axleGroups = useSelector(selectAxleGroups)
  const isLoading = useSelector(selectAxleGroupsLoading)
  const error = useSelector(selectAxleGroupsError)

  useEffect(() => {
    console.log('AxleGroupsTestComponent: Current state:', {
      hasData: !!axleGroups,
      isLoading,
      error,
      truckCount: axleGroups?.truck?.length || 0,
      trailerCount: axleGroups?.trailer?.length || 0,
    })

    // Test the service methods
    if (axleGroups) {
      console.log('Testing service methods:')
      
      // Test getting display names for truck
      const truckDisplayNames = AxleGroupsService.getDisplayNamesForDeviceType('truck')
      console.log('Truck display names:', truckDisplayNames)
      
      // Test converting display to value
      if (truckDisplayNames.length > 0) {
        const firstDisplayName = truckDisplayNames[0]
        const deviceValue = AxleGroupsService.getValueForDisplay(firstDisplayName, 'truck')
        console.log(`Display "${firstDisplayName}" -> Device value "${deviceValue}"`)
        
        // Test converting value back to display
        const backToDisplay = AxleGroupsService.getDisplayForValue(deviceValue!, 'truck')
        console.log(`Device value "${deviceValue}" -> Display "${backToDisplay}"`)
      }
    }
  }, [axleGroups, isLoading, error])

  return (
    <View style={{ padding: 10, backgroundColor: '#f0f0f0', margin: 10, borderRadius: 5 }}>
      <Text style={{ fontWeight: 'bold', fontSize: 16 }}>Axle Groups Test</Text>
      <Text>Loading: {isLoading ? 'Yes' : 'No'}</Text>
      <Text>Error: {error || 'None'}</Text>
      <Text>Truck Groups: {axleGroups?.truck?.length || 0}</Text>
      <Text>Trailer Groups: {axleGroups?.trailer?.length || 0}</Text>
      
      {axleGroups?.truck && (
        <View style={{ marginTop: 10 }}>
          <Text style={{ fontWeight: 'bold' }}>Truck Axle Groups:</Text>
          {axleGroups.truck.slice(0, 3).map((group, index) => (
            <Text key={index} style={{ fontSize: 12 }}>
              • {group.display} ({group.value}) - {group.available ? 'Available' : 'Unavailable'}
            </Text>
          ))}
        </View>
      )}
    </View>
  )
}
