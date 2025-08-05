import { configureStore } from '@reduxjs/toolkit'
import { setupListeners } from '@reduxjs/toolkit/query'
import { apiSlice } from './apiSlice'
import deviceConnectionReducer from './deviceConnectionSlice'
import settingsReducer from './settingsSlice'
import axleGroupsReducer from './axleGroupsSlice'

export const store = configureStore({
  reducer: {
    [apiSlice.reducerPath]: apiSlice.reducer,
    deviceConnection: deviceConnectionReducer,
    settings: settingsReducer,
    axleGroups: axleGroupsReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(apiSlice.middleware),
})

setupListeners(store.dispatch)

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
