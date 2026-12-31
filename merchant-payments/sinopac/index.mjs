import { randomUUID } from 'node:crypto';
import { createClient, hashId, PaymentError } from './client.mjs';
import { parseSandboxCredentials } from './onboarding.mjs';
import { checkoutMethods, runService } from './services.mjs';
import { latestQuickTests, quickTestMethods, quickTestSummary, runQuickTest } from './quick-tests.mjs';

export const sandboxPath = "/api/payments/sinopac-sandbox";
const key = "sinopac-sandbox";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const json = (data, status = 200) => Response.json(data, { status, headers });
export function sinopacSandboxAllowed(env) {
  return env.CHAOXI_STAGE_ENABLED === "true" && env.CHAOXI_STAGE_MODE === "public_stage_fixture" && env.MERCHANT_PAYMENT_ORIGIN === env.CHAOXI_STAGE_APPROVED_ORIGIN && !!env.MERCHANT_PAYMENT_ORIGIN && env.MERCHANT_PAYMENT_INTERNAL_ONLY !== "true";
}
function returnPage(message, status) {
  return new Response('<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>豐收款沙箱回傳</title><h1>' + message + "</h1><p>請回到巢栖管理端測試台，查詢此筆付款狀態。</p></html>", {
    status,
    headers: {
      ...headers,
      "Content-Type": "text/html; charset=UTF-8",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    }
  });
}
export async function handleSinopacStore({ storage, env, store, action, input, seal, open }) {
  if (!sinopacSandboxAllowed(env)) return json({ error: "永豐沙箱模組未開放。" }, 503);
  const state = await storage.get(key);
  if (action === "checkout-results") return json(quickTestSummary(state));
  if (action === "config") return json({ ready: !!state, callbackConfigured: !!state, methods: checkoutMethods,
    quickTestMethods, quickTests: latestQuickTests(state) });
  if (action === "setup") {
    if (state && input?.replace !== true) return json({ error: "這家店已有沙箱憑證，請重新載入測試台。" }, 409);
    const fields = parseSandboxCredentials(input?.credentials);
    const credentials = {
      shopNo: fields.SINOPAC_SHOP_NO,
      keyId: fields.SINOPAC_X_KEYID,
      key: hashId(["A1", "A2", "B1", "B2"].map((name) => fields["SINOPAC_HASH_" + name]))
    };
    await storage.put(key, { credentials: seal(credentials), callbackId: randomUUID(), events: [],
      quickTestResults: quickTestSummary(state) });
    return json({ ready: true, callbackConfigured: true, quickTestMethods, quickTests: [] });
  }
  if (action === "events") return json(state?.events || []);
  const callback = action === "notify" || action === "return";
  if (callback && (!state || input.callbackId !== state.callbackId)) return json({ Status: "F" }, 404);
  if (!state) return json({ error: "請先載入永豐沙箱憑證。" }, 409);
  if (action === "return" && input.data === null) return returnPage("請回測試台確認付款", 200);
  const credentials = open(state.credentials);
  const call = createClient(credentials);
  if (action === "run" || action === "quick-test") {
    const base = env.MERCHANT_PAYMENT_ORIGIN + sandboxPath;
    const suffix = "/" + store + "/" + state.callbackId;
    const urls = { return: base + "/return" + suffix, backend: base + "/notify" + suffix };
    if (action === "quick-test") return json(await runQuickTest({ call, input, urls, state, env, persist: () => storage.put(key, state) }));
    return json(await runService(call, input?.service, input?.input, urls));
  }
  if (!callback) return json({ error: "找不到測試操作。" }, 404);
  const data = input.data;
  const token = data?.PayToken;
  const failed = () => action === "return" ? returnPage("回傳通知尚未確認", 422) : json({ Status: "F" }, 422);
  if ((data?.ShopNo ?? data?.ShopNO) !== credentials.shopNo || typeof token !== "string" || !/^[a-z0-9_-]{1,100}$/i.test(token)) return failed();
  if (!state.events.some((event) => event.result.PayToken === token)) {
    let result;
    try {
      result = await runService(call, "OrderPayQuery", { PayToken: token }, {});
    } catch (error) {
      if (error instanceof PaymentError) return failed();
      throw error;
    }
    if (result.Status !== "S" || result.PayToken !== token || result.TSResultContent?.ShopNo !== credentials.shopNo) return failed();
    const { APType, TSNo, OrderNo, ShopNo, PayType, PayTypeSub, Amount, Status, Description, PayStatus, BindNo, BindToken } = result.TSResultContent;
    state.events = [{
      time: (/* @__PURE__ */ new Date()).toISOString(),
      source: action === "return" ? "ReturnURL" : "BackendURL",
      result: { PayToken: token, Status: result.Status, TSResultContent: {
        APType,
        TSNo,
        OrderNo,
        ShopNo,
        PayType,
        PayTypeSub,
        Amount,
        Status,
        Description,
        PayStatus,
        BindNo,
        BindToken
      } }
    }, ...state.events].slice(0, 50);
    await storage.put(key, state);
  }
  return action === "return" ? returnPage("已向永豐查詢回傳通知", 200) : json({ Status: "S" });
}
