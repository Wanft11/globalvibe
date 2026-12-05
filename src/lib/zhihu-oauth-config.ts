export function zhihuOAuthConfig() {
  const appId = process.env.ZHIHU_OAUTH_APP_ID?.trim();
  const appKey = process.env.ZHIHU_OAUTH_APP_SECRET?.trim();
  const redirectUri = process.env.ZHIHU_OAUTH_REDIRECT_URI?.trim();
  const profileUrl = process.env.ZHIHU_OAUTH_PROFILE_URL?.trim();
  if (!appId || !appKey || !redirectUri || !profileUrl) return;
  if (!(process.env.ZHIHU_SESSION_SECRET?.trim() || process.env.ZHIHU_ACCESS_SECRET?.trim())) return;

  try {
    const callback = new URL(redirectUri);
    const profile = new URL(profileUrl);
    const loopback = ['localhost', '127.0.0.1'].includes(callback.hostname);
    if (callback.protocol !== 'https:' && !(loopback && callback.protocol === 'http:')) return;
    if (callback.username || callback.password || callback.hash) return;
    if (profile.protocol !== 'https:' || !['openapi.zhihu.com', 'open.zhihu.com', 'developer.zhihu.com'].includes(profile.hostname)
      || profile.username || profile.password || profile.port) return;
    return { appId, appKey, redirectUri, profileUrl };
  } catch {
    return undefined;
  }
}
