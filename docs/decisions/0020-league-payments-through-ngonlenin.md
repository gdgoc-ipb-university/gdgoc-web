# 0020. Tech League registration payments through Ngonlenin

- Status: Accepted; who pays the fees superseded by [0021](0021-participants-pay-the-payment-service-fee.md)
- Date: 2026-12-05
- Links: #461, epic #33, [PRD](../TECH_LEAGUE_PRD.md) D7 and D20, shipped in #495 to #501 and #504. Decided by the Lead on 5 December 2026, proposed by Aldio (Web Tech).

## Context

Tech League is open to non-members, and teams register and pay on the league itself (PRD D7, changed 1 December 2026), instead of on Program & Development's form, which staff then imported (#183). Taking payment on the site needs a provider with an API to create and read payments and to report when one is paid. The chapter has no merchant account of its own with a payment gateway. Ngonlenin (`ngonlenin.id`) offers a merchant API with a signed webhook on top of a licensed gateway, and can hold the chapter's merchants.

## Decision

- **Ngonlenin takes Tech League registration payments**, with AsteriPay (formerly iPay88 Indonesia, a licensed gateway) underneath: QRIS by default, or a virtual account at BCA, BNI, BRI, Mandiri, Permata or CIMB Niaga.
- **Two merchants.** Production uses `gdgocipb`, and staging uses `gdgocipbstaging`. Each has its own API key and webhook secret, kept only in its Convex deployment's env (`NGONLENIN_API_KEY`, `NGONLENIN_WEBHOOK_SECRET`).
- **Keys can only create and read payments**, never create transfers.
- **A payment is confirmed by Ngonlenin's signed webhook and by polling.** The webhook (`/league/payments/ngonlenin`, HMAC-SHA256, at most 300 seconds old) and a cron that reads every pending payment each minute both mark a team paid. Each does so only when Ngonlenin's own read says paid for the expected amount.
- **Every payment is created with `gatewayFeePaidByMerchant: true`**, so a team pays exactly the price and the chapter bears the gateway fee. This holds until Program & Development answers whether fees sit inside the price or on top of it (PRD section 13, question 4).

## Consequences

- **Ngonlenin's v1 API.** The league depends on Ngonlenin's v1 merchant API, which lives in its current app; its newer stack has no merchant API yet. The chapter asks Ngonlenin to keep v1 live until at least 30 January 2027 (PRD section 13).
- **No webhook retry.** Ngonlenin sends each webhook once and never retries it, so the minute polling is required, not a backup; a lost webhook only delays "Terdaftar".
- **No idempotency.** Ngonlenin's create has no idempotency key, so the site claims one active payment per team before calling it.
- **Fees and settlement.**
  - AsteriPay's fees are QRIS 0.7% and a flat Rp3.500 per VA. The chapter bears them while `gatewayFeePaidByMerchant` is true.
  - Ngonlenin also charges a platform fee per merchant, still to confirm (PRD section 13).
  - Settlement is T+3 to the chapter's bank account, so the treasurer reconciles the payments CSV with Ngonlenin's settlements.
- **No sandbox.** Ngonlenin has none, so staging takes real payments through `gdgocipbstaging`. Where a wave has no price, `LEAGUE_PAYMENT_TEST` on the development deployment charges a Rp1.000 test price; production never sets it. A Rp1.000 test by virtual account costs the staging merchant more in fees than it brings in.
- **Backup.** If Ngonlenin is down, staff record a bank transfer with "Tandai lunas" and a reason, which goes to the access log. The site processes no refunds and offers no e-wallet or Indomaret payment; whether a refund rule exists at all is Program & Development's to decide (PRD section 13, question 4).
