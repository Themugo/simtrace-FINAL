// screens/devices/DeviceTrackingScreen.tsx - Device tracking screen with live location
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import MapView, { Marker, Polyline, Circle } from 'react-native-maps';
import { locationTrackingService } from '../../services/locationTracking';
import apiClient from '../../api/client';

interface DeviceTrackingScreenProps {
  route: {
    params: {
      deviceId: string;
      consentId?: string;
      sessionExpiresAt?: string;
    };
  };
}

export default function DeviceTrackingScreen({ route }: DeviceTrackingScreenProps) {
  const { deviceId, consentId, sessionExpiresAt } = route.params;
  const [selectedConsentId, setSelectedConsentId] = useState(consentId || "");
  const [consentExpiry, setConsentExpiry] = useState(sessionExpiresAt || "");
  const [consentBackgroundAllowed, setConsentBackgroundAllowed] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locationMeta, setLocationMeta] = useState<{ accuracyM: number; source: string; capturedAt: string; state: string; ageMs: number; quality: string; integrityStatus: string } | null>(null);
  const [locationHistory, setLocationHistory] = useState<Array<{
    latitude: number;
    longitude: number;
    timestamp: number;
  }>>([]);
  const [loading, setLoading] = useState(false);
  const [trackingStatus, setTrackingStatus] = useState<{
    isTracking: boolean;
    hasPermissions: boolean;
    sessionId: string | null;
  }>({ isTracking: false, hasPermissions: false, sessionId: null });

  useEffect(() => {
    // Load an active, device-specific consent before offering collection.
    loadActiveConsent();
    // Check initial tracking status
    checkTrackingStatus();

    // Get initial location
    getInitialLocation();

    // Load location history
    loadLocationHistory();

    return undefined;
  }, []);

  const loadActiveConsent = async () => {
    try {
      const response = await apiClient.get("/location/consents");
      const rows = response.data?.consents ?? [];
      const valid = rows.filter((item: any) =>
        String(item.deviceId) === String(deviceId) &&
        item.status === "GRANTED" &&
        new Date(item.expiresAt).getTime() > Date.now() &&
        Array.isArray(item.scopes) && item.scopes.includes("updates")
      );
      const selected = valid.find((item: any) => String(item._id || item.id) === String(consentId)) || valid[0];
      if (selected) {
        setSelectedConsentId(String(selected._id || selected.id));
        setConsentExpiry(new Date(selected.expiresAt).toISOString());
        setConsentBackgroundAllowed(selected.scopes.includes("background"));
      }
    } catch {
      // Tracking remains unavailable until an active consent can be verified.
    }
  };

  const checkTrackingStatus = async () => {
    const status = await locationTrackingService.getTrackingStatus();
    setTrackingStatus(status);
    setIsTracking(status.isTracking);
  };

  const getInitialLocation = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get(`/location/devices/${deviceId}/current`);
      const location = response.data?.location;
      if (location) {
        setCurrentLocation({ latitude: location.latitude, longitude: location.longitude });
        setLocationMeta({ accuracyM: location.accuracyM, source: location.source, capturedAt: location.capturedAt, state: response.data.state, ageMs: response.data.ageMs, quality: location.quality, integrityStatus: location.integrityStatus });
      } else setLocationMeta(null);
    } catch {
      // No authorized reading is a valid unavailable state.
    } finally { setLoading(false); }
  };

  const loadLocationHistory = async () => {
    try {
      const response = await apiClient.get(`/location/devices/${deviceId}/history`);
      const history = response.data?.locations ?? [];
      setLocationHistory(history.map((item: any) => ({
        latitude: item.latitude, longitude: item.longitude,
        timestamp: new Date(item.capturedAt).getTime(),
      })));
    } catch (error) {
      console.error('Error loading location history:', error);
    }
  };

  const toggleTracking = async () => {
    if (isTracking) {
      // Stop tracking
      const success = await locationTrackingService.stopTracking();
      setIsTracking(false);
      Alert.alert('Tracking Stopped', success
        ? 'Location collection has stopped and the server session was closed.'
        : 'Location collection has stopped on this device. The server stop is queued until connectivity returns.');
    } else {
      // Start tracking
      setLoading(true);
      if (!consentId) {
        Alert.alert('Consent Required', 'Create and approve a location-sharing consent before starting tracking.');
        return;
      }
      const success = await locationTrackingService.startTracking(deviceId, consentId, sessionExpiresAt || new Date(Date.now() + 60 * 60 * 1000).toISOString(), !!backgroundAllowed);
      setLoading(false);
      
      if (success) {
        setIsTracking(true);
        Alert.alert('Tracking Started', 'Device tracking has been enabled');
      } else {
        Alert.alert('Error', 'Failed to start tracking. Please check permissions.');
      }
    }
    
    // Update status
    checkTrackingStatus();
  };

  const refreshLocation = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get(`/location/devices/${deviceId}/current`);
      const location = response.data?.location;
      if (location) {
        setCurrentLocation({ latitude: location.latitude, longitude: location.longitude });
        setLocationMeta({ accuracyM: location.accuracyM, source: location.source, capturedAt: location.capturedAt, state: response.data.state, ageMs: response.data.ageMs, quality: location.quality, integrityStatus: location.integrityStatus });
      } else {
        setLocationMeta(null);
        Alert.alert('Location Unavailable', 'No authorized location reading is available yet.');
      }
    } catch {
      Alert.alert('Location Unavailable', 'Unable to retrieve an authorized location reading.');
    } finally { setLoading(false); }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Device Tracking</Text>
        <Text style={styles.subtitle}>Device: {deviceId}</Text>
      </View>

      {loading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      )}

      {currentLocation && (
        <MapView
          style={styles.map}
          initialRegion={{
            latitude: currentLocation.latitude,
            longitude: currentLocation.longitude,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          }}
        >
          {currentLocation && (
            <>
              <Circle
                center={currentLocation}
                radius={Math.max(1, locationMeta?.accuracyM || 100)}
                strokeWidth={1}
                fillColor="rgba(14,165,233,0.12)"
              />
              <Marker
                coordinate={currentLocation}
                title={locationMeta?.state === 'LIVE' ? "Live Location" : "Last Known Location"}
                description={locationMeta ? `Reported accuracy ±${Math.round(locationMeta.accuracyM)}m` : "Location reading"}
              />
            </>
          )}
          {locationHistory.length > 1 && (
            <Polyline
              coordinates={locationHistory}
              strokeColor="#007AFF"
              strokeWidth={2}
            />
          )}
        </MapView>
      )}

      {locationMeta && (
        <View style={styles.infoContainer}>
          <Text style={styles.infoTitle}>{locationMeta.state === 'LIVE' ? 'Live location' : 'Last known location'}</Text>
          <Text style={styles.infoText}>Reported accuracy: ±{Math.round(locationMeta.accuracyM)} m · Source: {locationMeta.source}</Text>
          <Text style={styles.infoText}>Captured: {new Date(locationMeta.capturedAt).toLocaleString()} · Age: {Math.max(0, Math.round(locationMeta.ageMs / 1000))} seconds</Text>
          <Text style={styles.infoText}>Quality: {locationMeta.quality} · Integrity: {locationMeta.integrityStatus}</Text>
        </View>
      )}

      <View style={styles.statusContainer}>
        <View style={styles.statusItem}>
          <Text style={styles.statusLabel}>Tracking Status</Text>
          <Text style={[
            styles.statusValue,
            { color: isTracking ? '#4CAF50' : '#FF9800' }
          ]}>
            {isTracking ? 'Active' : 'Inactive'}
          </Text>
        </View>
        <View style={styles.statusItem}>
          <Text style={styles.statusLabel}>Permissions</Text>
          <Text style={[
            styles.statusValue,
            { color: trackingStatus.hasPermissions ? '#4CAF50' : '#F44336' }
          ]}>
            {trackingStatus.hasPermissions ? 'Granted' : 'Denied'}
          </Text>
        </View>
      </View>

      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={[styles.button, styles.primaryButton]}
          onPress={toggleTracking}
          disabled={loading}
        >
          <Text style={styles.buttonText}>
            {isTracking ? 'Stop Tracking' : 'Start Authorized Tracking'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, styles.secondaryButton]}
          onPress={refreshLocation}
          disabled={loading}
        >
          <Text style={styles.buttonText}>Refresh Location</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.infoContainer}>
        <Text style={styles.infoTitle}>Tracking Information</Text>
        <Text style={styles.infoText}>{selectedConsentId ? 'An active consent with location-update scope is available for this device.' : 'No active consent was found. Create permission in the Location Permissions area before starting tracking.'}</Text>
        <Text style={styles.infoText}>
          Location tracking uses GPS to continuously update device location.
          Enable tracking to monitor device movement in real-time.
        </Text>
        <Text style={styles.warningText}>
          ⚠️ Tracking consumes battery. Disable when not needed.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333333',
  },
  subtitle: {
    fontSize: 14,
    color: '#666666',
    marginTop: 4,
  },
  loadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  loadingText: {
    color: '#FFFFFF',
    marginTop: 10,
  },
  map: {
    flex: 1,
  },
  statusContainer: {
    flexDirection: 'row',
    padding: 20,
    backgroundColor: '#FFFFFF',
    justifyContent: 'space-around',
  },
  statusItem: {
    alignItems: 'center',
  },
  statusLabel: {
    fontSize: 12,
    color: '#666666',
    marginBottom: 4,
  },
  statusValue: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  buttonContainer: {
    flexDirection: 'row',
    padding: 20,
    gap: 10,
  },
  button: {
    flex: 1,
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryButton: {
    backgroundColor: '#007AFF',
  },
  secondaryButton: {
    backgroundColor: '#4CAF50',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  infoContainer: {
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333333',
    marginBottom: 8,
  },
  infoText: {
    fontSize: 14,
    color: '#666666',
    lineHeight: 20,
  },
  warningText: {
    fontSize: 12,
    color: '#FF9800',
    marginTop: 8,
  },
});
