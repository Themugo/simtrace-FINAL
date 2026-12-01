# Camera and OCR Scanner Implementation

Status: browser source implementation added; physical-device testing pending; OCR support is progressive enhancement only.

The active repairer intake now offers camera barcode/QR scanning using `getUserMedia` and the browser `BarcodeDetector` API where available. Supported formats include QR, Code 128/39, EAN, Data Matrix and PDF417. Permission denial, missing camera and unsupported detector are handled without blocking manual entry. Candidate identifiers require operator confirmation. OCR uses the browser's experimental `TextDetector` API where the browser exposes it; it extracts candidates but does not auto-submit them. Browsers without `TextDetector` receive an explicit limitation and can use manual entry or text copied from an authorized OCR tool. No footage is uploaded by this component. Ordinary browser APIs still cannot read protected IMEI hardware identifiers.
