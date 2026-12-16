const assert = require('node:assert/strict');
const {PLAY_PACKAGE, playAccountBinding, validatePlayResponse, verifyPlayPurchase} =
  require('../supabase/functions/_shared/play-purchase-verification.ts');
const key = new Uint8Array(32).fill(7);
const user = '12345678-1234-1234-1234-123456789abc';
const other = '12345678-1234-1234-1234-123456789abd';
async function main() {
  const binding = await playAccountBinding(user,key,'live');
  assert.match(binding,/^[0-9a-f]{64}$/);
  assert.equal(binding,await playAccountBinding(user,key,'live'));
  assert.notEqual(binding,await playAccountBinding(other,key,'live'));
  assert.notEqual(binding,await playAccountBinding(user,key,'test'));
  await assert.rejects(playAccountBinding(user,new Uint8Array(8),'live'),/configuration/);
  const raw = {purchaseStateContext:{purchaseState:'PURCHASED'},obfuscatedExternalAccountId:binding,
    orderId:'GPA.fixture',purchaseCompletionTime:'2026-12-16T00:00:00Z',
    acknowledgementState:'ACKNOWLEDGEMENT_STATE_PENDING',
    productLineItem:[{productId:'apanam_registration_15d',productOfferDetails:{purchaseOptionId:'standard',
      quantity:1,refundableQuantity:1,consumptionState:'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'}}]};
  const expected = {productId:'apanam_registration_15d',accountBinding:binding,environment:'live'};
  function reject(reason,modify) {const x=structuredClone(raw);modify(x);assert.throws(()=>validatePlayResponse(x,expected),reason);}
  const row=validatePlayResponse(raw,expected);
  assert.equal(row.durationDays,15);assert.equal(row.disposition,'unprocessed');
  const renew=structuredClone(raw);renew.productLineItem[0].productId='apanam_manual_30d';
  assert.equal(validatePlayResponse(renew,{...expected,productId:'apanam_manual_30d'}).durationDays,30);
  reject(/not completed/,x=>x.purchaseStateContext.purchaseState='PENDING');
  reject(/not completed/,x=>x.purchaseStateContext.purchaseState='CANCELLED');
  reject(/account mismatch/,x=>x.obfuscatedExternalAccountId='a'.repeat(64));
  reject(/account mismatch/,x=>delete x.obfuscatedExternalAccountId);
  reject(/environment mismatch/,x=>x.testPurchaseContext={fopType:'TEST'});
  reject(/items/,x=>x.productLineItem.push(x.productLineItem[0]));
  reject(/product or option/,x=>x.productLineItem[0].productId='apanam_manual_30d');
  reject(/product or option/,x=>x.productLineItem[0].productOfferDetails.purchaseOptionId='wrong');
  reject(/Unsupported offer/,x=>x.productLineItem[0].productOfferDetails.offerId='discount');
  reject(/Unsupported offer/,x=>x.productLineItem[0].productOfferDetails.rentOfferDetails={});
  reject(/quantity/,x=>x.productLineItem[0].productOfferDetails.quantity=2);
  reject(/quantity/,x=>x.productLineItem[0].productOfferDetails.refundableQuantity=0);
  reject(/processing state/,x=>delete x.acknowledgementState);
  reject(/completion/,x=>delete x.orderId);
  reject(/completion/,x=>x.purchaseCompletionTime='invalid');
  assert.throws(()=>validatePlayResponse(raw,{...expected,productId:'toString'}),/Unknown Play product/);
  const processed=structuredClone(raw);processed.productLineItem[0].productOfferDetails.consumptionState='CONSUMPTION_STATE_CONSUMED';
  assert.equal(validatePlayResponse(processed,expected).disposition,'requires_existing_ledger');
  const acked=structuredClone(raw);acked.acknowledgementState='ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
  assert.equal(validatePlayResponse(acked,expected).disposition,'requires_existing_ledger');
  const testBinding=await playAccountBinding(user,key,'test');
  const test=structuredClone(raw);test.testPurchaseContext={fopType:'TEST'};test.obfuscatedExternalAccountId=testBinding;
  assert.equal(validatePlayResponse(test,{...expected,environment:'test',accountBinding:testBinding}).environment,'test');
  assert.throws(()=>validatePlayResponse(raw,{...expected,environment:'test'}),/environment mismatch/);
  const args={purchaseToken:'test+token/123',productId:expected.productId,authenticatedUserId:user,environment:'live',
    bindingKey:key,googleAccessToken:'fixture-token'};
  let count=0;
  const fakeFetch=async (url,options)=>{
    count++;assert.equal(url,'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+PLAY_PACKAGE+'/purchases/productsv2/tokens/test%2Btoken%2F123');
    assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer fixture-token');
    return Response.json(raw);
  };
  const result=await verifyPlayPurchase(args,fakeFetch);
  assert.match(result.tokenDigest,/^[a-f0-9]{64}$/);
  assert.equal(result.tokenDigest,(await verifyPlayPurchase(args,fakeFetch)).tokenDigest);
  assert.equal(count,2);assert.equal(Object.hasOwn(result,'purchaseToken'),false);
  await assert.rejects(verifyPlayPurchase({...args,purchaseToken:'bad?url'},fakeFetch),/Invalid purchase token/);
  await assert.rejects(verifyPlayPurchase(args,async()=>new Response('private token details',{status:403})),/verification unsuccessful/);
  await assert.rejects(verifyPlayPurchase(args,async()=>{throw Error('private details')}),/temporarily unavailable/);
  await assert.rejects(verifyPlayPurchase(args,async()=>new Response('bad json')),/Invalid Play verification response/);
  console.log('Play purchase verification regression passed: binding, product/option, state, test separation, refund, reuse, fixed endpoint, errors');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
