# Online Android pilot

This pilot build targets only the separate ZeroStock test Firebase project and its Cloudflare Worker. The GitHub Actions build uses a dedicated certificate; it does not sign or update the production app. Cloudflare uses a runtime secret that never belongs in the APK or repository.

For the first Android test, use a fictional KT order with leading zeroes and verify the container serial and return status from both module views. Enroll only a reviewed test device before trying the live sync.
