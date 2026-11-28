# VOYAGE independent cloud backup — staging only

No live app integration, credentials, personal travel records, or provider resources are included. Never publish travel records or secrets to GitHub.

## Provisioning and prerequisites
- Use the owner's Cloudflare Workers Free account and D1 Free database; bind BACKUP_DB, apply schema.sql, set a random BACKUP_TOKEN as a Worker secret. Never put it in browser code.
- Trusted server-side replication/exporter is NOT implemented yet. It must encrypt with AES-256-GCM, unique random 96-bit IV per encryption and authenticated trip_id/version as AAD. Store a recoverable encryption key separately, outside Git and the backup database.
- PUT /v1/snapshot/<trip UUID>/<version>; GET same. Administrative bearer only. Retry identical ciphertext. Different digest for the same version returns conflict; never overwrite. No deletion endpoint or live client writes.
- Receiver validates envelope shape and digest; it does not decrypt or authenticate plaintext. Verify decryption, payload equality, full/delta chain recovery, key custody, and quota monitoring before replicating any live data. Do not copy every full snapshot indefinitely; integrate size-aware delta replication.

## Live failover: not implemented
- Preserve existing login/member access. Independent auth must work even when the primary is offline; never export raw passwords or bearer tokens.
- Verify versions, roles, notification and delete semantics.
- Require a single authoritative writer with an independent epoch/fencing protocol; never switch writers automatically merely because an HTTP request timed out. If fencing is impossible, preserve local pending edits rather than create split-brain.
- Test synthetic concurrent writes, loss of acknowledgement, outage, switch-back, and data integrity. Confirm free-tier budgets; no paid upgrades or data deletions.
- Only after verified restoration and explicit production cutover may the website be configured to use a second provider.

## First Git-connected deployment (2026-11-29)

- Existing Worker `muddy-haze-dafc` is connected to `main` with root `ops/cloudflare-backup` and deploy command `npx wrangler deploy`.
- This documentation-only commit requests the first post-connection build. It changes no application code, data, binding or secret.
- Owner reported the unauthenticated endpoint still returned Hello World before this commit. After the build, expect HTTP 401 `unauthorized`; 503 `not_configured` requires checking runtime bindings and secret. A successful build alone does not validate D1 writes or restoration.
- Production replication and live failover remain disabled until authenticated synthetic round-trip tests and independent recovery checks pass.

Status: receiver/schema prepared; Git connection configured; deployment unverified; no replication or live failover. Existing app unchanged.
