window.COFFEE_STAGE = true;
window.RESTAURANT_PREVIEW = true;
window.RESTAURANT_STORAGE_KEY = 'jiaen-coffee.restaurant.v1';
window.RESTAURANT_CAROUSEL_STORAGE_KEY = 'jiaen-coffee.carousel.v1';
window.COFFEE_PHOTO_UPLOAD_HINT = '建議上傳 1080 × 1920 px（直式 9:16）。全螢幕會依裝置裁切，請將餐點置中。';

const ulsPreviewState = window.frameElement?.ulsPreviewState?.();
if (ulsPreviewState) {
  window.COFFEE_ULS_PREVIEW_STATE = ulsPreviewState;
  window.RESTAURANT_STORAGE_KEY += '.uls-preview';
  window.RESTAURANT_CAROUSEL_STORAGE_KEY += '.uls-preview';
  document.documentElement.classList.add('uls-customer-frame');
  const fetchCustomerPreview = window.fetch.bind(window);
  window.fetch = (input, options) => {
    const method = String(options?.method ?? input?.method ?? 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD') return fetchCustomerPreview(input, options);
    return Promise.resolve(new Response(null, { status: 403 }));
  };
}
window.COFFEE_CLOUD_PHOTO = value => typeof value==='string'&&/^\/api\/uls-publish\/photo\/[a-f0-9]{64}\.(?:jpg|png|webp|gif)$/.test(value);

if (!ulsPreviewState) {
  if (location.hash.startsWith('#merchant/')) {
    if (new URLSearchParams(location.search).get('merchant-draft') !== 'local') {
      window.COFFEE_MERCHANT_RELEASE = (window.COFFEE_MERCHANT_CLOUD_DRAFT||window.COFFEE_PUBLISHED_RELEASE)?.data;
    }
  } else {
    window.COFFEE_CUSTOMER_RELEASE = window.COFFEE_PUBLISHED_RELEASE?.data;
  }
}
