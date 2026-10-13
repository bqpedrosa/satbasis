Refs #12

Additive helpers: sats formatting, an order status label, and a feed page shape.

## Context

The trade feed needs consistent sats formatting and a typed order status so the UI and the cost-basis math agree on units.

## Requirements

1. Add `formatSats(sats: number): string` that renders an integer number of sats with thousands grouped by a thin space.
2. Never use floating point for sats or BTC conversion. Satoshi arithmetic must stay integer arithmetic.
3. `formatSats` returns `—` for null, undefined and negative input.
4. The trade feed must use cursor pagination, per `CONTRIBUTING.md` §4.3, because trades are a high-frequency event feed.

## Out of scope

No new UI components in this change. No cost-basis rework.
