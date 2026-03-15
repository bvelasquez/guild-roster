---
name: role-flow-e2e-testing
description: Executes role-based end-to-end testing using project test account patterns for leader, officer, and member permissions. Use when validating authz and guild lifecycle flows.
---

# Role Flow E2E Testing

## Test Accounts

- `guild-leader01@tahelpya.com`
- `guild-officier01@tahelpya.com`
- `guild-memberNN@tahelpya.com`

## Core Scenarios

1. Guild discovery/apply without share code.
2. Approval and rejection by officer/leader.
3. Leader-only kick behavior.
4. Member leave and reapply behavior.
5. Event cancellation and RSVP deletion behavior.
