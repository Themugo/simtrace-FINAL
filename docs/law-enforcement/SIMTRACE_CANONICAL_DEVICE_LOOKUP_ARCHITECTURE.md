# Canonical Device Lookup Architecture

The lookup service resolves IMEI only, using `normalizeDeviceIdentifier`, `isValidDeviceIdentifier` and `hashDeviceIdentifier` from the existing device identifier service. It queries the existing `Device.imeiHash` field and returns a masked identifier plus limited device metadata. It never selects or returns raw `Device.imei`, owner, phone number, location or ownership history.

No-match is explicitly not clearance. Serial lookup is deferred because the current canonical implementation does not establish a verified keyed serial lookup contract.

Every valid search emits a governance event containing an HMAC digest, purpose, actor, authority, scope and outcome; it does not store the raw identifier.
