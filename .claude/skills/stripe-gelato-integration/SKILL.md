---
name: stripe-gelato-integration
description: Project contract for the Memoria Print store - Stripe payments, Gelato print-on-demand fulfilment, webhooks, idempotency, order states and data model. Use when designing, implementing or reviewing checkout, payment, webhook, refund or fulfilment code.
---

# Stripe + Gelato in Memoria Print

Plan: `docs/espacos/ecommerce-gelato-pagamentos.md` (sections 3, 6.4, 7, 9, 10). It is a proposal; re-read the section you need, do not rely on this summary for details. Gelato contract items are `[confirmar]` until checked in official docs. Never present unverified API details as fact.

## Flow (target)

1. Browser sends cart ids and quantities. Server re-prices, creates `orders` (draft) + receivable + `payment_sessions` in one transaction, creates a Stripe Checkout Session with `client_reference_id` = order id, returns the URL.
2. Stripe webhook: verify signature on the raw body, insert into `payment_gateway_events` (unique provider event id; duplicate = ignore), register `payments` idempotently by `external_ref`, enqueue "send to Gelato", answer 2xx fast.
3. Send to Gelato only when: payment confirmed, and (personalized) art approved. Use a deterministic `orderReferenceId` derived from the order id. Store in `pod_orders`.
4. Gelato webhook updates `pod_orders` / shipments / tracking; states only move forward; notify the customer via the existing notifications and order tracking portal.
5. Refunds go through the Stripe API and are recorded; `payments` rows stay immutable.

## Invariants (reject any change that breaks one)

- Payment truth = verified webhook, never the browser redirect.
- One paid order -> at most one Gelato order; one Stripe event -> at most one effect.
- Amounts: integer cents + currency. Prices are never read from the client.
- No card data in server or database. Secrets server-only, no `VITE_` prefix.
- Gateway-originated payments are not editable in the ERP UI; manual payments (cash, transfer) remain.
- Webhook handlers: store first, process after, safe to replay, tolerate out-of-order delivery.
- Unpaid orders expire per method; expiry must not leave stock or production side effects.

## Project fit

- Provider code behind interfaces (`PaymentGateway`: create session, read state, refund, verify webhook; a POD provider interface for Gelato), as `storage/types.ts` does for R2.
- SQL functions with `has_action(...)`; new actions `shop.*`, `payments.gateway`, `payments.refund`, `pod.*` (plan section 7.4), registered in `Action` and the SQL catalog, not auto-granted. Run `npm run check:consistency`.
- Tables from plan section 7: `shop_carts`, `shop_cart_items`, `shop_addresses`, `payment_sessions`, `payment_gateway_events`, `payment_disputes`, `pod_providers`, `pod_variant_links`, `print_files`, `pod_orders`, `pod_order_items`, `pod_shipments`, `pod_events`. New migration files only; never edit existing ones.
- Webhooks have no user session and need the service role: scope it to the minimum writes.
- Cloudflare runtime: verify the Stripe SDK and webhook verification work on Workers before choosing them; no Node-only assumptions.
- UI strings pt-BR, brand tone (avoid "compre", "promoção", "exclusivo"). Legal copy (terms, 14-day withdrawal with the made-to-order exception, privacy) is a product/legal decision.

## Open decisions (ask, do not assume)

Markets and currency, shipping charge policy, guest vs account checkout, when personalized orders are paid, certified invoicing service, Gelato plan, non-print products, defect reprint and return policy, separation of fair stock vs online POD offer.

## Test scenarios to require

Duplicate webhook; out-of-order events; bad signature; amount mismatch vs order; retry after Gelato 5xx without a duplicate order; expired session; payment after expiry; refund after shipment; file below required resolution; partial shipment.
