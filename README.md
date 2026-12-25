# dsh-fixed-web-token

Pin the DSH Web launch token to a fixed value, so `http://127.0.0.1:3080/?token=...` stops
changing on every restart.

## Why it is needed

`dsh web` mints its launch token per process:

```js
// @deepseek-ai/dsh-client-connection/lib/index.js
const SECRET_BYTES = 32
function processLaunchToken(owner) {
  ...
  const created = encodeBase64Url(randomBytes(SECRET_BYTES))   // 43-char base64url
  PROCESS_LAUNCH_TOKENS.set(owner, created)
  return created
}
```

It lives only in an in-memory `WeakMap`. `dsh web` accepts `--host --port --public-url
--trusted-host --tls-cert --tls-key --no-open` — no `--token`. The `client-connection`
cordis config only exposes `recovery` / `trustedHosts` / `cookieMaxAgeDays` /
`maxRequestBodyBytes`, and there is no environment variable for it either. So the token
differs on every start and the printed URL is useless after a restart.

## How it works

`HostConnectionService.browserAuth.launchToken` is a plain writable class field, and both
`authenticatedUrl()` (the URL that is printed and handed to the browser) and
`authorizeIndex()` (which validates `GET /?token=`) read it on every use. A profile plugin
can therefore pin it once the `connection` service activates — no patching of `app.asar`,
survives DSH upgrades.

`ctx.inject(['connection'], ...)` is used instead of a one-shot assignment in `apply`,
because Connection re-activates into a fresh `BrowserAuth` on reload; the dynamic inject
re-runs and re-pins the token.

## Install

In your DSH profile directory (`$DSH_HOME/profiles/<name>`, e.g.
`C:\Users\<you>\.dsh\profiles\web`):

1. Put this package somewhere, e.g. `<dsh-plugins>\dsh-fixed-web-token`.
2. Link it into the profile's `node_modules`:

   ```powershell
   New-Item -ItemType Junction `
     -Path "$env:USERPROFILE\.dsh\profiles\web\node_modules\dsh-fixed-web-token" `
     -Target "<dsh-plugins>\dsh-fixed-web-token"
   ```

   and record it as a dependency in the profile `package.json` so a later `pnpm install`
   does not prune it:

   ```json
   "dependencies": {
     "dsh-fixed-web-token": "file:<dsh-plugins>/dsh-fixed-web-token"
   }
   ```

3. Append to the profile `cordis.patch.yml`:

   ```yaml
   - insert:
       - id: fixed-web-token
         name: dsh-fixed-web-token
         config:
           token: '<YOUR-FIXED-TOKEN>'
   ```

   Generate a value with e.g. 32 random bytes base64url (43 chars, URL-safe). Avoid
   `&`, `#`, `%`.

The profile patch layer is hot-reloaded on long-lived surfaces, so an already running
`dsh web` usually picks it up without a restart: `GET /?token=<fixed>` then answers `303`
plus the signed cookie instead of `401`.

## Verify

```powershell
# accepted
Invoke-WebRequest "http://127.0.0.1:3080/?token=<YOUR-FIXED-TOKEN>" -MaximumRedirection 0
# -> 303, Location: ./, Set-Cookie: dsh-auth-...

# rejected
Invoke-WebRequest "http://127.0.0.1:3080/?token=wrong" -MaximumRedirection 0
# -> 401
```

After the next `dsh web` start the printed line is
`dsh web: http://127.0.0.1:3080/?token=<YOUR-FIXED-TOKEN>`.

## Change / rollback

- Change: edit `config.token`, restart `dsh web`. The old value stops working immediately.
- Rollback: delete the `- insert: ... fixed-web-token` block (or set `disabled: true`) and
  restart; the per-process random token is back.
- The login cookie is separate from the token: it is signed with a durable secret stored in
  the profile credentials and lives `cookieMaxAgeDays` days (default 30), bound to the
  authority (`host:port`). Changing the port means going through the token again.

## Security

A fixed token is a permanent password, and DSH can execute code. Keep the listener on
loopback (`127.0.0.1`) — do not combine this with `--host` on a non-loopback address —
and rotate `config.token` if it ever leaks.
