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
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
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
    backgroundColor: "#FFFFFF", // white
    borderRadius: 12,
    padding: 20,
    marginBottom: 12,
    shadowColor: "#1D4185", // primary
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
    position: "relative",
    overflow: "hidden", // Prevent content from bleeding outside card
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
  deviceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  deviceName: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1D4185", // primary
  },
  deviceNameOffline: {
    color: "#6A7283",
  },
  deviceActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  configuredBadge: {
    backgroundColor: "#41851d", // scan_green
  },
  unconfiguredBadge: {
    backgroundColor: "#d9a322", // scale_badge
  },
  statusBadgeOffline: {
    backgroundColor: "#6A7283",
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF", // white
  },
  friendlyName: {
    fontSize: 14,
    color: "#1D4185", // primary
    fontWeight: "500",
    marginBottom: 6,
  },
  friendlyNameOffline: {
    color: "#6A7283",
  },
  deviceMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  deviceSerial: {
    fontSize: 14,
    color: "#6A7283", // primary_disabled
    fontWeight: "400",
  },
  deviceSerialOffline: {
    color: "#9CA3AF",
  },
  deviceType: {
    fontSize: 12,
    color: "#1D4185", // primary
    fontWeight: "500",
    backgroundColor: "#F5F5F5", // off_white
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  deviceTypeOffline: {
    color: "#6A7283",
    backgroundColor: "#E5E5E5",
  },
  offlineMessage: {
    marginTop: 8,
    padding: 8,
    backgroundColor: "#FEF3C7",
    borderRadius: 6,
    borderLeftWidth: 3,
    borderLeftColor: "#F59E0B",
  },
  offlineMessageText: {
    fontSize: 12,
    color: "#92400E",
    fontWeight: "500",
  },
  deviceNameContainer: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 8,
  },
  deviceMetaColumn: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 4,
    marginBottom: 8,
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
  weightSection: {
    marginBottom: 16,
    paddingTop: 16,
    // Remove borderTopWidth to prevent white line bleeding into ribbon
    position: "relative",
  },
  weightHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    // Add a subtle separator that doesn't extend to the ribbon
    borderTopWidth: 1,
    borderTopColor: "#F5F5F5",
    paddingTop: 16,
    marginTop: -16,
  },
  weightSectionTitle: {
    fontSize: 16,
    color: "#1D4185", // primary
    fontWeight: "600",
  },
  // Enhanced primary weight display styles
  primaryWeightContainer: {
    flexDirection: "row",
    gap: 12,
  },
  primaryWeightCard: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 12,
    borderWidth: 2,
    borderColor: "#E2E8F0",
    position: "relative",
  },
  primaryWeightHeader: {
    marginBottom: 6,
  },
  primaryWeightLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1D4185",
    letterSpacing: 0.3,
  },
  primaryWeightSubLabel: {
    fontSize: 9,
    color: "#6A7283",
    fontWeight: "500",
    marginTop: 1,
  },
  primaryWeightValueContainer: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
  },
  primaryWeightValue: {
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  primaryWeightUnit: {
    fontSize: 12,
    fontWeight: "600",
    color: "#6A7283",
    marginLeft: 3,
  },
  axleSection: {
    marginBottom: 16,
    paddingTop: 16,
    // Remove borderTopWidth to prevent white line bleeding into ribbon
    position: "relative",
  },
  axleSectionTitle: {
    fontSize: 14,
    color: "#1D4185", // primary
    fontWeight: "500",
    marginBottom: 12,
    borderTopWidth: 1,
    borderTopColor: "#F5F5F5",
    paddingTop: 16,
    marginTop: -16,
  },
  axleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  axleItem: {
    backgroundColor: "#F5F5F5", // off_white
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 80,
  },
  axleName: {
    fontSize: 12,
    color: "#6A7283", // primary_disabled
    fontWeight: "500",
  },
  axleWeight: {
    fontSize: 12,
    color: "#1D4185", // primary
    fontWeight: "600",
  },
  axleMore: {
    fontSize: 12,
    color: "#6A7283", // primary_disabled
    fontStyle: "italic",
  },
  qualityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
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
  floatingButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  favoriteButton: {
    padding: 4,
  },
  favoriteButtonContainer: {
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    minWidth: 32,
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
    fontSize: 18,
    color: "#C0C0C0",
    fontWeight: "600",
  },
  favoriteIconActive: {
    color: "#FFFFFF",
    textShadowColor: "#CC9900",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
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
  ribbonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    textAlign: "center",
    lineHeight: isSmallScreen ? 14 : 16,
    letterSpacing: 0.2,
  },
  ribbonBrand: {
    fontSize: isSmallScreen ? 10 : 12, 
    marginBottom: isSmallScreen ? 3 : 4,
  },
  ribbonType: {
    fontSize: isSmallScreen ? 9 : 11, 
    fontWeight: "600",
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
})
