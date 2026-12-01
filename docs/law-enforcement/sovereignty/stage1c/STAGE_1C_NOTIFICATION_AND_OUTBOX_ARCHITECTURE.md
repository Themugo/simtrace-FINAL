# Notification and Outbox Architecture

`NotificationOutbox` is a Mongoose model currently registered on the default connection. Existing notification worker was not moved. No authority-local queue, worker, retry, dead-letter or delivery integration was provisioned. Sensitive payloads must not be sent to provider telemetry.
