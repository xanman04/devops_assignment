// Dependency-free request/session regressions; fetch responses deliberately vary.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  global.window = new EventTarget();
  window.BASSLINE_CONFIG = {discoveryUrl: 'https://discovery.example', groupsUrl: 'https://groups.example'};
  const source = fs.readFileSync(path.resolve(__dirname, '../../ui/api.js'), 'utf8');
  const {api, session, currentUser, timing, answered} = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const originalFetch = global.fetch;
  try {
    timing.idle = Infinity; // The first checks treat both services as already awake.
    let finish;
    global.fetch = () => new Promise(resolve => {finish = resolve;});
    session('old-token', {id: 1});
    const delayed = api('discovery', '/api/account/').catch(error => error);
    session('new-token', {id: 2});
    finish(new Response('<html>Expired</html>', {status: 401}));
    assert((await delayed) instanceof Error);
    assert.equal(currentUser().id, 2, 'An older 401 cannot clear a newer login');

    global.fetch = async () => new Response('<html>Expired</html>', {status: 401});
    await assert.rejects(api('discovery', '/api/account/'), /401/);
    assert.equal(currentUser(), null, 'A current non-JSON 401 must clear the session');
    global.fetch = async () => new Response('<html>Gateway unavailable</html>', {status: 502});
    await assert.rejects(api('groups', '/api/groups/mine/'), /502/);
    global.fetch = async () => new Response('<html>App port is not ready</html>', {status: 503});
    await assert.rejects(api('groups', '/api/groups/mine/'), /starting up.*try again/i);
    global.fetch = async () => new Response(null, {status: 204});
    assert.deepEqual(await api('discovery', '/api/auth/logout/', {method: 'POST'}), {});

    session('current', {id: 3});
    global.fetch = async (_url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer provisional');
      assert.equal(options.credentials, 'omit');
      return Response.json({id: 4});
    };
    assert.deepEqual(await api('discovery', '/api/auth/identity/', {authToken: 'provisional'}), {id: 4});
    assert.equal(currentUser().id, 3, 'Provisional identity lookup does not publish a session');
    global.fetch = async (_url, options) => {
      assert(options.signal.aborted);
      throw new DOMException('Aborted', 'AbortError');
    };
    const controller = new AbortController(); controller.abort();
    await assert.rejects(api('discovery', '/api/account/', {signal: controller.signal}), {name: 'AbortError'});
    assert.equal(currentUser().id, 3);
    // Cold start: nothing readable comes back until the service is up.
    Object.assign(timing, {idle: 0, attempt: 1000, wake: 1000, pause: 5, notice: 0});
    const notices = [];
    window.addEventListener('waitingchange', event => notices.push(event.waiting));
    let calls = [];
    const record = (url, options) => calls.push(`${options.method || 'GET'} ${new URL(url).pathname}`);
    const coldFor = failures => async (url, options) => {
      record(url, options);
      if (calls.length <= failures) {
        await new Promise(resolve => setTimeout(resolve, 5));
        throw new TypeError('Failed to fetch');
      }
      return Response.json({ready: true});
    };
    global.fetch = coldFor(3);
    assert.deepEqual(await api('discovery', '/api/browse/'), {ready: true});
    assert.equal(calls.length, 4, 'A read is repeated until a sleeping service answers');
    assert.deepEqual([notices[0], notices.at(-1)], [true, false], 'The wait is announced and then cleared');
    calls = []; global.fetch = coldFor(2);
    await api('discovery', '/api/auth/register/', {method: 'POST', data: {}});
    assert.deepEqual(calls, ['GET /health', 'GET /health', 'GET /health', 'POST /api/auth/register/'],
      'A change waits for the health check and is sent once');
    calls = []; global.fetch = async (url, options) => {
      record(url, options);
      if (options.method === 'POST') throw new TypeError('Failed to fetch');
      return Response.json({status: 'ok'});
    };
    await assert.rejects(api('discovery', '/api/auth/register/', {method: 'POST', data: {}}), /unreachable/);
    assert.equal(calls.filter(call => call.startsWith('POST')).length, 1, 'A failed change is never repeated');
    timing.wake = 60; calls = []; global.fetch = coldFor(Infinity);
    await assert.rejects(api('discovery', '/api/browse/'), /unreachable/);
    assert(calls.length > 1, 'A read keeps trying for the wake period, then reports the failure');
    timing.wake = 1000;
    const leaving = new AbortController(); setTimeout(() => leaving.abort(), 20);
    await assert.rejects(api('discovery', '/api/browse/', {signal: leaving.signal}), {name: 'AbortError'});
    timing.idle = 60000; global.fetch = async () => Response.json({});
    await api('discovery', '/api/browse/');
    calls = []; global.fetch = coldFor(Infinity);
    await assert.rejects(api('discovery', '/api/browse/'), /unreachable/);
    assert.equal(calls.length, 1, 'A service that has just answered fails at once');
    assert.equal(notices.at(-1), false);

    // Groups awake, Discovery asleep.
    Object.assign(timing, {idle: 60000, attempt: 1000, wake: 1000, pause: 5, notice: 0});
    const fresh = () => {answered.groups = Date.now(); answered.discovery = 0;};
    const settle = () => new Promise(resolve => setTimeout(resolve, 1100)); // Let any background wake finish.
    let healthCalls = 0, discoveryUp = () => healthCalls >= 3;
    const peers = async (url, options) => {
      record(url, options);
      if (new URL(url).host === 'discovery.example') {
        healthCalls++;
        if (!discoveryUp()) throw new TypeError('Failed to fetch');
        return Response.json({status: 'ok'});
      }
      if (options.method === 'POST') return Response.json({saved: true});
      return discoveryUp() ? Response.json({groups: []}) : Response.json({error: 'Discovery down'}, {status: 503});
    };
    global.fetch = peers; fresh(); calls = []; healthCalls = 0; notices.length = 0;
    await api('groups', '/api/groups/1/join/', {method: 'POST', data: {}});
    assert.deepEqual(calls, ['GET /health', 'GET /health', 'GET /health', 'POST /api/groups/1/join/'],
      'A Groups change waits for Discovery, then is sent once');
    assert.deepEqual([notices[0], notices.at(-1)], [true, false], 'The wait for Discovery is announced and cleared');
    fresh(); calls = []; healthCalls = 0;
    assert.deepEqual(await api('groups', '/api/groups/mine/'), {groups: []});
    assert(calls.filter(call => call === 'GET /api/groups/mine/').length >= 2, 'Groups 503 is retried while Discovery wakes');

    // Leaving the page ends the wait for a change.
    discoveryUp = () => false; fresh(); calls = []; notices.length = 0;
    const away = new AbortController(); setTimeout(() => away.abort(), 20);
    await assert.rejects(api('discovery', '/api/auth/register/', {method: 'POST', data: {}, signal: away.signal}), {name: 'AbortError'});
    assert(!calls.some(call => call.startsWith('POST')) && notices.at(-1) === false, 'Nothing is sent and the notice clears');
    await settle();

    // Signing out never waits for a sleeping service; a Discovery outage while Groups is awake is not retried for a read of Discovery data.
    fresh(); calls = [];
    await assert.rejects(api('discovery', '/api/auth/logout/', {method: 'POST', data: {}, quick: true}), /unreachable/);
    assert.deepEqual(calls, ['POST /api/auth/logout/']);

    // A wrong service address is reported at once, not retried.
    const configured = window.BASSLINE_CONFIG.groupsUrl;
    window.BASSLINE_CONFIG.groupsUrl = 'ftp://groups.example';
    fresh(); calls = [];
    await assert.rejects(api('groups', '/api/groups/mine/'), /configuration is invalid/);
    window.BASSLINE_CONFIG.groupsUrl = configured;
    await settle();
    console.log('Request/session regressions passed: stale/current HTML 401, gateway HTML, 204, provisional identity, cancellation and cold start.');
  } finally {session(); global.fetch = originalFetch;}
})().catch(error => {console.error(error); process.exitCode = 1;});
