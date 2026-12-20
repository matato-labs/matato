import dns from 'node:dns/promises';
import https from 'node:https';
import { registerHooks, syncBuiltinESMExports } from 'node:module';

const keyring = new URL('./nativeKeyring.ts', import.meta.url).href;
const providerUrl = process.env.MOCK_PROVIDER_URL;
if (!providerUrl) throw new Error('Channel provider simulator URL is missing');

registerHooks({
  resolve(specifier, context, next) {
    return specifier === '@napi-rs/keyring'
      ? { url: keyring, shortCircuit: true }
      : next(specifier, context);
  },
});

function rejectNetwork(): never {
  const message = 'Unsimulated external network access';
  process.stderr.write(`${message}\n`);
  throw new Error(message);
}

// Transports must not bypass the local provider simulator.
https.request = rejectNetwork;
https.get = rejectNetwork;
dns.lookup = rejectNetwork;
syncBuiltinESMExports();

const nativeFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.origin === 'https://api.telegram.org')
    return nativeFetch(new URL(`/telegram${url.pathname}${url.search}`, providerUrl), options);
  throw new Error(`Unexpected external HTTP origin: ${url.origin}`);
};

globalThis.WebSocket = new Proxy(WebSocket, { construct: rejectNetwork });
