# v0.7.13

- Memory selection checkboxes are independent of expandable card headers, including on touch screens.
- Recovery editor separates adding a field, creating a memory, and adding selected text to a chosen field. Cursor-based splitting was removed.
- Added plain-text reading mode and one-click merge of separate fields into the summary while keeping title and keywords as their own fields.
- Recovery requires title, summary, and keywords. Blank optional fields are allowed after a confirmation prompt.
- Recovered replies become drafts in Pending Confirmation. Saving there uses the normal save path; saved source-floor fingerprints guard any inherited hide action.
- Failed summary tasks appear as cards in Pending Confirmation with their range, error, and a direct original-reply recovery action.

Validation: `npm test` (115 tests), JavaScript syntax checks, cloud UI smoke tests, and real-chat API recovery verification.
