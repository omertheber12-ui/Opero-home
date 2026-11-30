# Vault logins — lane certificate

**Contract branch:** `contract/vault-logins`
**Contract SHA / PR:** `435d1d7` / https://github.com/omertheber12-ui/Opero-home/pull/1

## Locked shapes
See the Needs from contract sections in the house and page plans, and the Locked shapes below. Do not diverge.

## Status
| Lane | Status | PR | Notes for the other lane |
| --- | --- | --- | --- |
| Contract | merged | #1 | House and page rebase onto `contract/vault-logins` |
| House | merged | #2 | Still accepts `vault_save` / `vault_remove`. `vault.items` are login objects. Pending card resent on connect. |
| Page | merged | #3 | Sends `credential_save`, `credential_skip`, `vault_upsert`, `vault_delete`, `vault_reveal`. Handles `credential_request` and login-shaped `vault`. |

## Compatibility
- House accepts old vault messages until the page PR merges.
- Secret values leave the house only on `vault_reveal` (and arrive only on save/upsert). Never listed on `vault`.
