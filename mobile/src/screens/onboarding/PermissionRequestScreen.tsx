import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  StatusBar,
  Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';

const PermissionRequestScreen: React.FC = () => {
  const navigation = useNavigation();
  const [isLoading, setIsLoading] = useState(false);

  const continueToManualVerification = async () => {
    // SIMTRACE does not silently read SMS, SIM identifiers, the phone number or IMEI.
    // Phone verification is completed through the explicit OTP/manual-entry flow.
    setIsLoading(true);
    try {
      navigation.navigate('ManualEntry' as never);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeny = () => {
    // Navigate to manual entry
    navigation.navigate('ManualEntry' as never);
  };

  const openPrivacyPolicy = () => {
    Linking.openURL('https://simtrace.site/privacy');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#0f1117', '#1a1f2e']}
        style={styles.gradient}
      >
        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()}>
              <Text style={styles.backButton}>← Back</Text>
            </TouchableOpacity>
            <Text style={styles.stepIndicator}>Step 2 of 7</Text>
            <View style={styles.placeholder} />
          </View>

          {/* Icon */}
          <View style={styles.iconContainer}>
            <Text style={styles.icon}>🔐</Text>
          </View>

          {/* Title */}
          <Text style={styles.title}>Permission Request</Text>
          <Text style={styles.subtitle}>
            You stay in control of device permissions. Phone verification is completed explicitly; SIMTRACE does not read your SMS inbox, SIM identifiers, phone number or IMEI.
          </Text>

          {/* Permissions List */}
          <ScrollView style={styles.permissionsList}>
            <View style={styles.permissionItem}>
              <View style={styles.permissionIcon}>
                <Text style={styles.permissionIconText}>📱</Text>
              </View>
              <View style={styles.permissionContent}>
                <Text style={styles.permissionTitle}>Phone verification</Text>
                <Text style={styles.permissionDescription}>
                  Enter your number and verify it using the one-time code sent to you
                </Text>
              </View>
            </View>

            <View style={styles.permissionItem}>
              <View style={styles.permissionIcon}>
                <Text style={styles.permissionIconText}>💻</Text>
              </View>
              <View style={styles.permissionContent}>
                <Text style={styles.permissionTitle}>Device information</Text>
                <Text style={styles.permissionDescription}>
                  SIMTRACE uses app-supported device details and does not claim unrestricted access to hardware identifiers
                </Text>
              </View>
            </View>

            <View style={styles.permissionItem}>
              <View style={styles.permissionIcon}>
                <Text style={styles.permissionIconText}>🔒</Text>
              </View>
              <View style={styles.permissionContent}>
                <Text style={styles.permissionTitle}>Device security signals</Text>
                <Text style={styles.permissionDescription}>
                  App-supported signals may help protect your account; they are not a promise of access to protected hardware identifiers
                </Text>
              </View>
            </View>
          </ScrollView>

          {/* Privacy Note */}
          <View style={styles.privacyNoteContainer}>
            <Text style={styles.privacyNote}>
              Permissions are requested only when a feature needs them and after you choose to use that feature. SIMTRACE does not request SMS or telephony access for account verification.{' '}
              <Text style={styles.privacyLink} onPress={openPrivacyPolicy}>
                Learn more
              </Text>
            </Text>
          </View>

          {/* Buttons */}
          <View style={styles.buttonContainer}>
            <TouchableOpacity
              style={[styles.button, styles.primaryButton]}
              onPress={continueToManualVerification}
              disabled={isLoading}
            >
              <Text style={styles.buttonText}>
                {isLoading ? 'Continuing...' : 'Continue'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.secondaryButton]}
              onPress={handleDeny}
              disabled={isLoading}
            >
              <Text style={styles.secondaryButtonText}>
                Enter Manually
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </LinearGradient>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  gradient: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 30,
  },
  backButton: {
    fontSize: 16,
    color: '#94a3b8',
  },
  stepIndicator: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '500',
  },
  placeholder: {
    width: 50,
  },
  iconContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  icon: {
    fontSize: 64,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: '#94a3b8',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 30,
  },
  permissionsList: {
    flex: 1,
    marginBottom: 20,
  },
  permissionItem: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  permissionIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(14, 165, 233, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  permissionIconText: {
    fontSize: 22,
  },
  permissionContent: {
    flex: 1,
  },
  permissionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#e2e8f0',
    marginBottom: 4,
  },
  permissionDescription: {
    fontSize: 13,
    color: '#94a3b8',
    lineHeight: 18,
  },
  privacyNoteContainer: {
    marginBottom: 20,
  },
  privacyNote: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 18,
  },
  privacyLink: {
    color: '#0ea5e9',
    textDecorationLine: 'underline',
  },
  buttonContainer: {
    marginBottom: 20,
  },
  button: {
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryButton: {
    backgroundColor: 'linear-gradient(135deg, #0ea5e9, #6366f1)',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  secondaryButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  secondaryButtonText: {
    color: '#e2e8f0',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default PermissionRequestScreen;
