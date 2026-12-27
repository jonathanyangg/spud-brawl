// Only a configured origin may receive a checkout redirect. Permit local Stripe testing over HTTP.
export function checkoutOrigin(value, testMode) {
  try {
    const u = new URL(value);
    if (u.username || u.password || u.pathname !== '/' || u.search || u.hash) return null;
    if (u.protocol === 'https:' || (testMode && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return u.origin;
  } catch {}
  return null;
}

export function createCheckout(stripe, site, user, pack, attempt) {
  return stripe.checkout.sessions.create({
    mode: 'payment',
    adaptive_pricing: { enabled: false }, // receipts match the catalog in USD
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: pack.cents, product_data: { name: `${pack.coins} Spud Brawl coins` } } }],
    client_reference_id: user.id,
    customer_email: user.email || undefined,
    metadata: { uid: user.id, pack: pack.id, coins: String(pack.coins) },
    success_url: `${site}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/?checkout=cancel`,
  }, { idempotencyKey: `coins-${user.id}-${pack.id}-${attempt}` });
}
