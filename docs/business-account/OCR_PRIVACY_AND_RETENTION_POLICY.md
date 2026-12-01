# OCR privacy and retention

Current capture uses a user-selected image in the browser's experimental native text-detection path; the code does not upload the image to a cloud OCR vendor. OCR output remains a candidate until an operator confirms it. Manual entry is the fallback.

Before adding an OCR engine, select a maintained package and define image size/type limits, local processing where practical, short-lived in-memory processing, no unnecessary image persistence, explicit cloud data-processing authorization if applicable, deletion/retention controls, logging redaction, candidate confidence and human confirmation. OCR must not prove ownership or authenticity.
