# 0021. Participants pay the payment service fee

- Status: Accepted
- Date: 2026-12-07
- Links: #611, #461, epic #33, [ADR 0020](0020-league-payments-through-ngonlenin.md) (its fee bullet), [PRD](../TECH_LEAGUE_PRD.md) 8.4, D26 and section 13 questions 4 and 5. Decided by Aldio on 7 December 2026.

## Context

[ADR 0020](0020-league-payments-through-ngonlenin.md) created every payment for exactly the wave's price. Ngonlenin then took two fees out of it before it reached the chapter:
- its platform fee, a rate set per merchant, always deducted;
- the gateway's fee, while `gatewayFeePaidByMerchant` is true (the default): QRIS 0.7%, a virtual account Rp3.500.

So the chapter netted less than the registration fee. Ngonlenin can't charge the payer more by itself. With `gatewayFeePaidByMerchant: false` it only stops counting the gateway's fee, and the payer still pays the amount the league asks for.

## Decision

- **The team pays the payment service fee on top of the registration fee.** The registration fee stays the wave's price, as "Daftar" locked it.
- **The league asks Ngonlenin for the total that nets the registration fee.**
  - For each method, `chargeFor` in `src/lib/league-payment.ts` finds the smallest total whose net after Ngonlenin's own rounding is the price. The net is the total less `Math.round` of the platform rate times the total, and the gateway's fee. The service fee is the difference.
  - The closed formula `ceil((price + fixed fee) / (1 − platform rate − percentage rate))` can be a rupiah too high, so it is only where the search starts.
- **The rates live in `techLeagueFees.service`** (`src/lib/tech-league.ts`) as working values until Program & Development or Ngonlenin confirm them.
  - The platform rate is 2.5%; the rate on `gdgocipb` is not confirmed.
  - The gateway fees are Ngonlenin's map. A virtual account is Rp3.500 at every bank, since the map takes BCA's fee, the highest.
- **`gatewayFeePaidByMerchant` stays `true`.**
- **Each attempt stores three amounts.**
  - `price` is the registration fee, `fee` the service fee, and `amount` the total.
  - The total is what Ngonlenin is asked for and what its paid read must say.
  - The team's price, staff views, the CSV and "Tandai lunas" keep the registration fee. "Tandai lunas" records a bank transfer, with no gateway and no service fee.
- **Staging's `LEAGUE_PAYMENT_TEST`** keeps Rp1.000 as the registration fee and adds the service fee on top, so staging runs the same breakdown and the same paid check as production.
- **The captain sees the fee before paying.** Each method shows its total and its "Biaya layanan pembayaran" before the captain picks one. Every price shown to pay says it is before the service fee. The site says the service fee is the payment provider's and isn't refunded.

## Consequences

- **Totals at the working rates.**

  | Registration fee | QRIS | Virtual account |
  |---|---|---|
  | Rp69.000 | Rp71.281 | Rp74.359 |
  | Rp79.000 | Rp81.611 | Rp84.615 |
  | Rp1.000 (staging) | Rp1.033 | Rp4.615 |

- **The config must follow Ngonlenin.** If the chapter's platform rate or a gateway fee differs from the config, the chapter nets a little more or less than the registration fee until `techLeagueFees.service` is changed. A payment already made keeps the total it was asked for.
- **QRIS is the cheaper choice.** A virtual account's fixed Rp3.500 makes its service fee more than twice QRIS's at these prices.
- **Old attempts.** Attempts from before this change have no `price` or `fee`, so they read as all registration fee. No migration is needed.
- **No refunds**, of the registration fee or the service fee, as before (PRD section 13, question 4).
