# Phase 5 Provider Status

| Provider | Status | Notes |
|---|---|---|
| Native device OS location (Expo Location) | Implemented in source; not device-verified | Foreground permission requested before collection; background permission requested only for explicitly selected background scope. |
| GPS/GNSS | Available through OS location service | Source metadata currently identifies native OS location as `os_gps`; the operating system may fuse multiple sources. SIMTRACE does not claim raw satellite diagnostics. |
| Wi-Fi/cellular/network assisted | OS-managed only; not separately integrated | The mobile OS may use network-assisted positioning, but the app does not directly query cell towers or Wi-Fi databases. |
| Carrier location | Not configured | Requires carrier contract, lawful basis, provider onboarding and signed integration. |
| Manufacturer / MDM | Not configured | No manufacturer or MDM credentials or provider contract supplied. |
| Third-party geolocation | Not configured | No provider credentials or callback verification configured. |
| Powered-off/offline device location | Unavailable | No provider exists to locate powered-off or disconnected devices. |

No adapter is marked connected without onboarding and real integration tests. IMEI remains a device identifier and is not a location sensor.
