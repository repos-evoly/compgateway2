const { webcrypto: crypto, createHash, randomBytes } = require('node:crypto');
const testSecret = randomBytes(32).toString('hex');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { NextRequest } = require('next/server');

function loadSource(entry, fetch, basePath = '/Companygw', relaySecret = testSecret, globals = {}) {
  const cached = new Map();
  const importFile = (file) => {
    if (cached.has(file)) return cached.get(file);
    const exports = {};
    cached.set(file, exports);
    const source = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    vm.runInNewContext(source.outputText, {
      ...globals, exports, fetch, Headers, AbortSignal, URL, Buffer, crypto, btoa, TextEncoder, Request, Response, Uint8Array, ArrayBuffer,
      process: { env: {
        CG_WEB_PROOF_KEY: relaySecret,
        NEXT_PUBLIC_AUTH_API: 'https://auth.example.test/api/auth',
        NEXT_PUBLIC_APP_BASE_PATH: basePath,
      } },
      require(name) {
        if (name.startsWith('@/')) return importFile(resolve(__dirname, '..', name.slice(2) + '.ts'));
        if (name.startsWith('.')) return importFile(resolve(dirname(file), name + '.ts'));
        return require(name);
      },
    });
    return exports;
  };
  return importFile(resolve(__dirname, '..', entry));
}

const hash = value => createHash('sha256').update(value).digest('hex');
const makePair = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign','verify']);
const signer = loadSource('app/lib/browserProof.ts');
const browser = makePair();
const session = async pair => {
  const spki = Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64url');
  return 'test.' + Buffer.from(JSON.stringify({sessionId:'session', browser_key:hash(spki)})).toString('base64url') + '.test';
};
const request = async (route, cookie, body, basePath = '/Companygw') => {
  const pair = await browser;
  const binding = route === 'logout' ? hash('session') : '';
  if (binding) cookie = cookie.replace('active-session', await session(pair)) + '; cgBinding=' + binding;
  const req = new NextRequest('https://gateway.example.test' + basePath + '/api/auth/' + route, {
    method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  req.headers.set('X-CG-Browser', await signer.signRequest(req, pair, binding));
  return req;
};

test('a copied session needs the original non-exportable key and an unchanged request', async () => {
  const { browserProof } = loadSource('app/api/_lib/browserProof.ts', undefined, '');
  const pair = await browser;
  assert.equal(pair.privateKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const token = await session(pair);
  const address = 'https://gateway.example.test/api/example?value=1';
  const headers = new Headers({Cookie: 'cgBinding=' + hash('session')});
  const make = (body='one', url=address) => new Request(url, {method:'POST',body,headers});
  assert.equal(await browserProof(make(), token), null);
  headers.set('X-CG-Browser', await signer.signRequest(make(), await makePair(), hash('session')));
  assert.equal(await browserProof(make(), token), null);
  headers.set('X-CG-Browser', await signer.signRequest(make(), pair, hash('session')));
  assert.ok(await browserProof(make(), token));
  assert.equal(await browserProof(make('two'), token), null);
  assert.equal(await browserProof(make('one', address + '2'), token), null);
  headers.set('X-CG-Browser', await signer.signRequest(make(), pair, hash('other-session')));
  assert.equal(await browserProof(make(), token), null);
});

test('routes the bank statuses to the existing completion and dashboard pages', () => {
  const { companyAccessTarget } = loadSource('app/helpers/authentication/companyAccess.ts');
  const target = (status, completion, profile) =>
    JSON.parse(JSON.stringify(companyAccessTarget({ status, companyCode: '123456', completion, profile }, 'en')));
  assert.deepEqual(target('MissingsDocuments', 'documents'), { path: '/auth/register/uploadDocuments/123456' });
  assert.deepEqual(target('MissingDocuments', null), { notice: 'missingDocuments' });
  assert.deepEqual(target('MissingInformation', 'information'), { path: '/auth/register/123456' });
  assert.deepEqual(target('MissingKyc', null), { notice: 'missingKyc' });
  assert.deepEqual(target('UnderReview', null), { notice: 'underReview' });
  assert.deepEqual(target('Approved', null, {}), { path: '/en/dashboard' });
});

test('the root and protected routes redirect to login under the selected base path', () => {
  for (const basePath of ['', '/Companygw']) {
    const { default: middleware } = loadSource('middleware.ts', undefined, basePath);
    for (const path of ['/', '/en/dashboard']) {
      const url = `https://gateway.example.test${basePath}${path}`;
      const response = middleware(new NextRequest(url, { nextConfig: { basePath } }));
      assert.equal(response.status, 307);
      assert.equal(response.headers.get('location'), `https://gateway.example.test${basePath}/auth/login`);
    }
  }
});

const challengeHeaders = init => ({
  headers: { 'X-CG-Browser-Key': init.headers.get('X-CG-Relay').split('.')[2] }
});

test('old or mismatched CompAuth cannot start a second-factor flow', async () => {
  for (const data of [{requiresTwoFactor:true}, {requiresTwoFactorEnable:true}]) {
    for (const headers of [{}, {'X-CG-Browser-Key':'wrong'}]) {
      const { POST } = loadSource('app/api/auth/login/route.ts', async () => Response.json(data,{headers}));
      const response = await POST(await request('login',''));
      assert.equal(response.status,503);
      assert.equal((await response.json()).code,'AUTH_BROWSER_BINDING_UNAVAILABLE');
      assert.equal(response.headers.has('set-cookie'),false);
    }
  }
});

test('sign-in keeps the password proof server-side and document access uses only its scoped cookie', async () => {
  const { POST } = loadSource('app/api/auth/login/route.ts', async (url, init) => {
    assert.match(url, /\/company\/login$/);
    return Response.json({ passwordProof: 'private-proof', deviceId: 'browser-a', requiresTwoFactor: true }, challengeHeaders(init));
  });
  const login = await POST(await request('login', '', { login: 'test-user', password: 'test-password' }));
  assert.equal((await login.json()).passwordProof, undefined);
  assert.match(login.headers.get('set-cookie'), /companySignInProof=private-proof; Path=\/Companygw\/api\/auth/);
  const { handleTwoFactorVerification } = loadSource('app/api/auth/_twoFactorProxy.ts', async (url, init) => {
    assert.match(url, /\/company\/verify-2fa$/);
    assert.equal(init.headers.get('X-Company-SignIn-Proof'), 'private-proof');
    assert.equal(JSON.parse(init.body).token, '012345');
    return Response.json({
      companyAccess: { status: 'missingsDocuments', completion: 'documents', companyCode: '123456' },
      completionToken: 'scoped-token',
    });
  });
  const verification = await handleTwoFactorVerification(
    await request('verify-2fa', 'companySignInProof=private-proof; authDeviceId=browser-a', { token: '012345' }), 'verify-2fa');
  const data = await verification.json();
  assert.equal(data.companyAccess.status, 'missingsDocuments');
  assert.equal(data.completionToken, undefined);
  const cookies = verification.headers.get('set-cookie');
  assert.match(cookies, /companyCompletion=scoped-token; Path=\/Companygw\/api\/company-access/);
  assert.doesNotMatch(cookies, /accessToken=[^;]/);
});

test('approved login keeps session tokens in HttpOnly cookies and expires the legacy root copies', async () => {
  const { POST } = loadSource('app/api/auth/login/route.ts', async () => Response.json({
    companyAccess: { status: 'approved', companyCode: '123456', profile: {} },
    accessToken: 'access', refreshToken: 'refresh', kycToken: 'kyc', sessionId: 'session',
  }));
  const response = await POST(await request('login', ''));
  assert.equal((await response.json()).accessToken, undefined);
  const cookies = response.headers.get('set-cookie');
  assert.match(cookies, /accessToken=; Path=\/; Max-Age=0/);
  assert.match(cookies, /accessToken=access; Path=\/Companygw; Max-Age=10800; HttpOnly/);
  assert.match(cookies, /authSessionId=session; Path=\/Companygw;/);
});

test('root-host login and recovery cookies use root and scoped API paths', async () => {
  const approved = {
    companyAccess: { status: 'approved', companyCode: '123456', profile: {} },
    accessToken: 'access', refreshToken: 'refresh', kycToken: 'kyc', sessionId: 'session', deviceId: 'browser-a',
  };
  const { POST } = loadSource('app/api/auth/login/route.ts', async () => Response.json(approved), '');
  const response = await POST(await request('login', '', {}, ''));
  const cookies = response.headers.get('set-cookie');
  assert.match(cookies, /accessToken=access; Path=\/; Max-Age=10800; HttpOnly/);
  assert.match(cookies, /accessToken=; Path=\/Companygw; Max-Age=0/);
  assert.match(cookies, /authDeviceId=browser-a; Path=\/;/);

  const { POST: challenge } = loadSource('app/api/auth/login/route.ts', async (_, init) => Response.json({
    requiresTwoFactor: true, passwordProof: 'private-proof', webRecoveryProof: 'recovery-proof',
  }, challengeHeaders(init)), '');
  const challengeResponse = await challenge(await request('login', '', {}, ''));
  const proofCookies = challengeResponse.headers.get('set-cookie');
  assert.match(proofCookies, /companySignInProof=private-proof; Path=\/api\/auth/);
  assert.match(proofCookies, /authenticatorRecoveryProof=[^;]+; Path=\/api\/auth/);
});

test('logout preserves credentials for retry when the upstream cannot confirm revocation', async () => {
  for (const fetch of [
    async () => Response.json({ success: false, status: 500 }),
    async () => new Response(null, { status: 503 }),
    async () => { throw new Error('unavailable'); },
  ]) {
    const { POST } = loadSource('app/api/auth/logout/_shared.ts', fetch);
    const response = await POST(await request('logout', 'accessToken=active-session'));
    assert.equal(response.status, 502);
    assert.equal((await response.json()).success, false);
    assert.equal(response.headers.get('set-cookie'), null);
  }
});

test('confirmed logout sends the current session identity and expires every auth cookie at both paths', async () => {
  const { POST } = loadSource('app/api/auth/logout/_shared.ts', async (url, init) => {
    assert.match(url, /\/logout$/);
    assert.equal(init.headers.get('Authorization'), 'Bearer ' + await session(await browser));
    assert.ok(init.headers.has('X-CG-Relay'));
    return Response.json({ success: true });
  });
  const response = await POST(await request('logout', 'accessToken=active-session; accessToken=old-root-copy'));
  assert.equal((await response.json()).success, true);
  const cookies = response.headers.get('set-cookie');
  for (const name of ['accessToken', 'refreshToken', 'kycToken', 'authSessionId']) {
    assert.ok(cookies.includes(`${name}=; Path=/Companygw; Max-Age=0`));
    assert.ok(cookies.includes(`${name}=; Path=/; Max-Age=0`));
  }
});

test('Next and CompAuth agree on the translated request signature', async () => {
  const proof = { time: '1700000000', nonce: '1'.repeat(32), key: '2'.repeat(64) };
  const relay = loadSource('app/api/_lib/browserProof.ts', (_, init) => {
    assert.equal(init.headers.get('X-CG-Relay'),
      [proof.time, proof.nonce, proof.key, 'wqFmFmJe58Dh3MphyxbPJKLho9HA0FOFR99X_w3fxxM'].join('.'));
    return new Response();
  }, '', '0'.repeat(64));
  await relay.boundFetch(proof, 'auth', 'https://example.test/compauthapi/api/demo?a=1', {
    method: 'POST', headers: { Authorization: 'Bearer sample', 'Content-Type': 'application/json' }, body: '{}'
  });
});

test('verify the public URL when Next strips the configured base path', async () => {
  const { browserProof } = loadSource('app/api/_lib/browserProof.ts');
  const pair = await browser;
  const origin = 'http://localhost:3000';
  const path = '/api/auth/login';
  const init = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'};
  const signed = await signer.signRequest(new Request(origin + '/Companygw' + path, init), pair, '');
  const received = route => new NextRequest(origin + route, {
    ...init, headers: {...init.headers, 'X-CG-Browser': signed}
  });
  assert.ok(await browserProof(received(path)));
  assert.ok(await browserProof(received('/Companygw' + path)));
  assert.equal(await browserProof(received('/api/auth/verify-2fa')), null);
  assert.equal(await browserProof(received('/wrong' + path)), null);
});

test('approved verification cookies let the original browser send its first heartbeat', async () => {
  const pair = await browser;
  const token = await session(pair);
  const verify = loadSource('app/api/auth/_twoFactorProxy.ts', async () => Response.json({
    companyAccess: { status:'approved' }, accessToken:token, refreshToken:'refresh', sessionId:'session'
  }));
  const verified = await verify.handleTwoFactorVerification(
    await request('verify-2fa', 'companySignInProof=proof'), 'verify-2fa');
  const cookies = verified.headers.getSetCookie().filter(line => !line.includes('Max-Age=0'))
    .map(line => line.split(';')[0]).join('; ');
  const binding = cookies.match(/cgBinding=([0-9a-f]{64})/)[1];
  const path = '/api/auth/session/heartbeat';
  const options = {method:'POST',headers:{Cookie:cookies}};
  const incoming = new NextRequest('http://localhost:3000'+path, options);
  incoming.headers.set('X-CG-Browser', await signer.signRequest(
    new Request('http://localhost:3000/Companygw'+path,options),pair,binding));
  const heartbeat = loadSource('app/api/auth/session/heartbeat/route.ts', async (_, init) => {
    assert.equal(init.headers.get('authorization'),'Bearer '+token);
    return Response.json({success:true});
  });
  assert.equal((await heartbeat.POST(incoming)).status,200);
});

test('WAF-wrapped cookies allow signing after navigation while the server checks the token binding', async () => {
  const pair = await browser;
  const token = await session(pair);
  const storage = new Map();
  const location = new URL('https://gateway.example.test/auth/login');
  const globals = {
    location, document: {cookie:'BNES_cgBinding=opaque'},
    localStorage: {
      getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    indexedDB: {open() {
      const open = {result: {
        close() {},
        transaction: () => ({objectStore: () => ({get() {
          const read = {result:pair};
          queueMicrotask(() => read.onsuccess());
          return read;
        }})}),
      }};
      queueMicrotask(() => open.onsuccess());
      return open;
    }},
  };
  const { applySignInCookies } = loadSource('app/api/auth/_companySignIn.ts', undefined, '');
  const { browserProof } = loadSource('app/api/_lib/browserProof.ts', undefined, '');
  function page(fetch) {
    const window = {isSecureContext:true, fetch};
    loadSource('app/lib/browserProof.ts', fetch, '', testSecret, {...globals,window});
    return window;
  }
  const login = page(async () => {
    const response = require('next/server').NextResponse.json({});
    applySignInCookies(response, {companyAccess:{status:'approved'},sessionId:'session',
      accessToken:token,refreshToken:'private'}, false);
    return response;
  });
  await login.fetch(location.origin+'/api/auth/verify-2fa',{method:'POST'});
  assert.deepEqual([...storage.values()],[hash('session')]);
  const dashboard = page(async req => {
    assert.ok(await browserProof(req,token));
    return Response.json({success:true});
  });
  await dashboard.fetch(location.origin+'/api/auth/session/heartbeat',{method:'POST'});
  await dashboard.fetch(location.origin+'/api/dashboard');
  await dashboard.fetch(location.origin+'/api/auth/logout',{method:'POST'});
  assert.equal(storage.size,0);
});

test('browser and gateway signatures include the single-use payment grant', async () => {
  const pair = await browser;
  const token = await session(pair);
  const path = 'https://gateway.example.test/api/transfers/17/post';
  const headers = new Headers({Cookie: 'cgBinding=' + hash('session'), 'X-Transaction-Authorization': 'A'.repeat(64)});
  const make = () => new Request(path, { method: 'POST', headers });
  headers.set('X-CG-Browser', await signer.signRequest(make(), pair, hash('session')));
  const signatures = [];
  const relay = loadSource('app/api/_lib/browserProof.ts', (_, init) => {
    signatures.push(init.headers.get('X-CG-Relay'));
    return new Response();
  }, '');
  const proof = await relay.browserProof(make(), token);
  assert.ok(proof);
  await relay.boundFetch(proof, 'gate', path, { method: 'POST', headers });
  headers.set('X-Transaction-Authorization', 'B'.repeat(64));
  assert.equal(await relay.browserProof(make(), token), null);
  await relay.boundFetch(proof, 'gate', path, { method: 'POST', headers });
  assert.notEqual(signatures[0], signatures[1]);
  headers.delete('X-Transaction-Authorization');
  assert.equal(await relay.browserProof(make(), token), null);
});
