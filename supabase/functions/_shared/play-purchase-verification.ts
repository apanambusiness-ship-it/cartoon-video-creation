// Server-only Google Play purchase verification. No HTTP handler, entitlement
// mutation, consumption or deployment is provided by this module.
export const PLAY_PACKAGE = 'in.apanam.studio';
export const PLAY_PRODUCTS = Object.freeze({
  apanam_registration_15d: Object.freeze({ plan: 'registration', days: 15, option: 'standard' }),
  apanam_manual_30d: Object.freeze({ plan: 'manual', days: 30, option: 'standard' }),
} as const);
export type PlayProductId = keyof typeof PLAY_PRODUCTS;
type Environment = 'test' | 'live';
type Obj = Record<string, unknown>;
const object = (x: unknown): Obj =>
  x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Obj : {};
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), n => n.toString(16).padStart(2, '0')).join('');
const utf8 = new TextEncoder();
function fail(reason: string): never { throw new Error(reason); }
function product(id: unknown): PlayProductId {
  if (typeof id !== 'string' || !Object.hasOwn(PLAY_PRODUCTS, id)) fail('Unknown Play product');
  return id as PlayProductId;
}

// Call only with a server-authenticated canonical Supabase user UUID.
// The key must be kept exclusively on the server and stable across purchases.
// Google permits at most 64 characters; hex SHA-256 is exactly 64.
export async function playAccountBinding(userId: string, key: Uint8Array, environment: Environment): Promise<string> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(userId) ||
      key.byteLength < 32 || (environment !== 'test' && environment !== 'live')) fail('Invalid binding configuration');
  const signingKey = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', signingKey, utf8.encode('apanam:play:v1:' + environment + ':' + userId)));
}

export type VerifiedPlayEvidence = Readonly<{
  productId: PlayProductId;
  plan: 'registration' | 'manual';
  durationDays: 15 | 30;
  environment: Environment;
  orderId: string;
  accountBinding: string;
  completedAt: string;
  tokenDigest: string;
  disposition: 'unprocessed' | 'requires_existing_ledger';
}>;

// Trust ONLY a response fetched directly from Google's authenticated API;
// this exported parser exists to support fixture-based regression tests.
export function validatePlayResponse(
  raw: unknown, expected: { productId: PlayProductId; accountBinding: string; environment: Environment }
): Omit<VerifiedPlayEvidence, 'tokenDigest'> {
  const id = product(expected.productId), config = PLAY_PRODUCTS[id];
  if (!/^[a-f0-9]{64}$/.test(expected.accountBinding) || !['test', 'live'].includes(expected.environment))
    fail('Invalid verification context');
  const purchase = object(raw);
  if (object(purchase.purchaseStateContext).purchaseState !== 'PURCHASED') fail('Purchase not completed');
  if (purchase.obfuscatedExternalAccountId !== expected.accountBinding) fail('Purchase account mismatch');
  // Test results cannot become live access even if the user supplies the token.
  const isTest = Object.hasOwn(purchase, 'testPurchaseContext');
  if (isTest !== (expected.environment === 'test')) fail('Purchase environment mismatch');
  if (isTest && (purchase.testPurchaseContext === null || typeof purchase.testPurchaseContext !== 'object' ||
      Array.isArray(purchase.testPurchaseContext))) fail('Invalid test context');
  if (!Array.isArray(purchase.productLineItem) || purchase.productLineItem.length !== 1) fail('Unsupported purchase items');
  const item = object(purchase.productLineItem[0]), offer = object(item.productOfferDetails);
  if (item.productId !== id || offer.purchaseOptionId !== config.option) fail('Purchase product or option mismatch');
  if (offer.offerId != null || offer.rentOfferDetails != null || offer.preorderOfferDetails != null) fail('Unsupported offer');
  if (offer.quantity !== 1 || offer.refundableQuantity !== 1) fail('Unsupported or refunded quantity');
  const consumed = offer.consumptionState, ack = purchase.acknowledgementState;
  if (!['CONSUMPTION_STATE_CONSUMED', 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'].includes(String(consumed)) ||
      !['ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED', 'ACKNOWLEDGEMENT_STATE_PENDING'].includes(String(ack))) fail('Unknown processing state');
  if (typeof purchase.orderId !== 'string' || !purchase.orderId.trim() || purchase.orderId.length > 256 ||
      typeof purchase.purchaseCompletionTime !== 'string' || !Number.isFinite(Date.parse(purchase.purchaseCompletionTime)))
    fail('Missing completion details');
  // A processed token can only be reconciled against an existing durable ledger.
  // No result from this module by itself authorizes a grant.
  const disposition = consumed === 'CONSUMPTION_STATE_CONSUMED' || ack === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
    ? 'requires_existing_ledger' : 'unprocessed';
  return Object.freeze({ productId: id, plan: config.plan, durationDays: config.days,
    environment: expected.environment, orderId: purchase.orderId, accountBinding: expected.accountBinding,
    completedAt: new Date(purchase.purchaseCompletionTime).toISOString(), disposition });
}

// OAuth token and binding key must come from trusted backend configuration.
// The only network destination is Google; client-supplied URLs are impossible.
export async function verifyPlayPurchase(args: {
  purchaseToken: string; productId: PlayProductId; authenticatedUserId: string;
  environment: Environment; bindingKey: Uint8Array; googleAccessToken: string;
}, fetcher: typeof fetch = fetch): Promise<VerifiedPlayEvidence> {
  product(args.productId);
  if (typeof args.purchaseToken !== 'string' || !/^[A-Za-z0-9._~+\/=:-]{1,4096}$/.test(args.purchaseToken))
    fail('Invalid purchase token');
  if (!args.googleAccessToken || /\s/.test(args.googleAccessToken)) fail('Verification is not configured');
  const accountBinding = await playAccountBinding(args.authenticatedUserId, args.bindingKey, args.environment);
  const endpoint = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + PLAY_PACKAGE +
    '/purchases/productsv2/tokens/' + encodeURIComponent(args.purchaseToken);
  let response: Response;
  try {
    response = await fetcher(endpoint, {method: 'GET', redirect: 'error',
      headers: {Authorization: 'Bearer ' + args.googleAccessToken, Accept: 'application/json'},
      signal: AbortSignal.timeout(15000)});
  } catch { fail('Play verification temporarily unavailable'); }
  if (!response.ok) fail('Play verification unsuccessful');
  let data: unknown;
  try { data = await response.json(); } catch { fail('Invalid Play verification response'); }
  const evidence = validatePlayResponse(data, {productId: args.productId, accountBinding, environment: args.environment});
  const tokenDigest = hex(await crypto.subtle.digest('SHA-256', utf8.encode(PLAY_PACKAGE + ':' + args.purchaseToken)));
  return Object.freeze({...evidence, tokenDigest});
}
