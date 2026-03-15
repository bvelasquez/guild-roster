---
name: mvp-checkpoint-validation
description: Runs milestone validation workflow with lint/typecheck/test/build plus browser flow checks and produces checkpoint approval reports. Use when finishing a major milestone.
---

# MVP Checkpoint Validation

## Workflow

1. Run `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`.
2. Run local app and verify impacted routes in browser.
3. Validate role behavior with leader/officer/member test users.
4. Produce checkpoint report:
   - implemented scope
   - validation evidence
   - known gaps or follow-ups
5. Stop and request user approval before next milestone.
