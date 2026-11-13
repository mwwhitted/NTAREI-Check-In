import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidEmail, checkEmailDomain, _resetDomainCacheForTests } from '../src/validation.js';

test('isValidEmail accepts ordinary name@domain.ext addresses', () => {
  assert.equal(isValidEmail('mark@example.com'), true);
  assert.equal(isValidEmail('first.last+tag@sub.example.org'), true);
});

test('isValidEmail ignores surrounding whitespace', () => {
  assert.equal(isValidEmail('  mark@example.com  '), true);
});

test('isValidEmail rejects a missing @, domain, or extension', () => {
  assert.equal(isValidEmail('markexample.com'), false);
  assert.equal(isValidEmail('mark@'), false);
  assert.equal(isValidEmail('@example.com'), false);
  assert.equal(isValidEmail('mark@example'), false);
  assert.equal(isValidEmail('mark@example.'), false);
});

test('isValidEmail rejects spaces inside the address and multiple @ signs', () => {
  assert.equal(isValidEmail('mark smith@example.com'), false);
  assert.equal(isValidEmail('mark@@example.com'), false);
  assert.equal(isValidEmail('a@b@example.com'), false);
});

test('isValidEmail rejects an empty value', () => {
  assert.equal(isValidEmail(''), false);
});

// Fake DNS-over-HTTPS: answers[domain][type] -> JSON body; records requested URLs.
function fakeDns(answers) {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(String(url));
    const params = new URL(url).searchParams;
    const body = answers[params.get('name')]?.[params.get('type')] ?? { Status: 3 };
    if (body === 'error') return { ok: false, json: async () => ({}) };
    if (body === 'throw') throw new TypeError('network down');
    return { ok: true, json: async () => body };
  };
  return { fetchImpl, urls };
}

test('checkEmailDomain accepts a domain with mail servers and sends only the domain', async () => {
  _resetDomainCacheForTests();
  const { fetchImpl, urls } = fakeDns({ 'example.com': { MX: { Status: 0, Answer: [{ type: 15, data: '10 mx.example.com.' }] } } });
  assert.equal(await checkEmailDomain('Private.Person@Example.com', { fetchImpl, online: true }), 'ok');
  assert.equal(urls.length, 1);
  assert.ok(urls[0].startsWith('https://cloudflare-dns.com/dns-query?name=example.com&type=MX'));
  assert.ok(!urls[0].toLowerCase().includes('private'));
});

test('checkEmailDomain rejects a domain that does not exist or accepts no mail', async () => {
  _resetDomainCacheForTests();
  const { fetchImpl } = fakeDns({
    'nullmx.com': { MX: { Status: 0, Answer: [{ type: 15, data: '0 .' }] } },
    'parked.com': { MX: { Status: 0 }, A: { Status: 0 } },
  });
  assert.equal(await checkEmailDomain('a@gmial.con', { fetchImpl, online: true }), 'bad');
  assert.equal(await checkEmailDomain('a@nullmx.com', { fetchImpl, online: true }), 'bad');
  assert.equal(await checkEmailDomain('a@parked.com', { fetchImpl, online: true }), 'bad');
});

test('checkEmailDomain rejects a domain with a website but no mail server (e.g. mgail.com)', async () => {
  _resetDomainCacheForTests();
  const { fetchImpl, urls } = fakeDns({ 'mgail.com': { MX: { Status: 0 }, A: { Status: 0, Answer: [{ type: 1, data: '192.0.2.1' }] } } });
  assert.equal(await checkEmailDomain('a@mgail.com', { fetchImpl, online: true }), 'bad');
  assert.equal(urls.length, 1, 'only the MX lookup is made');
});

test('checkEmailDomain is inconclusive offline or when the lookup fails, so check-in continues', async () => {
  _resetDomainCacheForTests();
  const { fetchImpl, urls } = fakeDns({ 'down.com': { MX: 'throw' }, 'err.com': { MX: 'error' }, 'odd.com': { MX: { Status: 2 } } });
  assert.equal(await checkEmailDomain('a@example.com', { fetchImpl, online: false }), 'unknown');
  assert.equal(urls.length, 0, 'offline makes no request');
  assert.equal(await checkEmailDomain('a@down.com', { fetchImpl, online: true }), 'unknown');
  assert.equal(await checkEmailDomain('a@err.com', { fetchImpl, online: true }), 'unknown');
  assert.equal(await checkEmailDomain('a@odd.com', { fetchImpl, online: true }), 'unknown');
});

test('checkEmailDomain gives up after the timeout', async () => {
  _resetDomainCacheForTests();
  const fetchImpl = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  assert.equal(await checkEmailDomain('a@slow.com', { fetchImpl, online: true, timeoutMs: 20 }), 'unknown');
});

test('checkEmailDomain remembers a clear answer per domain', async () => {
  _resetDomainCacheForTests();
  const { fetchImpl, urls } = fakeDns({ 'example.com': { MX: { Status: 0, Answer: [{ type: 15, data: '10 mx.example.com.' }] } } });
  await checkEmailDomain('a@example.com', { fetchImpl, online: true });
  await checkEmailDomain('b@example.com', { fetchImpl, online: true });
  assert.equal(urls.length, 1);
});
