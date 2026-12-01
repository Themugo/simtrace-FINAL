# Canonical Device Integration Contract

Canonical Device and LostDeviceReport remain the only source registries. Current police case schema uses ObjectId references (`sourceIncidentId`, `canonicalDeviceId`) that cannot be assumed to resolve across independent databases. A stable opaque-reference contract, signed/authorized resolver, version/freshness/revocation semantics and migration are NOT IMPLEMENTED. Do not enable authority runtime until implemented.
