"use client"

import { useState } from "react"
import { View, Text, Alert, ScrollView, Image } from "react-native"
import { useSignUpMutation } from "../store/apiSlice"
import AuthInput from "../components/AuthInput"
import AuthButton from "../components/AuthButton"
import { styles } from "./styles/AuthStyle"

export default function SignUpScreen({ navigation }: any) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [email, setEmail] = useState("")

  const [signUp, { isLoading }] = useSignUpMutation()

  const handleSignUp = async () => {
    try {
      const result = await signUp({ username, password, email }).unwrap()
      Alert.alert("Success", "Account created! Please sign in.")
      navigation.goBack()
    } catch (e: any) {
      Alert.alert("Sign Up Failed", e.data?.message || e.message || "Please try again")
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
            <Image
              source={require("../assets/logo.jpeg")}
              style={{ width: 240, height: 240, resizeMode: "contain" }}
            />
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
              <AuthButton title="Create Account" onPress={handleSignUp} loading={isLoading} disabled={!isFormValid} />

              <AuthButton title="Back to Sign In" onPress={() => navigation.goBack()} variant="secondary" />
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
