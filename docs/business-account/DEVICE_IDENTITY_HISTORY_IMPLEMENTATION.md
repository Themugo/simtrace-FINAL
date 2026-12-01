# Device identity and history

Business inspection history is connected to the existing canonical `aggregateDeviceHistory` service. It resolves the canonical Device reference already retained by business inspections and returns device registration, permitted incidents, disputes, business inspection and repair lifecycle events. The endpoint uses a repair-manager scope to restrict business and repair encounter visibility to the current organization and assigned branches. Owner/reviewer-only events are filtered for non-elevated members.

External registry verification remains unavailable unless a configured provider returns a verifiable response.
