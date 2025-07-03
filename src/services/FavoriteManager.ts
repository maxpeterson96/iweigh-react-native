import AsyncStorage from "@react-native-async-storage/async-storage"

const FAVORITES_STORAGE_KEY = "iweigh_favorite_devices"

export class FavoriteManager {
  private static favorites: Set<string> = new Set()
  private static initialized = false

  static async initialize(): Promise<void> {
    if (this.initialized) return

    try {
      const storedFavorites = await AsyncStorage.getItem(FAVORITES_STORAGE_KEY)
      if (storedFavorites) {
        const favoriteArray = JSON.parse(storedFavorites)
        this.favorites = new Set(favoriteArray)
        console.log("Loaded favorites from storage:", favoriteArray)
      }
    } catch (error) {
      console.error("Failed to load favorites from storage:", error)
    }

    this.initialized = true
  }

  static async addFavorite(deviceId: string): Promise<void> {
    this.favorites.add(deviceId)
    await this.saveFavorites()
    console.log("Added favorite:", deviceId)
  }

  static async removeFavorite(deviceId: string): Promise<void> {
    this.favorites.delete(deviceId)
    await this.saveFavorites()
    console.log("Removed favorite:", deviceId)
  }

  static async toggleFavorite(deviceId: string): Promise<boolean> {
    const isFavorite = this.favorites.has(deviceId)
    if (isFavorite) {
      await this.removeFavorite(deviceId)
      return false
    } else {
      await this.addFavorite(deviceId)
      return true
    }
  }

  static isFavorite(deviceId: string): boolean {
    return this.favorites.has(deviceId)
  }

  static getFavorites(): string[] {
    return Array.from(this.favorites)
  }

  static async clearAllFavorites(): Promise<void> {
    this.favorites.clear()
    await this.saveFavorites()
    console.log("Cleared all favorites")
  }

  private static async saveFavorites(): Promise<void> {
    try {
      const favoriteArray = Array.from(this.favorites)
      await AsyncStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteArray))
    } catch (error) {
      console.error("Failed to save favorites to storage:", error)
    }
  }
}
