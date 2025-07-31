import { WeightUnit } from "../store/settingsSlice"

const KG_TO_LB_RATIO = 2.20462

export class WeightConverter {
  static getUnitSymbol(weightUnit: WeightUnit): string {
    return weightUnit === "lbs" ? "lbs" : "kgs"
  }
  
  static convertFromKg(weightInKg: number, targetUnit: WeightUnit): number {
    return targetUnit === "lbs" ? weightInKg * KG_TO_LB_RATIO : weightInKg
  }
  
  static convertToKg(weight: number, sourceUnit: WeightUnit): number {
    return sourceUnit === "lbs" ? weight / KG_TO_LB_RATIO : weight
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
      ? weightInKg * KG_TO_LB_RATIO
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