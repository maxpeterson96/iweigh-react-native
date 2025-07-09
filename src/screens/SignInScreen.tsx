"use client"

import { useState } from "react"
import { View, Text, Alert, ScrollView } from "react-native"
import AuthenticationService from "../services/AuthenticationService"
import AuthInput from "../components/AuthInput"
import AuthButton from "../components/AuthButton"
import { styles } from "./styles/AuthStyle"

export default function SignInScreen({ navigation }: any) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [lastResponse, setLastResponse] = useState<string | null>(null)

  const handleSignIn = async () => {
    setLoading(true)
    setLastResponse(null)
    try {
      await AuthenticationService.login(username, password, (resp: string) => setLastResponse(resp))
      navigation.replace("Scan")
    } catch (e: any) {
      Alert.alert("Login Failed", e.message || "Please check your credentials")
    } finally {
      setLoading(false)
    }
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.authCard}>
          <View style={styles.logoContainer}>
            <Text style={styles.title}>Welcome Back</Text>
            <Text style={styles.subtitle}>Sign in to your account to continue</Text>
          </View>

          <View style={styles.formContainer}>
            <AuthInput
              label="Username"
              value={username}
              onChangeText={setUsername}
              placeholder="Enter your username"
              autoCapitalize="none"
            />

            <AuthInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              secureTextEntry
              showPasswordToggle
            />

            {lastResponse && (
              <View style={styles.responseContainer}>
                <Text style={styles.responseText} numberOfLines={5}>
                  {lastResponse}
                </Text>
              </View>
            )}

            <View style={styles.buttonContainer}>
              <View style={styles.authButtonsContainer}>
                <AuthButton
                  title="Sign In"
                  onPress={handleSignIn}
                  loading={loading}
                  disabled={!username || !password}
                />

                <AuthButton
                  title="Create New Account"
                  onPress={() => navigation.navigate("SignUp")}
                  variant="secondary"
                />
              </View>

              <View style={styles.dividerContainer}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>

              <View style={styles.skipButtonContainer}>
                <AuthButton
                  title="Continue without signing in"
                  onPress={() => navigation.replace("Scan")}
                  variant="secondary"
                />
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
