# Native V6 recovery acceptance
Constitution: test branch only; no live credentials, production package, network permission or distribution.
Specify / Clarify: V5 cannot read Track; this test covers users with existing V6 Track data. Preserve both sides of an in-place upgrade.
Plan / Tasks:
1. Build pinned Beta.21, current candidate and pinned Beta.21 recovery (codes 76→77→78, same disposable signer, test ID).
2. Seed one mock return and a JPEG inside the native app on 76. Install 77 in place, verify the old record, photo bytes, archive creation and pending records. Write a second return/photo.
3. Install 78 in place; re-open and verify both returns/photos and both original queue snapshots. The runner only reads app evidence; it must not write fixtures into Android data.
4. Validate codes/signers and APK permission isolation; reject any claim of production compatibility, camera/UI, Outlook, or live booking.
Analyze: Capacitor SQLite and Filesystem must be real; no web or SQLite stubs; no native UI and no Firebase transport required to test this specific boundary.
