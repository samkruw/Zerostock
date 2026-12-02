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

This is an incomplete development implementation. The trusted gateway server is not implemented beyond policy helpers. The native client requires a deployment-owned endpoint and Google cloud project number and defaults to denied access. No productive Container Track data has been enabled. Candidate RTDB rules deny direct client access under containerTrack. Rules have not been deployed.

Play Integrity recognizes installed builds enrolled for the configured application. A sideloaded test APK may not satisfy PLAY_RECOGNIZED. Device admission needs testing with the actual registered package, signing certificate and Google project. Any hosting or paid-service change requires approval.

The user removed OneDrive from scope on 2026-12-02. Photos are passed to Android Share for a user-selected mail app. A photos-only action supplies numbered JPG attachments. The existing XLSX plus photos action is retained. Four Share tests additionally passed for JPG-only attachments, retained XLSX export, denied or empty exports, and unique attachments for equal container labels. Android Share opening does not establish email delivery. Cloud-upload controls, permission flags and the OAuth callback are removed. Historical imported metadata remains intact.

The remote sync protocol needs its transactional gateway implementation and multi-device tests. Current tests establish local retry behavior only. Imported photo metadata can be backed up and retained locally, but cross-device photo availability is pending. Browser gateway denial and privilege checks need tests against a complete service before productive data can be admitted.

The actual ContainerTrack backup button was tested using an isolated IndexedDB containing a legacy job, a photo Blob and timer storage. Its downloaded archive was decoded with the new importer and original photo bytes matched. The source record remained present.

Additional required checks include a full backup import through Android Filesystem, native camera/OCR, scheduled notifications across restart, sharing to Teams, full visual regression, remote record conflicts, grants revocation, and the signed test APK build.

## Reproduction

From the repository root, restore to a new directory with node cloud-build/restore-source.mjs NEW_DIRECTORY 6.0.0-beta.1. Install dependencies there, then run npm run web:build, npm run test:all, npm run track:android and node --experimental-sqlite --test android-track/*.test.mjs. The feature branch workflow produces a signed test artifact and has no V6 release publishing job.

Production main, public Pages, production database rules and original ContainerTrack data must remain under explicit release/migration approval.
