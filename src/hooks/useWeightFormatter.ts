import { useSelector } from 'react-redux'
import { selectWeightUnit, WeightUnit } from '../store/settingsSlice'
import { WeightConverter } from '../utils/WeightConverter'

export const useWeightFormatter = () => {
  const weightUnit = useSelector(selectWeightUnit)

  const formatWeight = (weightInKg: number, options?: {
    showUnit?: boolean
    decimals?: number
  }): string => {
    return WeightConverter.formatWeight(weightInKg, {
      unit: weightUnit,
      showUnit: options?.showUnit,
      decimals: options?.decimals,
    })
  }

  const getUnitSymbol = (): string => {
    return WeightConverter.getUnitSymbol(weightUnit)
  }

  const getCurrentUnit = (): WeightUnit => {
    return weightUnit
  }

  return {
    formatWeight,
    getUnitSymbol,
    getCurrentUnit,
  }
}