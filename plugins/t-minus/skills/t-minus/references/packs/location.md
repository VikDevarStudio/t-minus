# Location pack

Part of the t-minus skill. Read this when the app stores, shows or shares where people are: nearby users, live location, check-ins, delivery tracking, maps of members. Use the `location-leak` helper first if it exists (`node <skill-dir>/scripts/tminus.mjs location-leak <project-dir>`); its output is a lead list. Test on a local copy with test accounts and made-up coordinates.

- **No trilateration.** "2.3 km away" measured from three spoofed positions can pin a person down. Test: as an attacker test account, set three positions through the API around a victim test account and solve for the victim. Proof: the error is at least the app's promised fuzz (for example 1 km), because distances are rounded or bucketed, positions are snapped to a grid before distances are computed, and very small distances show as "less than 1 km".
- **No raw coordinates in responses.** Test: read every API response that includes other users (search, profiles, feeds, chat). Proof: no exact latitude and longitude for others, even if the UI only shows a city. Photos have location data stripped (`../ugc.md`).
- **Live location really ends.** Test: start sharing, then stop it, let the timer run out, and kill the app. Proof: the server stops storing and serving the position in each case, and a viewer can't keep fetching the last one.
- **Home can't be inferred.** Test: look at location history, heatmaps, check-ins and "last seen" over a week of test data. Proof: history is kept only as long as needed, positions near a saved home are fuzzed, and others can't see patterns by time of day.
- **Least precise permission.** Test: read the permission requests. Proof: approximate location unless the feature truly needs precise; background location only with a clear reason (`../app-store.md`).
- **Safety controls.** Test: block a user. Proof: the blocked user no longer sees distance, position or "nearby" status (`../abuse.md` 8).
