# Vault logins — lane certificate

**Contract branch:** `contract/vault-logins`
**Contract SHA / PR:** _(fill after open)_

## Locked shapes
See the Needs from contract sections in the house and page plans, and the Locked shapes below. Do not diverge.

## Status
| Lane | Status | PR | Notes for the other lane |
| --- | --- | --- | --- |
| Contract | in progress | | |
| House | not started | | Keep `vault_save` / `vault_remove` |
| Page | not started | | Ignore unknown types until house ships |

## Compatibility
- House accepts old vault messages until the page PR merges.
- Secret values leave the house only on `vault_reveal` (and arrive only on save/upsert). Never listed on `vault`.
