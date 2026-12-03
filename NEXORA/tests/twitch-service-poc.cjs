'use strict';

const assert = require('node:assert/strict');
const { TwitchService, TWITCH_SCOPE } = require('../electron/twitch-service.cjs');

const clientId = 'abcdefghijklmnopqrst';
let saved = null;
let opened = '';
let tokenPolls = 0;
let commercialBody = null;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fetchImpl = async (url, options = {}) => {
  if (url.endsWith('/oauth2/device')) return json({ device_code: 'device-code', user_code: 'ABCD1234', verification_uri: 'https://www.twitch.tv/activate', expires_in: 60, interval: 1 });
  if (url.endsWith('/oauth2/token')) {
    tokenPolls += 1;
    return tokenPolls === 1 ? json({ message: 'authorization_pending' }, 400) : json({ access_token: 'access-token' });
  }
  if (url.endsWith('/oauth2/validate')) return json({ client_id: clientId, user_id: '42', login: 'nexora_test', scopes: [TWITCH_SCOPE], expires_in: 3600 });
  if (url.endsWith('/helix/channels/commercial')) {
    commercialBody = JSON.parse(options.body);
    assert.equal(options.headers['Client-Id'], clientId);
    assert.equal(options.headers.Authorization, 'Bearer access-token');
    return json({ data: [{ length: 60, message: 'Commercial started', retry_after: 480 }] });
  }
  throw new Error(`Unexpected URL: ${url}`);
};

(async () => {
  const service = new TwitchService({
    fetchImpl,
    openExternal: async (url) => { opened = url; },
    readCredentials: async () => saved,
    writeCredentials: async (value) => { saved = value; },
    clearCredentials: async () => { saved = null; },
    wait: async () => undefined,
  });

  assert.match(await service.authorize(clientId), /nexora_test/);
  assert.equal(opened, 'https://www.twitch.tv/activate?public=true&device-code=ABCD1234');
  assert.deepEqual(saved, { clientId, accessToken: 'access-token' });
  assert.equal(tokenPolls, 2);
  assert.match(await service.startCommercial(60), /Anuncio de 60 s iniciado/);
  assert.deepEqual(commercialBody, { broadcaster_id: '42', length: 60 });
  await assert.rejects(() => service.startCommercial(45), /duración debe ser/);
  assert.match(await service.forget(), /desconectada/);
  assert.equal(saved, null);
  console.log('TWITCH_SERVICE_OK');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
