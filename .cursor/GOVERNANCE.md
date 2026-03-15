# Cursor Governance Index

This project uses local Cursor rules and skills to enforce MVP quality and maintainability.

## Rules

### Global (`alwaysApply: true`)

- `.cursor/rules/project-core-guardrails.mdc`
- `.cursor/rules/testing-and-gates.mdc`
- `.cursor/rules/firebase-project-safety.mdc`
- `.cursor/rules/test-account-conventions.mdc`

### File-scoped

- `.cursor/rules/frontend-ui-routing.mdc` (`apps/web/**/*.{ts,tsx,css}`)
- `.cursor/rules/functions-api-contracts.mdc` (`apps/api/**/*.{ts,js}`)
- `.cursor/rules/docs-sync-requirements.mdc` (`docs/**/*.md`)

## Skills

- `.cursor/skills/mvp-checkpoint-validation/SKILL.md`
- `.cursor/skills/firebase-deploy-operations/SKILL.md`
- `.cursor/skills/role-flow-e2e-testing/SKILL.md`
- `.cursor/skills/frontend-mobile-ux-review/SKILL.md`
- `.cursor/skills/guild-architecture-adherence/SKILL.md`
