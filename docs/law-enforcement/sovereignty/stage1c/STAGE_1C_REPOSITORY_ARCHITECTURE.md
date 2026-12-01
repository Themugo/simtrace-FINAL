# Repository Architecture

The existing law-enforcement services import Mongoose model singletons directly. Investigation service also calls `mongoose.startSession()` on the default connection and queries canonical `Device` and `LostDeviceReport` models directly. Full repository DI refactor is outstanding. The existing authority connection factory is not wired into these repositories.
