# RC5 candidate Worker transport only

DO NOT MERGE THIS BRANCH INTO MAIN. No frontend deployment. No production database writes. No GitHub Actions trigger was added. This directory is a generated deployment target, not the full App source.

Work source commit: bd8b7db78581de24454fc38830fba2a649afef56.
Audited complete source tree after keep_vars fix: 0aed56098205419510bf750fc335579335d45542.
Expected generated worker.mjs SHA-256: 52d8c1faea0881034d01685a42b4f00fdc04efef0a3598675fd8466752a0fb01.

The exact generated worker.mjs must be uploaded to this directory before preflight can pass. Run node verify.mjs. Do not connect automatic deployment or activate any version until the existing candidate's D1, environment variables, authorization and data-source rights are verified. Never target the backup Worker or main. Runtime credentials must stay in Cloudflare. Existing successful D1 rows must not be reset or overwritten.
