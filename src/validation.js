// Deliberately simple: something@something.something, no whitespace.
// Not a deliverability check — just catches obvious typos. Always runs,
// online or offline; checkEmailDomain below adds an online-only check.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value) {
  return EMAIL_PATTERN.test(String(value).trim());
}

// Online-only domain check. Asks a public DNS-over-HTTPS service whether the
// part after the @ can receive mail. Only the domain is sent, never the full
// address. It cannot confirm that the mailbox itself exists.
// Returns 'ok', 'bad', or 'unknown'. Anything other than a clear DNS answer
// (offline, timeout, service error) is 'unknown' so check-in never stalls.
const DOH_URL = 'https://cloudflare-dns.com/dns-query';
const domainResults = new Map();

async function lookup(domain, type, fetchImpl, signal) {
  const url = `${DOH_URL}?name=${encodeURIComponent(domain)}&type=${type}`;
  const response = await fetchImpl(url, {
    headers: { accept: 'application/dns-json' },
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok) throw new Error('DNS lookup failed');
  return response.json();
}

const NOERROR = 0;
const NXDOMAIN = 3;
const answersOf = (result, typeNumber) =>
  (Array.isArray(result.Answer) ? result.Answer : []).filter((record) => record.type === typeNumber);

export async function checkEmailDomain(email, { fetchImpl = globalThis.fetch, online, timeoutMs = 4000 } = {}) {
  const isOnline = online ?? (typeof navigator === 'undefined' || navigator.onLine !== false);
  if (!isOnline || typeof fetchImpl !== 'function') return 'unknown';
  const domain = String(email).trim().split('@').pop().toLowerCase().replace(/\.$/, '');
  if (!domain) return 'unknown';
  if (domainResults.has(domain)) return domainResults.get(domain);

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let result = 'unknown';
  try {
    const mx = await lookup(domain, 'MX', fetchImpl, controller?.signal);
    if (mx.Status === NXDOMAIN) {
      result = 'bad';
    } else if (mx.Status === NOERROR) {
      const mxRecords = answersOf(mx, 15);
      if (mxRecords.length) {
        // A "null MX" (RFC 7505: "0 .") means the domain accepts no mail.
        result = mxRecords.every((record) => /^\s*0\s+\.?\s*$/.test(String(record.data))) ? 'bad' : 'ok';
      } else {
        // No MX: mail may still go to the domain's own address (RFC 5321).
        const a = await lookup(domain, 'A', fetchImpl, controller?.signal);
        if (a.Status === NOERROR) result = answersOf(a, 1).length ? 'ok' : 'bad';
        else if (a.Status === NXDOMAIN) result = 'bad';
      }
    }
  } catch {
    result = 'unknown';
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (result !== 'unknown') domainResults.set(domain, result);
  return result;
}

export function _resetDomainCacheForTests() {
  domainResults.clear();
}
