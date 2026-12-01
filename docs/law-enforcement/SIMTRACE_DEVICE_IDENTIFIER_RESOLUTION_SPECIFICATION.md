# Device Identifier Resolution

Supported in this checkpoint: IMEI only. Normalization removes spaces and hyphens; checksum validation uses the existing service. Resolution uses the existing domain-separated HMAC service and `Device.imeiHash`. Secondary IMEI and serial-number lookup are not claimed because no verified schema/index contract was established for them. Raw values must not enter logs, case records or audit payloads.
