const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { NextRequest } = require('next/server');

function loadSource(entry, fetch, basePath = '/Companygw') {
  const cached = new Map();
  const importFile = (file) => {
    if (cached.has(file)) return cached.get(file);
    const exports = {};
    cached.set(file, exports);
    const source = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    vm.runInNewContext(source.outputText, {
      exports, fetch, Headers, AbortSignal, URL,
      process: { env: {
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

const request = (route, cookie, body, basePath = '/Companygw') => new NextRequest(`https://gateway.example.test${basePath}/api/auth/${route}`, {
  method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
  body: JSON.stringify(body ?? {}),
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

test('sign-in keeps the password proof server-side and document access uses only its scoped cookie', async () => {
  const { POST } = loadSource('app/api/auth/login/route.ts', async (url) => {
    assert.match(url, /\/company\/login$/);
    return Response.json({ passwordProof: 'private-proof', deviceId: 'browser-a', requiresTwoFactor: true });
  });
  const login = await POST(request('login', '', { login: 'test-user', password: 'test-password' }));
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
    request('verify-2fa', 'companySignInProof=private-proof; authDeviceId=browser-a', { token: '012345' }), 'verify-2fa');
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
  const response = await POST(request('login', ''));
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
  const response = await POST(request('login', '', {}, ''));
  const cookies = response.headers.get('set-cookie');
  assert.match(cookies, /accessToken=access; Path=\/; Max-Age=10800; HttpOnly/);
  assert.match(cookies, /accessToken=; Path=\/Companygw; Max-Age=0/);
  assert.match(cookies, /authDeviceId=browser-a; Path=\/;/);

  const { POST: challenge } = loadSource('app/api/auth/login/route.ts', async () => Response.json({
    requiresTwoFactor: true, passwordProof: 'private-proof', webRecoveryProof: 'recovery-proof',
  }), '');
  const challengeResponse = await challenge(request('login', '', {}, ''));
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
    const response = await POST(request('logout', 'accessToken=active-session'));
    assert.equal(response.status, 502);
    assert.equal((await response.json()).success, false);
    assert.equal(response.headers.get('set-cookie'), null);
  }
});

test('confirmed logout sends the current session identity and expires every auth cookie at both paths', async () => {
  const { POST } = loadSource('app/api/auth/logout/_shared.ts', async (url, init) => {
    assert.match(url, /\/logout$/);
    assert.equal(init.headers.Authorization, 'Bearer active-session');
    return Response.json({ success: true });
  });
  const response = await POST(request('logout', 'accessToken=active-session; accessToken=old-root-copy'));
  assert.equal((await response.json()).success, true);
  const cookies = response.headers.get('set-cookie');
  for (const name of ['accessToken', 'refreshToken', 'kycToken', 'authSessionId']) {
    assert.ok(cookies.includes(`${name}=; Path=/Companygw; Max-Age=0`));
    assert.ok(cookies.includes(`${name}=; Path=/; Max-Age=0`));
  }
});
