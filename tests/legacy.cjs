const assert = require('node:assert/strict');
const { launchBrowser } = require('./browser.cjs');

const origin = process.env.SIMPUL_TEST_ORIGIN;
const token = process.env.SIMPUL_TEST_TOKEN;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !token) {
  throw new Error('Launch via npm run test:legacy -- <script>; a harness-owned test server is required.');
}

async function verifyTestServer() {
  const response = await fetch(origin + '/api/test-instance', {
    headers: { 'x-simpul-test-token': token },
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200, 'Refusing to use a server outside this test run');
  assert.equal((await response.json()).isolated, true);
}

module.exports = { origin, verifyTestServer, launchBrowser };
