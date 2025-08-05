import { StyleSheet } from "react-native"

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5", // off_white
  },
  scrollContent: {
    flexGrow: 1,
  },
  warningCard: {
    backgroundColor: "#FEF3C7",
    borderLeftWidth: 4,
    borderLeftColor: "#F59E0B",
    margin: 20,
    marginBottom: 10,
    borderRadius: 12,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#F59E0B",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  warningIcon: {
    marginRight: 12,
  },
  warningIconText: {
    fontSize: 24,
  },
  warningContent: {
    flex: 1,
  },
  warningTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#92400E",
    marginBottom: 4,
  },
  warningMessage: {
    fontSize: 14,
    color: "#92400E",
    lineHeight: 20,
  },
  warningArrow: {
    marginLeft: 12,
  },
  warningArrowText: {
    fontSize: 18,
    color: "#92400E",
    fontWeight: "600",
  },
  deviceCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    margin: 20,
    marginTop: 20,
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    overflow: "hidden",
  },
  deviceCardOffline: {
    backgroundColor: "#F8F9FA",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    opacity: 0.7,
  },
  // New header styles matching the design
  deviceHeader: {
    backgroundColor: "#1D4185", // Dark blue background
    padding: 20,
  },
  deviceHeaderOffline: {
    backgroundColor: "#6A7283",
  },
  deviceHeaderContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  deviceHeaderLeft: {
    flex: 1,
  },
  deviceHeaderRight: {
    alignItems: "flex-end",
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
    minHeight: 20,
  },
  infoLabel: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "400",
    width: 110,
    flexShrink: 0,
    textAlign: "right",
  },
  infoValue: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "600",
    flex: 1,
    marginLeft: 6,
  },
  infoValueLarge: {
    fontSize: 20,
    color: "#FFFFFF",
    fontWeight: "700",
    flex: 1,
    marginLeft: 6,
  },
  assetIdLabel: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "400",
    marginBottom: 4,
  },
  assetIdValue: {
    fontWeight: "600",
  },
  deviceLabel: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "400",
    marginBottom: 4,
  },
  deviceValue: {
    fontWeight: "600",
  },
  assetTypeLabel: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "400",
    marginBottom: 4,
  },
  assetTypeValue: {
    fontWeight: "600",
  },
  registrationLabel: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "400",
    marginBottom: 8,
  },
  registrationValue: {
    fontWeight: "600",
  },
  gvwLabel: {
    fontSize: 18,
    color: "#FFFFFF",
    fontWeight: "400",
  },
  gvwValue: {
    fontWeight: "700",
    fontSize: 20,
  },
  // Status badges
  onlineIndicator: {
    backgroundColor: "#41851d",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  onlineText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  offlineIndicator: {
    backgroundColor: "#6A7283",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  offlineText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF",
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
  statusBadgeOffline: {
    backgroundColor: "#6A7283",
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  // Menu button
  menuButton: {
    padding: 4,
  },
  menuButtonContainer: {
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  menuIcon: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "400",
  },
  // Axle Weights Header - Gray section
  axleWeightsHeader: {
    backgroundColor: "#E5E7EB",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: "#D1D5DB",
  },
  axleWeightsTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#6B7280",
    textAlign: "center",
  },
  // Axle Weights List - White section
  axleWeightsList: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  // Linked Assets Container
  linkedAssetsContainer: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  axleWeightItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  axleWeightName: {
    fontSize: 16,
    fontWeight: "500",
    color: "#374151",
  },
  axleWeightValue: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1F2937",
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    justifyContent: "flex-start",
    alignItems: "flex-end",
    paddingTop: 120,
    paddingRight: 20,
  },
  dropdownMenu: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 4,
    minWidth: 180,
  },
  dropdownItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F5F5F5",
  },
  dropdownItemText: {
    fontSize: 16,
    color: "#1D4185",
    fontWeight: "500",
  },
  // Legacy styles (keeping for compatibility)
  deviceName: {
    fontSize: 20,
    fontWeight: "600",
    color: "#1D4185",
  },
  deviceNameOffline: {
    color: "#6A7283",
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
  deviceTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  deviceNameContainer: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 8,
  },
  deviceTitleActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  deviceMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  deviceSerial: {
    fontSize: 14,
    color: "#6A7283",
    fontWeight: "400",
  },
  deviceSerialOffline: {
    color: "#9CA3AF",
  },
  deviceType: {
    fontSize: 12,
    color: "#1D4185",
    fontWeight: "500",
    backgroundColor: "#F5F5F5",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  deviceTypeOffline: {
    color: "#6A7283",
    backgroundColor: "#E5E5E5",
  },
  deviceMetaColumn: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 4,
  },
  weightSection: {
    marginBottom: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#F5F5F5",
  },
  weightHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  weightSectionTitle: {
    fontSize: 16,
    color: "#1D4185",
    fontWeight: "600",
  },
  weightUpdateTime: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  updateTimeText: {
    fontSize: 12,
    color: "#6A7283",
    fontWeight: "500",
  },
  liveDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#41851d",
  },
  primaryWeightContainer: {
    flexDirection: "row",
    gap: 12,
  },
  primaryWeightCard: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 16,
    borderWidth: 2,
    borderColor: "#E2E8F0",
    position: "relative",
  },
  primaryWeightHeader: {
    marginBottom: 8,
  },
  primaryWeightLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1D4185",
    letterSpacing: 0.5,
  },
  primaryWeightSubLabel: {
    fontSize: 10,
    color: "#6A7283",
    fontWeight: "500",
    marginTop: 2,
  },
  primaryWeightValueContainer: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
  },
  primaryWeightValue: {
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  primaryWeightUnit: {
    fontSize: 14,
    fontWeight: "600",
    color: "#6A7283",
    marginLeft: 4,
  },
  axleSection: {
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#F5F5F5",
  },
  axleSectionTitle: {
    fontSize: 16,
    color: "#1D4185",
    fontWeight: "600",
    marginBottom: 16,
  },
  axleGroupsContainer: {
    gap: 12,
  },
  axleGroupCard: {
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    padding: 16,
    position: "relative",
  },
  axleGroupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  axleGroupInfo: {
    flex: 1,
  },
  axleGroupTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 4,
  },
  axleGroupActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  weightIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1D4185",
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 3,
    gap: 3,
  },
  weightText: {
    fontSize: 8,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  menuDots: {
    fontSize: 16,
    color: "#1D4185",
    fontWeight: "700",
  },
  axleWeightInfo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  loadingText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1D4185",
    marginTop: 16,
    textAlign: "center",
  },
  loadingSubtext: {
    fontSize: 14,
    color: "#6A7283",
    marginTop: 8,
    textAlign: "center",
    lineHeight: 20,
  },
  // Loading overlay styles for device card
  deviceCardLoading: {
    opacity: 0.9,
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(255, 255, 255)",
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 12,
    zIndex: 1000,
  },
  loadingOverlayContent: {
    alignItems: "center",
    padding: 20,
  },
  loadingOverlayText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1D4185",
    marginTop: 12,
    textAlign: "center",
  },
  loadingOverlaySubtext: {
    fontSize: 14,
    color: "#6A7283",
    marginTop: 6,
    textAlign: "center",
    lineHeight: 18,
  },
})
