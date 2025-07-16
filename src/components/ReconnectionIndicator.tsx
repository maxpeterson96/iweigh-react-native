import React from 'react'
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native'
import { useConnection } from '../context/ConnectionContext'

const ReconnectionIndicator: React.FC = () => {
  const { connectionState } = useConnection()

  if (!connectionState.isReconnecting) {
    return null
  }

  return (
    <View style={styles.container}>
      <View style={styles.indicator}>
        <ActivityIndicator size="small" color="#ffffff" style={styles.spinner} />
        <Text style={styles.text}>{connectionState.message}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 60,
    left: 16,
    right: 16,
    zIndex: 9999,
    pointerEvents: 'none',
  },
  indicator: {
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  spinner: {
    marginRight: 8,
  },
  text: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '500',
  },
})

export default ReconnectionIndicator
