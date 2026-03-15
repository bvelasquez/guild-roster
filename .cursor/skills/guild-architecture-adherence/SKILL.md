---
name: guild-architecture-adherence
description: Verifies backend and frontend changes follow guildmanager domain and architecture rules for multi-tenant membership, scheduling, and attendance lifecycle behavior.
---

# Guild Architecture Adherence

## Validate

- Collection naming includes `guildmanager-` prefix.
- Guild-scoped authorization checks are backend enforced.
- Invite flow remains convenience; search/apply remains primary-capable.
- Event cancellation deletes attendance records.
- UTC persistence and local timezone rendering remain intact.
