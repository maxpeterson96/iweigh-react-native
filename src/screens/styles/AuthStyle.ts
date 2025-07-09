import { StyleSheet } from "react-native"

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
  },
  authCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 24,
    shadowColor: "#1D4185",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
    alignItems: "center",
  },
  logoContainer: {
    marginBottom: 24,
    alignItems: "center",
  },
  logo: {
    width: 64,
    height: 64,
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#1D4185",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: "#6A7283",
    textAlign: "center",
    marginBottom: 32,
    lineHeight: 22,
  },
  formContainer: {
    width: "100%",
  },
  inputContainer: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1D4185",
    marginBottom: 8,
  },
  textInput: {
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    color: "#1D4185",
    backgroundColor: "#F8FAFC",
  },
  textInputFocused: {
    borderColor: "#1D4185",
    backgroundColor: "#FFFFFF",
  },
  passwordContainer: {
    position: "relative",
  },
  showPasswordButton: {
    position: "absolute",
    right: 12,
    top: 14,
    padding: 4,
  },
  showPasswordText: {
    fontSize: 12,
    color: "#1D4185",
    fontWeight: "500",
  },
  responseContainer: {
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    padding: 12,
    marginVertical: 16,
    borderLeftWidth: 3,
    borderLeftColor: "#6A7283",
  },
  responseText: {
    fontSize: 12,
    color: "#6A7283",
    lineHeight: 16,
  },
  buttonContainer: {
    marginTop: 24,
    width: "100%",
  },
  primaryButton: {
    backgroundColor: "#1D4185",
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: "center",
    marginBottom: 12,
  },
  primaryButtonDisabled: {
    backgroundColor: "#6A7283",
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  secondaryButton: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: "center",
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: "500",
    color: "#1D4185",
  },
  loadingContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
    marginLeft: 8,
  },
  linkButton: {
    marginTop: 16,
    paddingVertical: 8,
  },
  linkButtonText: {
    fontSize: 14,
    color: "#1D4185",
    textAlign: "center",
    textDecorationLine: "underline",
  },
  authButtonsContainer: {
    marginBottom: 24,
  },
  skipButtonContainer: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#E5E5E5",
  },
  dividerContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#E5E5E5",
  },
  dividerText: {
    marginHorizontal: 16,
    fontSize: 14,
    color: "#6A7283",
    fontWeight: "500",
  },
})
