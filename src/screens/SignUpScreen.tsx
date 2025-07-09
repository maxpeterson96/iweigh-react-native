"use client"

import { useState } from "react"
import { View, Text, Alert, ScrollView } from "react-native"
import { signUpApi } from "../services/api"
import AuthInput from "../components/AuthInput"
import AuthButton from "../components/AuthButton"
import { styles } from "./styles/AuthStyle"

export default function SignUpScreen({ navigation }: any) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)

  const handleSignUp = async () => {
    setLoading(true)
    try {
      const response = await signUpApi(username, password, email)
      if (response.status !== 200) throw new Error("Sign up failed")
      Alert.alert("Success", "Account created! Please sign in.")
      navigation.goBack()
    } catch (e: any) {
      Alert.alert("Sign Up Failed", e.message || "Please try again")
    } finally {
      setLoading(false)
    }
  }

  const isFormValid = username && email && password

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.authCard}>
          <View style={styles.logoContainer}>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>Join us today and get started with your account</Text>
          </View>

          <View style={styles.formContainer}>
            <AuthInput
              label="Username"
              value={username}
              onChangeText={setUsername}
              placeholder="Choose a username"
              autoCapitalize="none"
            />

            <AuthInput
              label="Email Address"
              value={email}
              onChangeText={setEmail}
              placeholder="Enter your email"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <AuthInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Create a password"
              secureTextEntry
              showPasswordToggle
            />

            <View style={styles.buttonContainer}>
              <AuthButton title="Create Account" onPress={handleSignUp} loading={loading} disabled={!isFormValid} />

              <AuthButton title="Back to Sign In" onPress={() => navigation.goBack()} variant="secondary" />
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
