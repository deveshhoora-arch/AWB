HOORA DISPATCH — Setup

1. Create a Google Sheet. Open Extensions > Apps Script and replace Code.gs with the included Code.gs.
2. In Project Settings > Script Properties set DISPATCH_KEY to a long random secret and FOLDER_ID to the ID of a Drive folder accessible to the script owner.
3. Deploy as a web app, executing as the owner. Choose an access setting appropriate for your organization and intended users. Browser access must match that setting. Public access with a shared key is suitable only for a controlled pilot. Use organization authentication and role-based access for production.
4. Host the contents of this folder on an HTTPS static host. Open index.html, enter the deployed /exec URL and key in Connection settings. Camera access requires HTTPS and permission. External PDF and scanner libraries require internet access.
5. Upload a PDF, review its extracted manifest ID, courier and AWBs, then save. Tick one or more manifests of the same courier and scan them together; one FE signature completes each of them with its own signed PDF. The URL, key, selection and scan data stay saved in the browser until you clear them. After syncing, enter FE details and sign. Acknowledge pending parcels before completing handover.

Data
The script creates DispatchManifests, DispatchAWBs and DispatchAudit sheets. Original PDFs, signature images and signed PDFs are saved separately in the configured Drive folder. Manifest IDs must be unique. The browser retains queued scans in local storage and retries when online. Initial manifest selection requires a connection. Keep the same browser to recover queued scans.

PDF limitations
Extraction is text based and requires review. Scanned images need manual AWB entry. The signed PDF retains the original pages and marks AWBs when their text can be matched. It adds a handover receipt page. Signature placement on the original is attempted when there is clear space beside the FE Signature label. Exact footer placement and checkbox alignment require a template-specific coordinate mapping and validation against the actual courier PDF. Review a test PDF before operational use. The provided archive did not contain the referenced sample PDF.

Deployment checks
Test duplicate and invalid scans, the same AWB on two manifests, offline retry, pending acknowledgement, signature capture, locking and Drive output with a sample manifest. The backend has not been deployed or tested against Google services. Restrict access to signatures and phone numbers and define retention rules.
