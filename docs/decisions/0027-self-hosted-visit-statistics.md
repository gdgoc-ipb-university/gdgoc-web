# 0027. Self-hosted visit statistics with Umami

- Status: Accepted
- Date: 2026-12-16
- Links: #898, [ADR 0025](0025-backend-on-elysia-bun-postgres.md)

## Context

After leaving Vercel we could not tell which campaigns brought visitors or where teams stopped before registering. The database records completed steps, not visits.

## Decision

Aldio (Web Tech) chose self-hosted Umami. Staff sign in to Umami on its public host. Cloudflare Access can be added later without code changes: set both `ANALYTICS_ACCESS_CLIENT_ID` and `ANALYTICS_ACCESS_CLIENT_SECRET` on the web server.

Build with `NEXT_PUBLIC_ANALYTICS_WWW_ID` and `NEXT_PUBLIC_ANALYTICS_LEAGUE_ID`. Set `ANALYTICS_ORIGIN` at runtime. Without all three, neither host loads the script. `/api/g.js` and `/api/g` keep requests on the visitor's origin, outside the league rewrite. Only the tunnel's connecting IP and browser user agent go upstream with the measurements. Umami uses daily salt rotation and local geolocation.

## Consequences

We manage storage, backups and access. Counts are approximate: Do Not Track, blocked scripts and view-as sessions leave gaps. IDs, invitation codes, page titles and non-UTM parameters do not belong in reports. A visit is not proof of registration or payment.

## Rejected

- GA4: heavier, frequently blocked and would require handling consent for cookies.
- Cloudflare Web Analytics: sampling and blocking, without the custom events and funnels we need.
