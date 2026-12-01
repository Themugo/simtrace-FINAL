# OCR identifier recognition

**Status: PARTIAL CAPTURE ONLY — NO MAINTAINED OCR ENGINE.**

The repairer capture UI retains manual entry, camera QR/barcode capture where browser `BarcodeDetector` is supported, and a best-effort experimental browser `TextDetector` path. It presents extracted values as candidates and requires operator review/confirmation. The backend identifier observation contract accepts `ocr_candidate` only when `operatorConfirmed` is true and stores capture method, confidence and confirmation provenance.

No Tesseract.js or other maintained OCR engine dependency exists in the package manifest/lockfile. Browser `TextDetector` is not a reliable cross-browser production OCR service. It is not certified as the prompt's complete OCR feature. Manual and barcode/QR fallback remain available. No browser API is claimed to read protected hardware IMEI/serial values.
