# First admin and recovery device

## Constitution
Use only the Firebase Auth and RTDB loopback emulators and generated identities. Never deploy or write to pilot or the working stock. No public bootstrap.

## Specify and clarify
An operator verifies the first admin's device once. A second, independently keyed, approved Android device can restore access if the first must be revoked. Revoking the last approved admin device must fail. An old device must lose stock access, and stock must remain unchanged.

## Plan, tasks and analysis
Extend the existing end-to-end QA, including its conditional transaction, first-admin single-use and browser isolation assertions. Confirm the second device can revoke the first, the first loses access, and the remaining device can approve a replacement. This does not solve loss of every admin device; keep a separately protected operator recovery procedure before rollout.

## Validate
Run the protected blank-start flow in two local emulators on a dedicated test branch with read-only GitHub permissions and no deployment credentials. No real admin has been created by this rehearsal.
