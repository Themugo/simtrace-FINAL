# Device intake and identifier capture

Manual IMEI entry remains the fallback. User-initiated camera permission and browser `BarcodeDetector` support QR and common barcode formats where the browser implements them. Captured values are placed in the editable form and require user review before submission. Camera denial, missing API, and scan failure preserve manual entry.

OCR-assisted image text recognition is NOT IMPLEMENTED. Browser APIs do not provide a universal OCR capability; adding a vetted OCR engine/provider requires dependency and privacy review. No browser hardware IMEI/serial access is claimed.
