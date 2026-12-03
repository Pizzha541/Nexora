'use strict';

const TWITCH_SCOPE = 'channel:edit:commercial';
const COMMERCIAL_LENGTHS = new Set([30, 60, 90, 120, 150, 180]);

async function readJsonResponse(response) {
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { message: text }; }
  return body;
}

class TwitchService {
  constructor({ fetchImpl = globalThis.fetch, openExternal, readCredentials, writeCredentials, clearCredentials, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
    this.fetch = fetchImpl;
    this.openExternal = openExternal;
    this.readCredentials = readCredentials;
    this.writeCredentials = writeCredentials;
    this.clearCredentials = clearCredentials;
    this.wait = wait;
    this.cachedAccount = null;
  }

  async validate(accessToken, expectedClientId = '') {
    const response = await this.fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${accessToken}` } });
    const body = await readJsonResponse(response);
    if (!response.ok) throw new Error(body.message || 'Twitch rechazó la sesión guardada. Vuelve a conectar la cuenta.');
    if (expectedClientId && body.client_id !== expectedClientId) throw new Error('El token de Twitch no pertenece al Client ID configurado.');
    if (!Array.isArray(body.scopes) || !body.scopes.includes(TWITCH_SCOPE)) throw new Error(`La cuenta no autorizó el permiso ${TWITCH_SCOPE}.`);
    if (!body.user_id) throw new Error('Twitch no devolvió el identificador del broadcaster.');
    return { clientId: body.client_id, userId: body.user_id, login: body.login || 'Twitch', expiresIn: Number(body.expires_in || 0), scopes: body.scopes };
  }

  async authorize(clientId) {
    const normalizedClientId = String(clientId || '').trim();
    if (!/^[a-z0-9]{20,40}$/i.test(normalizedClientId)) throw new Error('Introduce un Client ID válido de una aplicación de Twitch.');
    const deviceResponse = await this.fetch('https://id.twitch.tv/oauth2/device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: normalizedClientId, scopes: TWITCH_SCOPE }),
    });
    const device = await readJsonResponse(deviceResponse);
    if (!deviceResponse.ok || !device.device_code || !device.verification_uri) throw new Error(device.message || 'Twitch no pudo iniciar la autorización.');
    const verification = new URL(device.verification_uri);
    if (device.user_code && !verification.searchParams.has('device-code')) {
      verification.searchParams.set('public', 'true');
      verification.searchParams.set('device-code', device.user_code);
    }
    await this.openExternal(verification.href);
    const deadline = Date.now() + Math.max(60, Number(device.expires_in || 900)) * 1000;
    let intervalMs = Math.max(1, Number(device.interval || 5)) * 1000;
    while (Date.now() < deadline) {
      await this.wait(intervalMs);
      const tokenResponse = await this.fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: normalizedClientId, scope: TWITCH_SCOPE, device_code: device.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }),
      });
      const token = await readJsonResponse(tokenResponse);
      if (tokenResponse.ok && token.access_token) {
        const account = await this.validate(token.access_token, normalizedClientId);
        await this.writeCredentials({ clientId: normalizedClientId, accessToken: token.access_token });
        this.cachedAccount = account;
        return `Twitch conectado como ${account.login}. Ya puedes ejecutar anuncios.`;
      }
      if (token.message === 'slow_down' || token.error === 'slow_down') { intervalMs += 1000; continue; }
      if (token.message === 'authorization_pending' || token.error === 'authorization_pending') continue;
      if (token.message === 'access_denied' || token.error === 'access_denied') throw new Error('La autorización de Twitch fue cancelada.');
      if (token.message === 'expired_token' || token.error === 'expired_token') break;
      throw new Error(token.message || token.error_description || 'Twitch no pudo completar la autorización.');
    }
    throw new Error('El código de Twitch expiró. Pulsa Conectar e inténtalo de nuevo.');
  }

  async account() {
    const credentials = await this.readCredentials();
    if (!credentials?.clientId || !credentials?.accessToken) throw new Error('Conecta tu cuenta de Twitch desde Integraciones.');
    const account = await this.validate(credentials.accessToken, credentials.clientId);
    this.cachedAccount = account;
    return { ...account, accessToken: credentials.accessToken };
  }

  async summary() {
    try {
      const account = await this.account();
      return { connected: true, login: account.login, detail: `Conectado como ${account.login} · anuncios autorizados` };
    } catch (error) {
      return { connected: false, login: '', detail: error?.message || 'Cuenta no conectada' };
    }
  }

  async startCommercial(rawLength) {
    const length = Number(rawLength);
    if (!COMMERCIAL_LENGTHS.has(length)) throw new Error('La duración debe ser 30, 60, 90, 120, 150 o 180 segundos.');
    const account = await this.account();
    const response = await this.fetch('https://api.twitch.tv/helix/channels/commercial', {
      method: 'POST',
      headers: { Authorization: `Bearer ${account.accessToken}`, 'Client-Id': account.clientId, 'Content-Type': 'application/json' },
      body: JSON.stringify({ broadcaster_id: account.userId, length }),
    });
    const body = await readJsonResponse(response);
    const result = body.data?.[0];
    if (!response.ok) {
      const retry = Number(result?.retry_after || body.retry_after || 0);
      if (response.status === 429 && retry) throw new Error(`Twitch pide esperar ${retry} segundos antes de otro anuncio.`);
      if (response.status === 400) throw new Error(body.message || 'El canal debe estar en directo y ser afiliado o socio para iniciar anuncios.');
      if (response.status === 401) throw new Error('La autorización de Twitch caducó o no tiene el permiso requerido. Vuelve a conectar la cuenta.');
      throw new Error(body.message || `Twitch respondió con el código ${response.status}.`);
    }
    const actualLength = Number(result?.length || length);
    const retryAfter = Number(result?.retry_after || 0);
    return `Anuncio de ${actualLength} s iniciado${retryAfter ? ` · próximo disponible en ${retryAfter} s` : ''}.`;
  }

  async forget() {
    await this.clearCredentials();
    this.cachedAccount = null;
    return 'Cuenta de Twitch desconectada de NEXORA.';
  }
}

module.exports = { COMMERCIAL_LENGTHS, TWITCH_SCOPE, TwitchService };
