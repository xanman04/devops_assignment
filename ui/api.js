// Credentials live only in this module's memory. Reloading requires sign-in.
let token = '';
let user = null;
let expiry;
export const currentUser = () => user;
export function session(value = '', person = null) {
  clearTimeout(expiry);
  token = value; user = person;
  if (token) expiry = setTimeout(() => session(), 900000);
  window.dispatchEvent(new Event('sessionchange'));
}
export function base(service) {
  const value = window.BASSLINE_CONFIG?.[`${service}Url`];
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') throw new Error('The service URL configuration is invalid.');
  return parsed.origin;
}
// Idle services scale to zero and take up to two minutes to start. Until then the browser gets no readable
// answer: a start-up request hangs, or the platform's own 503 arrives without CORS headers.
export const timing = {attempt: 30000, wake: 180000, pause: 5000, idle: 240000, notice: 3000};
export const answered = {discovery: 0, groups: 0};
const waking = {};
let waiters = 0;
const asleep = service => Date.now() - answered[service] >= timing.idle;
const pause = signal => new Promise(resolve => {
  const done = () => {clearTimeout(timer); signal?.removeEventListener('abort', done); resolve();};
  const timer = setTimeout(done, timing.pause);
  signal?.addEventListener('abort', done, {once: true});
});
// Stop waiting for a promise when the caller leaves the page; the promise itself carries on.
const until = (promise, signal) => !signal ? promise : Promise.race([promise, new Promise((_, reject) => {
  if (signal.aborted) reject(signal.reason);
  else signal.addEventListener('abort', () => reject(signal.reason), {once: true});
})]);
function showWaiting(change) {
  waiters += change;
  window.dispatchEvent(Object.assign(new Event('waitingchange'), {waiting: waiters > 0}));
}
// Resolves true once the service answers its health check. Concurrent callers share one attempt.
export function wake(service) {
  waking[service] ??= (async () => {
    let root;
    try {root = base(service);} catch {return false;} // A bad configuration is reported by the request itself.
    const deadline = Date.now() + timing.wake;
    do {
      try {
        const response = await fetch(root + '/health', {credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(timing.attempt)});
        if (response.ok) {answered[service] = Date.now(); return true;}
      } catch {/* Still starting. */}
      await pause();
    } while (Date.now() < deadline);
    return false;
  })().finally(() => {delete waking[service];});
  return waking[service];
}
export async function api(service, path, options = {}) {
  if (!path.startsWith('/api/')) throw new Error('Invalid API path.');
  const {method = 'GET', signal} = options;
  const sentToken = options.authToken ?? token;
  const sleeping = asleep(service);
  // Protected Groups requests also need Discovery, so start it at the same time. A quick request (sign-out)
  // never waits, so it cannot hold up what the person asked for.
  const needed = options.quick ? [] : (service === 'groups' ? ['discovery', 'groups'] : ['discovery']).filter(asleep);
  if (service === 'groups' && needed.includes('discovery')) wake('discovery');
  let noticed = false;
  const notice = needed.length && setTimeout(() => {noticed = true; showWaiting(1);}, timing.notice);
  try {
    // A change is sent only once, so wait for the service before sending it.
    if (method !== 'GET' && needed.length) await until(Promise.all(needed.map(wake)), signal);
    const deadline = Date.now() + timing.wake;
    for (;;) {
      try {return await send(service, path, sentToken, options);}
      catch (error) {
        // Only reads are repeated: when nothing readable came back from a service that may be asleep, or when
        // Groups reports Discovery unavailable while Discovery is still being woken.
        const again = !options.quick && ((error.unanswered && sleeping) || (error.unavailable && service === 'groups' && waking.discovery));
        if (method !== 'GET' || !again || Date.now() >= deadline) throw error;
        await pause(signal);
        signal?.throwIfAborted();
      }
    }
  } finally {
    clearTimeout(notice);
    if (noticed) showWaiting(-1);
  }
}
async function send(service, path, sentToken, {method = 'GET', data, signal, headers = {}, quick}) {
  const url = base(service) + path;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = setTimeout(abort, quick ? 12000 : timing.attempt);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, {once: true});
  let response;
  try {
    response = await fetch(url, {
      method, signal: controller.signal,
      credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: {...headers, ...(sentToken ? {Authorization: `Bearer ${sentToken}`} : {}), ...(data !== undefined ? {'Content-Type': 'application/json'} : {})},
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    answered[service] = Date.now();
    // A late response for a previous login cannot clear a newer account's session.
    if (response.status === 401 && sentToken && sentToken === token) session();
    let result = {};
    if (response.status !== 204) {
      try {result = await response.json();}
      catch {
        if (response.ok) throw new Error('The service returned an invalid response. Please try again.');
      }
    }
    if (response.status === 503) throw Object.assign(new Error('The service is starting up or temporarily unavailable. Please try again shortly.'), {unavailable: true});
    if (!response.ok) throw Object.assign(new Error(result?.error || result?.errors?.join(' ') || `The service returned ${response.status}. Please try again.`), {status: response.status});
    return result;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!response) throw Object.assign(new Error(`${service === 'discovery' ? 'Discovery' : 'Groups'} is unreachable. Please try again.`), {unanswered: true});
    throw error;
  } finally {
    clearTimeout(timeout); signal?.removeEventListener('abort', abort);
  }
}
