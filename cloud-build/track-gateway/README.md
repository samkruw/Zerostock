# Container Track trusted gateway

This source is prepared for review and testing. No service is deployed by this repository's workflows. Production database changes, hosting selection, credentials and device admission require approval.

Use Node 22.13 or later. Run npm ci and npm test in this directory. The service starts with npm start after its server-side configuration is supplied.

## Runtime configuration

TRACK_PROJECT_ID identifies the existing Firebase project. TRACK_DATABASE_URL is its HTTPS Realtime Database URL. PORT defaults to 8787 and TRACK_BIND_HOST defaults to 127.0.0.1. A TLS reverse proxy must expose the service over HTTPS at / or /track. Server-side Application Default Credentials need access to the existing Firebase project and the Google Play Integrity decoding API. Use workload identity or an approved server credential binding. Credentials belong on the server.

The Firebase identity is verified with revocation checking. Google decodes each Play Integrity token. The package, existing APK certificate, recognized app verdict, device verdict, timestamp and exact request hash must match. A captured successful request cannot be replayed. A sideloaded APK might fail PLAY_RECOGNIZED; registration and installation through the admitted Android distribution need validation.

All reads and writes to containerTrack use the trusted service. Direct Firebase client access stays denied by the candidate rules. The service reads users/{uid} for existing roles and active status. Only administrators may assign read, write, photos, export and import grants to employee accounts. No HTTP input can supply the caller's role or effective grant.

The server supports authorize, list, sync, getGrants and setGrants. It never modifies warehouse stock, users or roles. Event receipts and record revisions support retries and concurrent offline edits. Shared photo metadata uses content hashes. The service has no photo-byte upload endpoint.

## Android build configuration

Set the public repository variables ZEROSTOCK_TRACK_ENDPOINT and ZEROSTOCK_TRACK_PROJECT_NUMBER only after approving the configured service and Google project. The staging script requires a public HTTPS URL and a numeric cloud project number. Empty values keep access closed. Both variables contain public identifiers.

The source uses a bounded eight-hour offline authorization lease. Test device reboot, revocation, disabled accounts and actual Google/Firebase proof verification before productive admission. This repository adds no paid deployment or billing plan.

## Verification

service.test.mjs tests HTTP and policy behavior with injected verifier/repository adapters. firebase.test.mjs additionally tests the real Firebase Admin RTDB transaction adapter and two isolated SQLite clients against the official local demo-project emulator. The test refuses a non-local emulator address. The feature workflow runs both suites before staging the signed test APK.

The emulator test preserves leading zeros, simultaneous KT creation, a lost response, competing job revisions, immediate write-grant revocation and unchanged warehouse stock. Native hardware, actual Play Integrity decoding and a hosted TLS endpoint require separate acceptance.
