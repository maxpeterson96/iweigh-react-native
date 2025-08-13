import { WeightUnit } from "../store/settingsSlice"

const KG_TO_LB_RATIO = 2.2046226218
const LB_TO_KG_RATIO = 0.45359237

// Round to the nearest 10s (similar to Android roundOnes function)
const roundOnes = (value: number): number => {
  if (value < 0) {
    return Math.floor((value - 5) / 10) * 10
  } else {
    return Math.floor((value + 5) / 10) * 10
  }
}

export class WeightConverter {
  static getUnitSymbol(weightUnit: WeightUnit): string {
    return weightUnit === "lbs" ? "lbs" : "kgs"
  }
  
  static convertFromKg(weightInKg: number, targetUnit: WeightUnit): number {
    if (targetUnit === "lbs") {
      const poundsValue = weightInKg * KG_TO_LB_RATIO
      return roundOnes(poundsValue)
    }
    return weightInKg
  }
  
  static convertToKg(weight: number, sourceUnit: WeightUnit): number {
    return sourceUnit === "lbs" ? weight * LB_TO_KG_RATIO : weight
  }
  
  static formatWeight(weightInKg: number, options?: {
    unit?: WeightUnit
    showUnit?: boolean
    decimals?: number
  }): string {
    const unit = options?.unit || "kgs"
    const showUnit = options?.showUnit !== false
    const decimals = options?.decimals ?? 0

    // Convert from kg (device) to user's preferred unit
    const convertedWeight = unit === "lbs"
      ? roundOnes(weightInKg * KG_TO_LB_RATIO)
      : weightInKg

    const formattedNumber = convertedWeight.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })

    if (showUnit) {
      return `${formattedNumber} ${unit}`
    }
    return formattedNumber
  }
}