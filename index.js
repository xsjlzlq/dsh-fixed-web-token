/**
 * dsh-fixed-web-token
 *
 * The Web carrier mints its `/` launch token per process
 * (`@deepseek-ai/dsh-client-connection` → processLaunchToken → randomBytes(32)),
 * and exposes no CLI flag, environment variable, or cordis config to seed it.
 * `HostConnectionService.browserAuth.launchToken` is, however, a plain writable
 * field that both `authenticatedUrl()` and `authorizeIndex()` read on every use,
 * so a profile plugin can pin it after Connection activates.
 *
 * Config: { token: string } — the fixed value (URL-safe, no `&`/`#`/`%`).
 * Empty/missing token leaves the shipped random behaviour untouched.
 */
export const name = 'fixed-web-token';

export function apply(ctx, config) {
	const token = typeof config?.token === 'string' ? config.token.trim() : '';
	if (token === '') {
		console.warn('fixed-web-token: config.token is empty; keeping the per-process random launch token');
		return;
	}
	// Dynamic inject re-runs on every Connection (re)activation, so a hot reload
	// or a plugin manager toggle cannot resurrect the random token.
	ctx.inject(['connection'], (child) => {
		const browserAuth = child.connection?.browserAuth;
		if (browserAuth === undefined) {
			console.warn('fixed-web-token: connection service exposes no browserAuth; launch token left random');
			return;
		}
		browserAuth.launchToken = token;
		console.log('fixed-web-token: Web launch token pinned to the value from cordis.patch.yml');
	});
}
