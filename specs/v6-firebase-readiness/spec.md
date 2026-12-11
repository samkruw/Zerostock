# V6 Firebase readiness rehearsal

## Constitution
CHF 0; no real inventory, production rollout, credential disclosure, or public test route. Keep Android access locked.

## Specify and clarify
Show that the pinned production adapter can obtain a scoped Google token, look up a synthetic Firebase account, and use the expected database path with conditional writes. Show that revoked or unavailable identity stops before the database. This rehearsal uses generated keys and fake endpoints only: a pass cannot certify the Cloudflare binding or IAM.

## Plan and tasks
1. Inject a strict fetch double into the actual adapter, allowing only documented Google targets and the prescribed database path.
2. Validate identity, conditional storage, and failure handling using synthetic records.
3. Separately plan a live connectivity check with no public endpoint, no real stock, no added cloud tariff, and no plaintext key in CI. Do not change the active deployment.

## Analyse and validate
Existing Worker health is a lock-state check, not a Firebase check. Existing Worker tests inject an identity stub. This test exercises the underlying OAuth assertion, account lookup and database adapter as a separate layer. Run this test and the gateway regression suite with no credentials.

## Approved cloud rehearsal
Owner approved one temporary, internal read test. No HTTP check route is added. Keep the existing HTTP handler unchanged. A bounded cron handler uses the deployed service account, reads a random empty path outside inventory and looks up a synthetic account ID. No database writes. Logs contain only status and a non-secret run identifier. Remove the cron trigger and restore the previously reviewed locked code; verify closed routes. Stop if the existing secret cannot be inherited or the free limit would be exceeded.
