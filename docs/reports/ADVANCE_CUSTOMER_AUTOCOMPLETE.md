# Advance customer autocomplete

31-12-2026. Implemented/verified locally; not deployed.

Add/Edit Advance now uses a searchable ID-valued customer autocomplete. Typing filters the existing authorized customer list by case-insensitive name prefix: a shows names starting with A, al narrows further. Supports mouse selection, Arrow Up/Down + Enter, Escape/Tab, clearing, no-match feedback, and accessible combobox/listbox semantics. Existing UI styling reused.

Typing a new name clears the old selected customer ID, preventing an edit being silently saved against the previous customer. The user must select an existing suggestion; arbitrary names do not create customers. Editing initially highlights the existing selection, so focusing/Enter retains the customer. Advance amount/date and financial backend/formulas are unchanged. The main page's separate All customers filter remains unchanged.

Files:
- src/components/AutocompleteSelect.tsx: authorized-list autocomplete with stable option IDs and keyboard/focus behavior.
- src/pages/Advances.tsx: replace native modal customer select; explicit selection check on save. Source normalized to UTF-8 from existing Windows encoding.
- tests/finance-ui-acceptance.mts: existing finance journey selects a customer through the new control.
- tests/advance-customer-autocomplete.mts: permanent isolated real-API/compiled Chrome regression.

Executed final checks:
- npm run typecheck: PASS.
- npm run build: PASS; existing Rollup annotation/chunk warnings only.
- node --import tsx tests/advance-customer-autocomplete.mts: PASS, exit 0. Prefix/case search, excludes substring-only matches, no results, keyboard/mouse selection, Escape retains modal, Enter does not prematurely submit, selection required, correct customer ID on add/edit, changing a typed search cannot save to the old ID, existing selection retained on focus/Enter, amount unchanged during customer reassignment. Synthetic test records were confined to a newly generated local database/private directory, removed in cleanup.

Screenshot: artifacts/advance-autocomplete/customer-search.png. Full server suite and production deployment not performed. The existing finance acceptance helper was updated but its entire broader suite was not rerun. No production configuration/data or financial formula changed.


Subsequently deployed on 31-12-2026. See HOSTINGER_EDITOR_ADVANCE_DEPLOYMENT.md for live deployment and preservation evidence. Earlier local-status statements above describe the implementation stage.
