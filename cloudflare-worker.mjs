import { restaurantInstructions } from './voice/restaurant-dialog.mjs';

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const openai = path === '/api/voice-openai';
    if (!openai && path !== '/api/voice-grok') return new Response('Not found', { status: 404 });
    const headers = { 'Cache-Control': 'no-store' };
    const fail = (status, message) => new Response(message, { status, headers });
    if (request.method !== 'POST') {
      headers.Allow = 'POST';
      return fail(405, 'POST required');
    }
    const key = openai ? env.OPENAI_API_KEY : env.XAI_API_KEY;
    if (!key || !env.CHAOXI_VOICE_TEST_TOKEN) return fail(503, '語音測試尚未設定');
    if (request.headers.get('Authorization') !== 'Bearer ' + env.CHAOXI_VOICE_TEST_TOKEN) {
      return fail(401, '測試通行碼無效');
    }
    const upstreamHeaders = { Authorization: 'Bearer ' + key };
    let endpoint = 'https://api.x.ai/v1/realtime/client_secrets';
    let body = JSON.stringify({ expires_after: { seconds: 300 } });
    if (openai) {
      const sdp = await request.text();
      if (!sdp.startsWith('v=0') || sdp.length > 65536) return fail(400, '語音連線格式無效');
      endpoint = 'https://api.openai.com/v1/realtime/calls';
      body = new FormData();
      body.set('sdp', sdp);
      body.set('session', JSON.stringify({
        type: 'realtime',
        model: env.CHAOXI_REALTIME_MODEL || 'gpt-realtime-2.1',
        instructions: restaurantInstructions + '\n目前只支援語音回答。網站開頁與加購尚未接通。',
        audio: { output: { voice: 'marin' } },
      }));
    } else {
      upstreamHeaders['Content-Type'] = 'application/json';
    }
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: upstreamHeaders,
        body,
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) return fail(502, '語音服務無法建立工作階段');
      if (openai) {
        return new Response(response.body, { headers: { ...headers, 'Content-Type': 'application/sdp' } });
      }
      const { value } = await response.json();
      if (typeof value !== 'string' || !value) return fail(502, '語音服務未提供短效憑證');
      return Response.json({ value }, { headers });
    } catch {
      return fail(502, '語音服務連線失敗');
    }
  },
};
