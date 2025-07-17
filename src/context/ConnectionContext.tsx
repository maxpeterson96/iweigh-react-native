import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react'

interface ConnectionState {
  isReconnecting: boolean
  reconnectingDeviceId: string | null
  message: string
}

interface ConnectionContextType {
  connectionState: ConnectionState
  setReconnecting: (deviceId: string, message: string) => void
  clearReconnecting: () => void
  isDeviceReconnecting: (deviceId: string) => boolean
}

const ConnectionContext = createContext<ConnectionContextType | undefined>(undefined)

interface ConnectionProviderProps {
  children: ReactNode
}

export const ConnectionProvider: React.FC<ConnectionProviderProps> = ({ children }) => {
  const [connectionState, setConnectionState] = useState<ConnectionState>({
    isReconnecting: false,
    reconnectingDeviceId: null,
    message: '',
  })

  const setReconnecting = useCallback((deviceId: string, message: string) => {
    setConnectionState(prev => ({
      ...prev,
      isReconnecting: true,
      reconnectingDeviceId: deviceId,
      message,
    }))
  }, [])

  const clearReconnecting = useCallback(() => {
    setConnectionState(prev => ({
      ...prev,
      isReconnecting: false,
      reconnectingDeviceId: null,
      message: '',
    }))
  }, [])

  const isDeviceReconnecting = useCallback((deviceId: string): boolean => {
    return connectionState.isReconnecting && connectionState.reconnectingDeviceId === deviceId
  }, [connectionState])

  const value: ConnectionContextType = {
    connectionState,
    setReconnecting,
    clearReconnecting,
    isDeviceReconnecting,
  }

  return (
    <ConnectionContext.Provider value={value}>
      {children}
    </ConnectionContext.Provider>
  )
}

export const useConnection = (): ConnectionContextType => {
  const context = useContext(ConnectionContext)
  if (context === undefined) {
    throw new Error('useConnection must be used within a ConnectionProvider')
  }
  return context
}
