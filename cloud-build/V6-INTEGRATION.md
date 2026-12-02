# V6 Container Track development status

The feature branch is based on ZeroStock main at 1ee327d29162860ae76bf6932c7a85fd8b222524 (V5.3.4). This preserves the shared-device account switch. ContainerTrack source is ce930e822cfd5d43cf9e6b1005e80bf0716ee1c4.

## Implemented source

The Android stage copies the PWA allowlist and injects one module bundle, a section, and navigation entries. The original shared stylesheet, logo, animation and root website files are preserved. The test artifact uses ch.zerogen.zerostock and the existing signing certificate. The PWA build has no module entry or photo UI. APK integrity checks compare each file to the respective staged manifest.

The module contains delivery and return workflows, multiple containers, existing six-photo delivery and one-photo return definitions, historical gallery entries, exact KT matching with leading zeros, local records in a separate database through the existing Capacitor SQLite plugin with revision checks, durable outbox event IDs, local history, warehouse reference links, real OOXML XLSX generation, native sharing, camera/OCR source and notification scheduling. Container Track never invokes a stock booking writer.

ContainerTrack's source feature branch adds a complete backup exporter. The Android importer checks manifest and photo SHA-256 values, previews conflicts, requires confirmation, and retains a copy of the backup before import. The source IndexedDB records are retained.

## Verification recorded on 2026-12-02

Seven data tests passed against Node's SQLite implementation. They cover concurrent KT creation, account isolation, stale revision rejection, lost-response retry identity, backup photo checksum validation, historical photo counts, read-only import preview, duplicate import detection and OOXML archive structure.

The eleven existing source restoration/release tests passed. The restored V6 application's existing test:all suite passed. Local web:build and track:android completed and enforced the separate PWA allowlist. A pixel comparison of the login and inventory screens passed at 360×780 and 1440×960 against V5.3.4, with the version label hidden on both sides. Native hardware behavior still requires verification.

## Open work and activation dependencies

This is an incomplete development implementation. The trusted gateway source now verifies Firebase identity and per-request Android Play Integrity proofs, reads current roles and grants, handles private RTDB transactions and retains event receipts and history snapshots. It is not deployed. The native client requires a deployment-owned endpoint and Google cloud project number and defaults to denied access. No productive Container Track data has been enabled. Candidate RTDB rules deny direct client access under containerTrack. Rules have not been deployed.

Play Integrity recognizes installed builds enrolled for the configured application. A sideloaded test APK may not satisfy PLAY_RECOGNIZED. Device admission needs testing with the actual registered package, signing certificate and Google project. Any hosting or paid-service change requires approval.

The user removed OneDrive from scope on 2026-12-02. Photos are passed to Android Share for a user-selected mail app. A photos-only action supplies numbered JPG attachments. The existing XLSX plus photos action is retained. Four Share tests additionally passed for JPG-only attachments, retained XLSX export, denied or empty exports, and unique attachments for equal container labels. Android Share opening does not establish email delivery. Cloud-upload controls, permission flags and the OAuth callback are removed. Historical imported metadata remains intact.

The transactional gateway and local sync protocol have tests for two employees, conflict detection, response-loss retries, import-only permissions and permission revocation. The official Firebase-emulator integration is required in the feature workflow; its result is recorded in Actions. Real-device Play Integrity verification and deployment admission are still pending. Imported photo metadata can be backed up and retained locally, but cross-device photo availability is pending. HTTP and policy tests check rejection of missing or wrong Android proofs, signing certificates, stale proofs, request replay, role escalation and disabled accounts. They use injected identity/attestation adapters. Live Google Play Integrity and Firebase Auth integration still require an enrolled Android build and reviewed service configuration before productive data can be admitted.

The actual ContainerTrack backup button was tested using an isolated IndexedDB containing a legacy job, a photo Blob and timer storage. Its downloaded archive was decoded with the new importer and original photo bytes matched. The source record remained present.

Additional required checks include a full backup import through Android Filesystem, native camera/OCR, scheduled notifications across restart, sharing to Teams, full visual regression, remote record conflicts, grants revocation, and operational admission of the signed test APK.

## Reproduction

From the repository root, restore to a new directory with node cloud-build/restore-source.mjs NEW_DIRECTORY 6.0.0-beta.1. Install dependencies there, then run npm run web:build, npm run test:all, npm run track:android and node --experimental-sqlite --test android-track/*.test.mjs. The feature branch workflow produces a signed test artifact and has no V6 release publishing job.

Production main, public Pages, production database rules and original ContainerTrack data must remain under explicit release/migration approval.

## Gateway development update on 2026-12-02

The server is in cloud-build/track-gateway. It has its own pinned Node dependencies and uses Firebase Admin and Google Auth with Application Default Credentials on the server. No server credentials enter the APK. See the gateway README for startup and activation requirements.

Public build variables ZEROSTOCK_TRACK_ENDPOINT and ZEROSTOCK_TRACK_PROJECT_NUMBER are compiled into the native bundle only. Both default to empty, which denies access. The private containerTrack subtree remains denied to all direct Firebase clients, including administrators.

Online requests check fresh roles and feature grants. Previously authorized offline sessions have an eight-hour maximum lease bound to the endpoint, account, installation clock and boot count. Revocation on a 401/403 blocks offline fallback in the running session. An offline device can retain its last grant until that bounded lease expires.

Private metadata is transactional and event IDs are idempotent. Identical concurrent KT creation converges, stale competing job changes remain conflicts, and subsequent offline edits are rebased only after an acknowledged earlier revision. A conflicting record's later edits wait for resolution. The module has no warehouse booking writer.

Photo content hashes replace local filesystem paths in shared metadata. JPEG files remain local for Android Share. A different device can see authorized photo metadata but needs its own copy of the JPEG to open or share it. Cross-device transfer of photo bytes is still pending. Listing is paginated, while the private transactional subtree is read as a whole; production-scale performance has not been measured.

The final local update adds tests that immediately close an open photo view when a refreshed grant removes photo access, and that prevent a delayed authorization response from an earlier account session from clearing a new session's view. Sixteen Android-module tests and twelve gateway policy/HTTP/configuration tests pass locally. The official Firebase two-device transaction test passed in Actions run 46855129125 after correcting the SDK's initially empty transaction cache with a live private snapshot.

A cached offline lease is retained on a Firebase token-refresh network failure, while an explicitly disabled or invalid account clears that lease. This transport distinction has its own native-client adapter test.

The user confirmed that no HTTPS server currently exists. A Render Free review template and hosting review are prepared under track-gateway. No hosting account or service has been provisioned. Current provider limits must be verified in the provider dialog because its documentation pages returned HTTP 403 in this environment.

## Remaining operational acceptance work

A user-facing resolution flow for conflicting Container Track edits is still pending. Conflicts and later dependent edits remain durable and blocked instead of replacing another device's changes. The current sync implementation protects data and reports a conflict, while the reconciliation UI still needs implementation.

The 360-degree warehouse links currently use the inventory and journal already loaded by ZeroStock; the journal is limited to its current 200-movement window. A complete historical KT lookup beyond that window is pending.

Real Android camera/OCR, notification behavior across restart and account changes, Android Filesystem import, and handoff to mail/Teams still require hardware acceptance. Server identity and attestation adapters are wired to the official SDKs, but a live enrolled Android proof and a hosted TLS endpoint have not been exercised. Photo-byte transfer between devices remains outside the implemented metadata sync.
