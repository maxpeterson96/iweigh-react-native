import { StyleSheet, Dimensions } from "react-native"

const { width: screenWidth } = Dimensions.get("window")
const isSmallScreen = screenWidth < 600

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5", // off_white
  },
  header: {
    backgroundColor: "#FFFFFF", // white
    paddingTop: 10,
    paddingHorizontal: 20,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 10,
  },
  searchContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F5F5", // off_white
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: "#1D4185", // primary
  },
  clearButton: {
    padding: 4,
  },
  clearText: {
    fontSize: 14,
    color: "#1D4185", // primary
  },
  filterButton: {
    backgroundColor: "#1D4185",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    height: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  filterText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  deviceCountContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  deviceCount: {
    fontSize: 14,
    color: "#6A7283", // primary_disabled
    fontWeight: "500",
  },
  scanStatusIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#6A7283", // primary_disabled
  },
  scanStatusActive: {
    backgroundColor: "#41851d", // scan_green
  },
  scanStatusReconnecting: {
    backgroundColor: "#d9a322", // scale_badge (yellow)
  },
  statusRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  lastUpdateText: {
    fontSize: 12,
    color: "#6A7283", // primary_disabled
    fontWeight: "400",
  },
  scanStatusText: {
    fontSize: 12,
    color: "#6A7283", // primary_disabled
    fontStyle: "italic",
    marginTop: 4,
  },
  deviceList: {
    padding: 20,
  },
  deviceCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
    position: "relative",
    overflow: "hidden",
    minHeight: 120,
  },
  deviceCardOffline: {
    backgroundColor: "#F8F9FA",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    opacity: 0.7,
  },
  deviceCardFavorite: {
    borderWidth: 2,
    borderColor: "#FFD700",
  },
  deviceCardWithLinkedDevices: {
    // Keep full border radius on truck card, just remove margin
    marginBottom: 0, // Remove margin so linked cards attach directly
  },
  deviceRibbon: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "#1D4185",
    borderTopLeftRadius: 12,
    borderBottomLeftRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: isSmallScreen ? 4 : 6,
    paddingVertical: 8,
    zIndex: 1,
  },
  deviceRibbonWithLinkedDevices: {
    // Keep full border radius on truck ribbon
  },
  ribbonBrand: {
    color: "#FFFFFF",
    fontSize: isSmallScreen ? 10 : 12,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: isSmallScreen ? 14 : 16,
    letterSpacing: 0.2,
    marginBottom: isSmallScreen ? 2 : 3,
  },
  ribbonType: {
    color: "#FFFFFF",
    fontSize: isSmallScreen ? 9 : 11,
    fontWeight: "600",
    textAlign: "center",
    letterSpacing: 0.1,
  },
  ribbonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    textAlign: "center",
    lineHeight: isSmallScreen ? 14 : 16,
    letterSpacing: 0.2,
  },
  deviceContent: {
    flex: 1,
    paddingVertical: 16,
    paddingRight: 16,
  },
  deviceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center", // Center align to align with truck name
    marginBottom: 4, // Further reduced margin between name and weights
  },
  deviceTitleSection: {
    flex: 1,
  },
  deviceName: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 4,
  },
  deviceNameOffline: {
    color: "#6A7283",
  },
  deviceSerial: {
    fontSize: 12,
    color: "#6A7283",
    fontWeight: "400",
  },
  deviceSerialOffline: {
    color: "#9CA3AF",
  },
  deviceConnection: {
    fontSize: 11,
    color: "#6A7283",
    fontStyle: "italic",
  },
  axleGroupInfo: {
    fontSize: 11,
    color: "#6A7283",
  },
  deviceHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  signalBars: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 1,
    height: 12,
    width: 16,
  },
  signalBar: {
    width: 3,
    backgroundColor: "#E5E5E5",
    borderRadius: 1,
  },
  favoriteButton: {
    padding: 4,
  },
  favoriteButtonContainer: {
    backgroundColor: "#F5F5F5",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    minWidth: 28,
    alignItems: "center",
  },
  favoriteButtonContainerActive: {
    backgroundColor: "#FFD700",
    borderColor: "#FFB000",
    shadowColor: "#FFD700",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  favoriteIcon: {
    fontSize: 16,
    color: "#C0C0C0",
    fontWeight: "600",
  },
  favoriteIconActive: {
    color: "#FFFFFF",
    textShadowColor: "#CC9900",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  weightInfo: {
    marginBottom: 8, // Reduced margin to compress spacing
  },
  weightRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 4,
  },
  weightLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
  },
  weightValue: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1D4185",
  },
  // Legacy styles for backward compatibility
  gvwSection: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 8,
  },
  gvwLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
  },
  gvwValue: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1D4185",
  },
  gcwSection: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 8,
  },
  gcwLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4185",
  },
  gcwValue: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1D4185",
  },
  axleWeights: {
    marginTop: 4,
  },
  axleWeightItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  axleWeightLabel: {
    fontSize: 14,
    color: "#6A7283",
    fontWeight: "500",
  },
  axleWeightValue: {
    fontSize: 14,
    color: "#1D4185",
    fontWeight: "600",
    flex: 1,
  },
  moreAxlesText: {
    fontSize: 12,
    color: "#6A7283",
    fontStyle: "italic",
    marginTop: 4,
  },
  deviceFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  configuredBadge: {
    backgroundColor: "#41851d",
  },
  unconfiguredBadge: {
    backgroundColor: "#d9a322",
  },
  fskBadge: {
    backgroundColor: "#1976D2",
  },
  statusBadgeOffline: {
    backgroundColor: "#6A7283",
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  offlineText: {
    fontSize: 11,
    color: "#6A7283",
    fontStyle: "italic",
  },
  modalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
  },
  filterModal: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 24,
    margin: 20,
    maxWidth: 300,
    width: "100%",
  },
  filterModalTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 20,
    textAlign: "center",
  },
  filterSectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
    marginTop: 16,
    marginBottom: 12,
  },
  filterOption: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    gap: 12,
  },
  filterCheckbox: {
    fontSize: 16,
    color: "#6A7283",
    width: 20,
    textAlign: "center",
  },
  filterCheckboxActive: {
    color: "#1D4185",
    fontWeight: "600",
  },
  filterOptionText: {
    fontSize: 14,
    color: "#1D4185",
    fontWeight: "500",
  },
  filterCloseButton: {
    backgroundColor: "#1D4185",
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 20,
    alignItems: "center",
  },
  filterCloseText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 18,
    color: "#1D4185", // primary
    fontWeight: "500",
    textAlign: "center",
  },
  emptySubtext: {
    fontSize: 14,
    color: "#6A7283", // primary_disabled
    marginTop: 8,
    textAlign: "center",
    lineHeight: 20,
  },
  floatingButton: {
    position: "absolute",
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#1D4185",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  floatingButtonActive: {
    backgroundColor: "#11306A",
  },
  floatingButtonScanning: {
    backgroundColor: "#AA1D1D", // Darker red color matching legacy Kotlin app
    shadowColor: "#AA1D1D",
  },
  floatingButtonIdle: {
    backgroundColor: "#1D4185", // Blue color for start scanning
    shadowColor: "#1D4185",
  },
  floatingButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
  },
  floatingButtonIcon: {
    fontSize: 20,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 3,
  },
  loadingBarContainer: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: "transparent",
    zIndex: 1000,
  },
})
