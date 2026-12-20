/* EAS production builds must have a real, HTTPS authenticated extraction service. */
if (process.env.EAS_BUILD_PROFILE === 'production') {
  const { EXPO_PUBLIC_PARSER_MODE: mode, EXPO_PUBLIC_PARSE_RECEIPT_URL: endpoint,
    EXPO_PUBLIC_SUPABASE_URL: authUrl, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  try {
    const api = new URL(endpoint);
    const auth = new URL(authUrl);
    if (mode !== 'live' || api.protocol !== 'https:' || auth.protocol !== 'https:' ||
        api.origin !== auth.origin || api.username || api.password || auth.username || auth.password ||
        api.pathname !== '/functions/v1/parse-receipt' || !key?.trim()) {
      throw new Error('invalid production scan configuration');
    }
  } catch {
    console.error('ReceiptSheet production build requires live mode, a matching HTTPS Supabase project and parse endpoint, and a public Supabase key.');
    process.exitCode = 1;
  }
}
