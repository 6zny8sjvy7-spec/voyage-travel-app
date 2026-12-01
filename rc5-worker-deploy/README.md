# RC5 candidate Worker transport only

DO NOT MERGE THIS BRANCH INTO MAIN. No frontend deployment. No production database writes. No GitHub Actions trigger was added. This directory is a generated deployment target, not the full App source.

Work source commit: bd8b7db78581de24454fc38830fba2a649afef56.
Audited complete source tree after keep_vars fix: 0aed56098205419510bf750fc335579335d45542.
Expected generated worker.mjs SHA-256: 52d8c1faea0881034d01685a42b4f00fdc04efef0a3598675fd8466752a0fb01.

The seven binary artifact parts are lossless transport of the single generated worker.mjs from that complete source. They are not patches or separate source versions. Run node verify.mjs to reconstruct the exact 46220-byte worker and verify every Git blob hash and the full SHA-256, plus target configuration. Do not edit the generated output or the transport pieces.

Cloudflare existing Worker connection is not yet authorized. Do not activate any version before verifying candidate isolation, existing D1, runtime variables, Cron, authorization and data-source rights. Use version upload, not automatic live deployment, during preflight. Never target the backup Worker or main. Runtime credentials must stay in Cloudflare. Existing successful D1 rows must not be reset or overwritten.
