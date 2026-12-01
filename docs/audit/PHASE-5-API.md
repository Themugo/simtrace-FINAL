# Phase 5 Location API Reference

All endpoints below require a valid Bearer session and persisted active account. JSON responses are abbreviated.

## Consent

`POST /api/location/consents`

```json
{
  "deviceId": "verified-device-object-id",
  "recipientId": "recipient-account-object-id",
  "purpose": "family_safety",
  "scopes": ["current", "history", "updates"],
  "expiresAt": "2026-12-01T12:00:00.000Z"
}
```

Supported purposes: `personal_safety`, `family_safety`, `lost_device_recovery`, `other`. Scopes: `current`, `last_known`, `history`, `updates`, `background`, `share`. Expiry is limited to 90 days.

`GET /api/location/consents` lists consents involving the authenticated account.

`POST /api/location/consents/:id/revoke` revokes consent and associated active/paused sessions.

## Sessions

`POST /api/location/sessions` requires `Idempotency-Key`, a consent with `updates` scope, and an expiry. Session expiry is capped by consent expiry and 24 hours. The response includes the authorized scopes; the native client only requests background OS permission when the server confirms the `background` scope.

`GET /api/location/sessions/:id` returns the authenticated owner's session state and verifies consent remains active.

`GET /api/location/sessions/:id` verifies server session and consent status. `POST /api/location/sessions/:id/pause`, `/resume`, `/stop` control the session.

## Location submission

`POST /api/location/locations`

```json
{
  "sessionId": "tracking-session-object-id",
  "latitude": -1.286389,
  "longitude": 36.817223,
  "accuracyM": 18,
  "capturedAt": "2026-11-27T10:00:00.000Z",
  "source": "os_location",
  "collectionMethod": "foreground",
  "idempotencyKey": "client-generated-unique-value"
}
```

Coordinates are encrypted before persistence. The request is accepted only for the authenticated owner, an active session, valid consent, and matching scope. Background submissions additionally require the `background` scope.

## Reads

- `GET /api/location/devices/:deviceId/current` — owner or recipient with `current` scope.
- `GET /api/location/devices/:deviceId/last-known` — owner or recipient with `last_known` scope.
- `GET /api/location/devices/:deviceId/history?from=ISO&to=ISO` — owner or recipient with `history` scope; 31-day maximum range, 1–200 page size and `before` timestamp cursor.

## Operations

- `GET /api/location/providers/status` — provider capability status.
- `PATCH /api/location/admin/records/:id/legal-hold` — admin/super-admin applies/releases a location-record hold with a mandatory reason.
- `GET /api/location/admin/audit` — admin/super-admin audit metadata only; no coordinate fields.
