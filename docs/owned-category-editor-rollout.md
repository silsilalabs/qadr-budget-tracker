# Owned category editor: default-off handoff

> The pilot switches this page mentions were removed in `20261218000800_remove_household_pilot_switches.sql`. Access now follows membership and role alone.

The category storage/read migration is followed by a scoped create/rename capability. These migrations are a draft. Do not enable writes or manually seed owned rows in production. The feature has no merge/rename-by-name cleanup and does not convert existing explicitly shared categories into household-owned rows.

- An active owner/editor may create or rename if enabled. A viewer can read, not write. A same-name personal category is separate. A name collision within the same household fails; renames keep category IDs.
- The existing legacy table API does not expose owned rows. Existing shared-personal categories and controls do not move to the owned section. The new section is absent with rollout off in a clean workspace, and read-only for existing owned rows after a gated rollback.
- Legacy writes cannot add or reassign owned categories on transactions, splits, schedules, budgets, rules, alerts, or ML examples. This deliberately excludes owned categories from transaction/import selectors for now; a scoped link and retirement API must come later. The editor is honest about this limitation.
- Owned categories do not disappear when an editor leaves or has a user record removed. Removing a household with owned data stops before detaching the category; **no retirement or repatriation workflow is included**.
- New web/mobile JSON code asks the authoritative database capability before export and during actual restore execution. It refuses input flagged as owned, and a destination that can't faithfully round-trip. The older client cannot interpret the new ownership or call the safeguard. Before enabling, ship a supported upgrade/backup policy, test end-to-end on a disposable Supabase project with the real roles/PostgREST, and implement scoped links and category retirement. Preserve the old code path for personal/shared-in presets and historical imports.
- Check migration IDs against integration branches before any deployment. Do not run synthetic fixtures against production. No hosted database has been touched by this checkpoint.
