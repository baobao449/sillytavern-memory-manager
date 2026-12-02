# v0.7.15

- Failed second and later consolidation replies can be turned into editable drafts. Unchanged selected source memories are restored as parents, so normal confirmation archives them as expected; changed or unavailable sources produce a standalone manual draft with an explicit warning.
- Reply history labels identify first-stage, second-stage, later-stage, and continued-merge responses.
- Confirmed the extension does not disable SillyTavern's native chat send controls while a summary task runs. The progress surface is a non-modal popover; a separate open modal dialog will naturally block background interaction until closed.

Validation: `npm test` (117 tests), JavaScript syntax checks, cloud API consolidation and recovery-flow verification.
