// Compatibility facade: legacy routes and the modular API share one transfer service/model.
export {
  initiateDeviceTransfer,
  acceptDeviceTransfer,
  confirmDeviceTransfer,
  completeDeviceTransfer,
  cancelDeviceTransfer,
  raiseDispute,
  resolveDispute,
  getDeviceTransfer,
  getDeviceTransfersByDevice,
  getDeviceTransfersByUser,
  getPendingTransfers,
  getDisputedTransfers,
} from "../src/services/deviceTransfer.service.js";
