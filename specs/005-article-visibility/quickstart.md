# Reader visibility (US1, SC-001–002)

Run the migrated backend with pnpm be:dev against isolated fixtures. Add a separate verification task for reader access. From another PowerShell session run the following with the configured local backend origin in TECHBLOG_TEST_ORIGIN.

```powershell
Invoke-RestMethod "$env:TECHBLOG_TEST_ORIGIN/api/v2/articles?skip=0"
Invoke-RestMethod "$env:TECHBLOG_TEST_ORIGIN/api/v2/articles?skip=10"
```

1. Start with historical and newly generated EXTRACTED rows without approval plus rejected and insufficient rows. Expect an empty articles array and no homepage cards. Verify the migration grants zero approvals.
2. Seed approval timestamps directly on eleven synthetic completed candidates in the test database only. Interleave newer hidden rows. Expect ten approved IDs then one, with no repeats or hidden title, URL, body or ID in either response. Confirm the homepage shows only approved cards.
3. Request /api/v2/articles/<hidden-id> and an unknown ID. Both must be unavailable. Verify v1 list and detail deny anonymous and ordinary accounts, while an authenticated ADMIN retains management access. Check skipped redelivery preserves an approved fixture. Remove fixtures after verification.
