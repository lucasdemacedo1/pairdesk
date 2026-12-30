// SPDX-License-Identifier: GPL-3.0-or-later
// A made-up run, so the threads view has something to show before your first one. [seconds in, who, kind, text or files, detail, ok]
const sampleRun = (() => {
  const X = 'Codex', C = 'Claude', Y = 'You', cart = 'src/cart.js', total = 'src/total.js', page = 'src/GiftCard.jsx', css = 'src/checkout.css';
  return [
    [0, X, 'start'], [2, C, 'start'],
    [9, X, 'say', 'I’ll read the cart and find where the total is worked out.'], [12, C, 'read', 'Checkout.jsx, checkout.css'],
    [21, X, 'read', 'cart.js, total.js, orders.js'], [27, C, 'say', 'The checkout form has room for a gift card box under the address.'],
    [38, X, 'send', 'I’ll own the gift card maths: applyGiftCard(code, total) returns {left, used}. OK for the page?'],
    [49, C, 'send', 'Yes. Can it also say why a code was refused? I want to show the reason.'],
    [58, X, 'send', 'It will: {error: "expired" | "empty" | "unknown"}.'],
    [74, X, 'edit', ['src/giftcard.js'], '+export function applyGiftCard(card, total) {\n+  if (!card) return { error: "unknown" };\n+  if (card.expires < Date.now()) return { error: "expired" };\n+  if (card.left <= 0) return { error: "empty" };\n+  const used = Math.min(card.left, total);\n+  return { used, left: card.left - used };\n+}'],
    [81, C, 'edit', [page], '+export function GiftCard({ onApply }) {\n+  const [code, setCode] = useState("");\n+  const [reason, setReason] = useState("");\n+  …'],
    [96, X, 'edit', ['tests/giftcard.test.js'], '+test("never takes more than the total", () => {\n+  expect(applyGiftCard({ left: 50, expires: later }, 20)).toEqual({ used: 20, left: 30 });\n+});'],
    [104, C, 'edit', [css], '+.gift-card { display: grid; gap: 8px; }\n+.gift-card [role="alert"] { color: #b3261e; }'],
    [109, X, 'run', 'npm test -- giftcard', 'PASS  tests/giftcard.test.js\n  4 passed'],
    [124, X, 'edit', [total], ' export function orderTotal(cart, card) {\n-  return subtotal(cart) + shipping(cart);\n+  const full = subtotal(cart) + shipping(cart);\n+  const gift = applyGiftCard(card, full);\n+  return full - (gift.used || 0);\n }'],
    [133, C, 'edit', ['src/Checkout.jsx'], ' <Address />\n+<GiftCard onApply={setCard} />\n <Pay total={orderTotal(cart, card)} />'],
    [146, C, 'run', 'npm run dev', 'Local: http://localhost:5173/\nready in 412 ms'],
    [158, Y, 'send', 'Round money to the cent everywhere, please.'],
    [171, X, 'say', 'Reading your note. I’ll round once, at the end, so cents don’t drift.'],
    [185, C, 'edit', [total], '-  return full - (gift.used || 0);\n+  return Math.round((full - (gift.used || 0)) * 100) / 100;'],
    [193, X, 'send', 'I see you rounded in total.js too. Leave that file to me? I’m changing the same line.'],
    [204, C, 'send', 'Sorry, yes. I’ve put mine back. Yours stays.'],
    [214, X, 'edit', [total, 'src/money.js'], '+import { cents } from "./money.js";\n-  return full - (gift.used || 0);\n+  return cents(full - (gift.used || 0));'],
    [229, X, 'run', 'npm test', 'FAIL  tests/total.test.js\n  ✕ a gift card larger than the order leaves 0 to pay\n    Expected: 0\n    Received: -0', false],
    [236, C, 'say', 'The refused codes now show their reason under the box.'],
    [247, X, 'edit', ['src/money.js'], '-export const cents = n => Math.round(n * 100) / 100;\n+export const cents = n => Math.round(n * 100) / 100 || 0;'],
    [256, X, 'run', 'npm test', 'PASS  tests/total.test.js\nPASS  tests/giftcard.test.js\n  19 passed'],
    [263, C, 'edit', [page, css], '+<p role="alert">{REASONS[reason]}</p>'],
    [279, C, 'run', 'npx playwright test checkout', '  ✓ pays the rest by card after a gift card\n  ✓ shows why a code was refused\n  2 passed (6.1s)'],
    [290, X, 'run', 'git commit -m "Gift cards in the order total"', '[pair/1229/Codex 5b1c2e9] Gift cards in the order total\n 5 files changed, 71 insertions(+), 2 deletions(-)'],
    [298, X, 'send', 'Done: giftcard.js, money.js and total.js, with tests. Merge mine first.'], [303, X, 'end', 'Gift card maths is finished and tested. 19 tests pass.'],
    [314, C, 'run', 'git commit -m "Gift card box on the checkout page"', '[pair/1229/Claude c04d7aa] Gift card box on the checkout page\n 4 files changed, 58 insertions(+)'],
    [322, C, 'end', 'The checkout page takes a gift card and explains a refused one.'],
  ].map(([t, who, kind, x, detail = '', ok = true]) => ({ t, who, kind, ok, detail, text: Array.isArray(x) ? '' : x || '', files: Array.isArray(x) ? x : [] }));
})();
