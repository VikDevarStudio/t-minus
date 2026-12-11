# Location Leak: Does the API Give Away Where People Are?
**Phase:** B Security (privacy of people's location; also feeds D Legal)
**Applies when:** the app stores or shows the location of people: users, drivers, couriers, riders, members, children
**Helper:** `node <skill-dir>/scripts/tminus.mjs location-leak <project-dir>`

Why it matters: raw coordinates with five or six decimals locate a home to within a metre or so. An exact "2.347 km away" from three different spots pins a person down by trilateration. Live sharing that never ends keeps broadcasting long after the trip. Middleware that saves location on every request builds a movement history nobody agreed to.

## What the helper checks
- Where people's location is stored (CREATE TABLE in code, Django models, Mongoose schemas on people-like names).
- Responses that return those rows whole (`SELECT *`), select the coordinates, or return the whole user record; DRF serializers that include the coordinates or use `__all__`. Rounding, jitter or bucketing in the handler clears the flag.
- Distances computed (haversine, 6371, ST_Distance, geodesic) and returned unrounded.
- Live location sharing flags with no end condition (duration, expiry, end of trip).
- Middleware that writes location or IP geolocation on every request.
Places (shops, venues, listings) are not people and are not flagged.

## Manual steps
1. On a local copy with two test accounts, call every endpoint that returns other people (search, nearby, matches, driver tracking, order tracking) as the second account and look for raw coordinates and exact distances.
2. Move the second account to three positions (a fake location in the request) and see whether the distances let you work out the first account's position.
3. Check how long live sharing lasts and whether the server ends it, not just the app screen.
4. Check retention: how many old locations are kept, and whether the privacy policy says so.

## Proving a fix
- Responses hold only rounded or jittered coordinates (2-3 decimals, roughly 1 km to 100 m), a neighbourhood, or a distance bucket ("under 1 km").
- Repeating the three-position test no longer narrows the position below the bucket size.
- Sharing stops on the server at its end time; a test proves the position is no longer returned after it.

## In the report
A table: endpoint or serializer, whose location, precision returned, fix, proof. The person's own location shown back to them is low risk; other people's raw location is a finding.
