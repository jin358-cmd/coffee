'use strict';

(() => {
  const idPattern = /^[a-z0-9-]+$/;
  const maxVisibleMediaDots = 3;
  const excerptLimit = 24;
  const characters = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-TW', { granularity: 'grapheme' }) : null;
  function activityExcerpt(activity) {
    const firstLine = (activity.body || activity.summary || '').trim().split(/\r?\n/, 1)[0];
    const units = characters ? Array.from(characters.segment(firstLine), unit => unit.segment) : Array.from(firstLine);
    return units.length > excerptLimit ? units.slice(0, excerptLimit - 1).join('') + '…' : firstLine;
  }

  const svg = {
    heart: '<path d="M20.8 4.6a5.2 5.2 0 0 0-7.4 0L12 6l-1.4-1.4a5.2 5.2 0 1 0-7.4 7.4L12 21l8.8-9a5.2 5.2 0 0 0 0-7.4Z"/>',
    share: '<path d="M12 15V2m-4 4 4-4 4 4M8 10H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-3"/>',
    bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
    comment: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4 8.5 8.5 0 0 1 17 0Z"/>',
    coupon: '<path d="M3 5h18v4a3 3 0 0 0 0 6v4H3v-4a3 3 0 0 0 0-6V5Zm9 2v2m0 2v2m0 2v2"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    back: '<path d="m14 6-6 6 6 6"/>'
  };
  const glyph = (icon, size = 20) => '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+svg[icon]+'</svg>';
  const moods = [
    ['😕', '有點失望', '#766aab'],
    ['😐', '還好', '#65799d'],
    ['🙂', '不錯', '#517a62'],
    ['😋', '看起來好吃', '#ab6138'],
    ['❤️', '太喜歡了', '#ba5262']
  ];
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, match => entities[match]);
  const money = new Intl.NumberFormat('zh-TW', {
    style: 'currency', currency: 'TWD', maximumFractionDigits: 0
  }).format;

  function safeMedia(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    if (/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
    try {
      const url = new URL(value, document.baseURI);
      const sameOriginImage = url.protocol === 'http:' && url.origin === location.origin;
      return url.protocol === 'https:' || sameOriginImage ? url.href : '';
    } catch {
      return '';
    }
  }

  function mount({ host, activities, storeName = '店家', logoUrl, openProduct, productPreview, openDetails, openComments, openCoupons, shareUrl, readReaction, writeReaction,
                   readCouponAvailability, mountLive, storageKey = 'store-activities.reactions', hash = '#activities' }) {
    if (!(host instanceof HTMLElement)) throw new TypeError('請指定活動容器');
    const feed = activities.filter(activity => idPattern.test(activity?.id));
    const root = hash;
    const logoSrc = safeMedia(logoUrl);
    const logo = className => logoSrc
      ? '<img class="'+className+'" src="'+esc(logoSrc)+'" alt="" width="34" height="34">'
      : '';
    const session = new AbortController();
    const status = document.createElement('span');
    status.className = 'store-activity-status';
    status.setAttribute('role', 'status');
    host.after(status);
    const toast = message => { status.textContent = message; };
    const reactions = { moods: Object.create(null), bookmark: [] };
    if (!readReaction) try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      for (const [id, index] of Object.entries(saved?.moods ?? {})) {
        if (idPattern.test(id) && Number.isInteger(index) && moods[index]) reactions.moods[id] = index;
      }
      if (Array.isArray(saved?.bookmark)) reactions.bookmark = saved.bookmark.filter(id => typeof id === 'string');
    } catch {}

    let sheet;
    let mediaPage = 0;
    let lastWheel = -Infinity;
    let returnHash = '';
    let opener;

    function route() {
      const value = location.hash;
      if (value === root) return { active: true };
      const id = value.startsWith(root + '/') && value.slice(root.length + 1);
      return id && idPattern.test(id) ? { active: true, id } : { active: false };
    }
    const href = id => root + '/' + id;
    const active = () => route().active;
    const current = () => route().id ? feed.find(item => item.id === route().id) : feed[0];
    const pressed = (kind, id) => kind === 'heart' ? Object.hasOwn(reactions.moods, id) : reactions.bookmark.includes(id);

    function save() {
      if (writeReaction) return;
      try { localStorage.setItem(storageKey, JSON.stringify(reactions)); }
      catch { toast('此瀏覽器無法保存互動'); }
    }

    function mediaItems(activity) {
      const others = Array.isArray(activity.photos) ? activity.photos : [];
      const featured = { url: activity.image, alt: activity.alt };
      const uniqueUrls = new Set();
      const photos = [];
      for (const entry of [featured, ...others]) {
        const photo = typeof entry === 'string' ? { url: entry } : entry;
        const url = safeMedia(photo?.url);
        if (!url || uniqueUrls.has(url)) continue;
        uniqueUrls.add(url);
        photos.push({
          url, alt: photo.alt || activity.title + ' · 照片 ' + (photos.length + 1),
          productId: photo.productId ?? activity.menuItemId, orderLabel: photo.orderLabel
        });
      }
      const video = safeMedia(activity.video);
      if (video) photos.push({ url: video, video: true, alt: activity.title + ' · 影音' });
      return photos;
    }

    let lastRoute = { active: false };
    let couponRevision = 0;
    async function refreshCoupons(){
      const button=host.querySelector('[data-activity="coupon"]');
      if(!button||!readCouponAvailability)return;
      const revision=++couponRevision;
      let available=false;
      try{available=await readCouponAvailability();}
      catch{/* Keep the entry hidden until availability is confirmed. */}
      if(button.isConnected&&revision===couponRevision)button.hidden=!available;
    }
    function routeChanged() {
      const next = route();
      if (lastRoute.active === next.active && lastRoute.id === next.id) return;
      if (next.id !== lastRoute.id || !next.active) mediaPage = 0;
      const leaving = lastRoute.active && !next.active;
      lastRoute = next;
      host.innerHTML = next.active ? view() : '';
      if (next.active) {
        afterRender();
        if (!host.querySelector('#activity-viewer')) {
          const empty = host.querySelector('.activity-screen');
          empty.insertAdjacentHTML('beforeend', '<button type="button" data-activity="leave">返回</button>');
        }
      }
      if (leaving) opener?.focus({ preventScroll: true });
    }

    function open(id) {
      if (!active()) {
        returnHash = location.hash;
        opener = document.activeElement;
      }
      const target = id ? href(id) : root;
      if (location.hash === target) return;
      location.hash = target;
    }

    function leave() {
      if (!active()) return;
      history.pushState(history.state, '', location.pathname + location.search + returnHash);
      routeChanged();
    }

    function closeDetails() {
      if (!sheet?.open) return;
      sheet.close();
      host.querySelector('[data-activity="details"]')?.focus({ preventScroll: true });
    }

    function showDetails(activity) {
      sheet.innerHTML = '<div class="store-activity-details-head">'+
        '<button type="button" aria-label="關閉活動內容" data-close>'+glyph('close')+'</button></div>'+
        '<div class="store-activity-details-content">'+activityPost(activity)+'</div>';
      sheet.querySelector('[data-close]').addEventListener('click', closeDetails);
      sheet.show();
    }

    function changeMood(id, button) {
      const viewer = button.closest('#activity-viewer');
      if (viewer.querySelector('#activity-mood-picker')) return;
      const selected = reactions.moods[id];
      viewer.insertAdjacentHTML('beforeend',
        '<dialog id="activity-mood-picker" aria-labelledby="activity-mood-title">'+
        '<header><h2 id="activity-mood-title">你的反應</h2><button type="button" aria-label="關閉反應" data-close>'+glyph('close')+'</button></header>'+
        '<div class="activity-mood-preview" aria-hidden="true"></div><output for="activity-mood-range"></output>'+
        '<input type="range" id="activity-mood-range" min="0" max="'+(moods.length - 1)+'" step="1" value="'+(selected ?? 2)+'" aria-label="滑選反應" autofocus>'+
        '<div class="activity-mood-scale" aria-hidden="true">'+moods.map(([emoji]) => '<span>'+emoji+'</span>').join('')+'</div>'+
        '<footer>'+(selected === undefined ? '' : '<button type="button" data-remove>移除</button>')+
        '<button type="button" data-confirm>確認</button></footer></dialog>');
      const panel = viewer.querySelector('#activity-mood-picker');
      const range = panel.querySelector('input');
      const preview = panel.querySelector('.activity-mood-preview');
      const output = panel.querySelector('output');
      let animation;
      const update = () => {
        const [emoji, label, color] = moods[range.valueAsNumber];
        preview.textContent = emoji;
        output.value = label;
        range.setAttribute('aria-valuetext', label);
        panel.style.setProperty('--mood-color', color);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          animation?.cancel();
          animation = preview.animate([{transform: 'scale(.86)'}, {transform: 'scale(1.12)'}, {transform: 'scale(1)'}], 215);
        }
      };
      async function commit(index) {
        if (writeReaction) {
          const controls = [...panel.querySelectorAll('[data-confirm], [data-remove]')];
          controls.forEach(control => control.disabled = true);
          try { await updateRemote(id, {mood: index}); }
          catch (error) {
            output.value = error.message;
            controls.forEach(control => control.disabled = false);
            return;
          }
        }
        if (index === undefined) delete reactions.moods[id];
        else reactions.moods[id] = index;
        button.setAttribute('aria-pressed', String(index !== undefined));
        button.title = moods[index]?.[1] ?? '愛心';
        save();
        panel.close();
        if (index === moods.length - 1) animateActivityHeart(viewer);
      }
      panel.addEventListener('cancel', event => event.stopPropagation());
      panel.addEventListener('close', () => {
        panel.remove();
        button.focus();
      }, { once: true });
      panel.querySelector('[data-close]').addEventListener('click', () => panel.close());
      panel.querySelector('[data-confirm]').addEventListener('click', () => commit(range.valueAsNumber));
      panel.querySelector('[data-remove]')?.addEventListener('click', () => commit(undefined));
      range.addEventListener('input', update);
      panel.showModal();
      update();
    }

    async function share(activity) {
      const url = shareUrl ? new URL(shareUrl(activity.id), location.href) : new URL(location.href);
      if (!shareUrl) url.hash = href(activity.id);
      if (navigator.share) {
        try { await navigator.share({ title: activity.title, url: url.href }); return; }
        catch (error) { if (error.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(url.href); toast('已複製活動連結'); }
      catch {
        sheet.innerHTML = '<div class="store-activity-details-head"><button type="button" aria-label="關閉分享" data-close>'+
          glyph('close')+'</button></div><div class="store-activity-details-content">'+
          '<label>活動連結 <input value="'+esc(url.href)+'" readonly></label></div>';
        sheet.querySelector('[data-close]').addEventListener('click', closeDetails);
        sheet.show();
        sheet.querySelector('input').select();
      }
    }

    function moveActivity(step) {
      if (feed.length < 2) return;
      const next = feed[(feed.indexOf(current()) + step + feed.length) % feed.length];
      history.replaceState(history.state, '', href(next.id));
      routeChanged();
    }

    function watchActivitySwipe(surface, accepts = () => true) {
      let start;
      surface.addEventListener('touchstart', event => {
        const first = event.touches[0];
        start = event.touches.length === 1 && accepts(first) ? first : null;
      }, { passive: true });
      surface.addEventListener('touchcancel', () => { start = null; });
      surface.addEventListener('touchend', event => {
        if (!start) return;
        const end = [...event.changedTouches].find(point => point.identifier === start.identifier);
        const dy = end ? end.clientY - start.clientY : 0;
        const dx = end ? end.clientX - start.clientX : 0;
        start = null;
        if (Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx) * 1.4) {
          if (event.cancelable) event.preventDefault();
          moveActivity(dy < 0 ? 1 : -1);
        }
      }, { passive: false });
    }

    function periodLabel(a) {
      if (a.time) return '<span class="activity-period">'+esc(a.time)+'</span>';
      if (!a.startsOn || !a.endsOn) return '';
      return '<span class="activity-period"><strong>活動期間</strong> <time datetime="'+esc(a.startsOn)+'">'+esc(a.startsOn.replaceAll('-','/'))+
        '</time> – <time datetime="'+esc(a.endsOn)+'">'+esc(a.endsOn.replaceAll('-','/'))+'</time></span>';
    }

    function action(kind, label, id) {
      const toggle = kind === 'heart' || kind === 'bookmark';
      const coupon = kind === 'coupon';
      const title = (kind === 'heart' && moods[reactions.moods[id]]?.[1]) || label;
      return '<button class="'+(coupon?'activity-action':'activity-social-action')+'" data-activity="'+kind+'" type="button" aria-label="'+label+'" title="'+title+'" '+
        (['heart','comment','coupon'].includes(kind) ? 'aria-haspopup="dialog" ' : '')+
        (kind==='coupon'&&readCouponAvailability?'hidden ':'')+
        (toggle ? 'aria-pressed="'+pressed(kind,id)+'"' : '')+'>'+
        (coupon ? glyph(kind, 18)+'<span class="activity-coupon-label">優惠券</span>' : socialIcon(kind))+'</button>';
    }

    function activityPost(a) {
      const name = storeName;
      const paragraphs = (a.body || a.summary || '').split(/\n\s*\n/).map(text => '<p>'+esc(text)+'</p>').join('');
      const pricing = Number.isSafeInteger(a.originalPrice) && Number.isSafeInteger(a.activityPrice) ?
        '<div class="activity-prices"><span>原價 <s>'+money(a.originalPrice)+'</s></span>'+
        '<strong>活動價 '+money(a.activityPrice)+'</strong></div>' : '';
      return '<article class="activity-post"><div class="activity-post-author">' +logo('')+
        '<strong>'+esc(name)+'</strong></div><h3>'+esc(a.title)+'</h3>'+periodLabel(a)+pricing+paragraphs+'</article>';
    }

    function detail(a) {
      const media = mediaItems(a);
      const slides = media.map((item, index) => {
        const loading = index ? ' loading="lazy"' : '';
        const src = esc(item.url);
        const alt = esc(item.alt);
        const photo = '<img class="activity-photo-main" src="'+src+'" alt="'+alt+'"'+loading+' draggable="false">';
        const content = item.video
          ? '<video controls playsinline preload="none" poster="'+esc(safeMedia(a.image))+'" src="'+src+'" aria-label="'+alt+'"></video>'
          : photo;
        const product = !item.video && item.productId && typeof openProduct === 'function';
        const orderPhoto = product ? '<button type="button" class="activity-order-photo" data-order-dish="'+esc(item.productId)+'"'+
          ' aria-label="點餐：'+esc(item.orderLabel || a.title)+'">'+content+'</button>' : content;
        return '<div class="activity-slide" data-media-index="'+index+'">'+orderPhoto+'</div>';
      }).join('');
      const paging = media.length > 1 ? '<div class="activity-dots" role="group" aria-label="切換照片或影片">'+media.map((item, index) =>
          '<button type="button" data-media-page="'+index+'" aria-label="'+esc(item.alt)+'"></button>').join('')+'</div>' : '';
      const excerpt = activityExcerpt(a);
      const food=a.menuItemId&&productPreview?.(a.menuItemId);
      const thumb=food&&safeMedia(food.photo);
      return '<dialog id="activity-viewer" aria-labelledby="activity-viewer-title">'+
        '<div class="activity-gallery" aria-label="活動照片與影片">'+slides+'</div>'+
        '<header class="activity-viewer-header"><button class="activity-viewer-back" type="button" aria-label="離開活動" autofocus>'+glyph('back',24)+'</button>'+
        paging+'</header>'+
        (mountLive?'<div class="coffee-live-slot coffee-live-fullscreen" data-activity-live hidden></div>':'')+
        '<div class="activity-viewer-overlay">'+
        (food?'<button type="button" class="activity-order-strip" data-activity="order">'+
          (thumb?'<img src="'+esc(thumb)+'" alt="">':'')+'<span><strong>'+esc(food.name)+'</strong><small class="activity-order-price">'+esc(food.price)+'</small></span><span class="coffee-order-label">點餐</span></button>':'')+
        '<div class="activity-actions" role="group" aria-label="活動互動">'+
        action('heart','愛心',a.id)+(openComments?action('comment','留言',a.id):'')+action('bookmark','書籤',a.id)+action('share','分享',a.id)+
        (openCoupons?action('coupon','店家優惠券',a.id):'')+
        '</div><footer class="activity-viewer-caption"><h1 id="activity-viewer-title">'+
        '<button type="button" data-activity="details" aria-haspopup="dialog" aria-controls="activity-details">'+
        logo('activity-viewer-logo')+
        '<span class="activity-viewer-title-text">'+esc(a.title)+'</span>'+glyph('up',17)+
        (excerpt ? '<span class="activity-viewer-excerpt">'+esc(excerpt)+'</span>' : '')+'</button></h1></footer></div>'+
        '<nav class="coffee-activity-bottom-nav" aria-label="功能選單"></nav><dialog id="activity-details" aria-label="活動內容"></dialog></dialog>';
    }

    function view() {
      const id = route().id;
      const a = current();
      const contents = a ? detail(a) : id ?
        '<a class="activity-back" href="'+root+'">'+glyph('back',17)+' 活動</a><p>找不到這則活動。</p>' :
        '<p>目前沒有已發布的活動。</p>';
      return '<section class="activity-screen">'+contents+'</section>';
    }

    function afterRender() {
      const viewer = host.querySelector('#activity-viewer');
      const nextSheet = viewer?.querySelector('#activity-details');
      sheet=nextSheet;
      if (!viewer || viewer.open) return;
      const bottomNav=viewer.querySelector('.coffee-activity-bottom-nav');
      window.coffeeLiveNavigation?.(bottomNav,key=>window.switchCoffeeLiveTab?.(key));
      const gallery = viewer.querySelector('.activity-gallery');
      const slides = [...gallery.children];
      const dots = [...viewer.querySelectorAll('[data-media-page]')];
      let shown = -1;
      const sync = () => {
        const index = Math.min(slides.length - 1, Math.round(gallery.scrollLeft / gallery.clientWidth));
        if (index < 0 || !Number.isInteger(index) || index === shown) return;
        mediaPage = shown = index;
        const video = slides[index].querySelector('video');
        viewer.toggleAttribute('data-video', Boolean(video));
        for (const [i, slide] of slides.entries()) {
          slide.inert = i !== index;
          if (i !== index) slide.querySelector('video')?.pause();
        }
        const firstDot = Math.max(0, Math.min(index - 1, dots.length - maxVisibleMediaDots));
        dots.forEach((dot, i) => {
          dot.hidden = i < firstDot || i >= firstDot + maxVisibleMediaDots;
          dot.setAttribute('aria-current', String(i === index));
        });
      };
      const move = (page, behavior = 'smooth') => {
        const index = Math.max(0, Math.min(page, slides.length - 1));
        gallery.scrollTo({ left: gallery.clientWidth * index, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : behavior });
      };
      gallery.addEventListener('scroll', sync, { passive: true });
      viewer.addEventListener('cancel', event => {
        event.preventDefault();
        if (sheet.open) closeDetails();
        else leave();
      });
      gallery.addEventListener('click', event => {
        const target = event.target.closest('[data-order-dish]');
        if (target) openProduct(target.dataset.orderDish, { activity: current(), mediaIndex: mediaPage });
        else if (sheet.open && !event.target.closest('video')) closeDetails();
      });
      viewer.querySelector('.activity-viewer-back').addEventListener('click', leave);
      viewer.addEventListener('cancel', event => { event.preventDefault(); leave(); });
      viewer.addEventListener('click', event => {
        const photo = event.target.closest('[data-media-page]');
        if (photo) move(Number(photo.dataset.mediaPage));
      });
      viewer.addEventListener('keydown', event => {
        if (event.key === 'Escape' && sheet.open) {
          event.preventDefault();
          closeDetails();
          return;
        }
        if (sheet.contains(event.target) || event.target.closest('#activity-mood-picker, video')) return;
        if (['ArrowLeft','ArrowRight'].includes(event.key)) {
          event.preventDefault();
          move(mediaPage + (event.key === 'ArrowLeft' ? -1 : 1));
        }
        if (!event.repeat && ['ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.key)) {
          event.preventDefault();
          moveActivity(['ArrowUp','PageUp'].includes(event.key) ? -1 : 1);
        }
      });
      watchActivitySwipe(gallery);
      gallery.addEventListener('wheel', event => {
        if (Math.abs(event.deltaY) <= Math.max(10, Math.abs(event.deltaX)) || event.ctrlKey) return;
        const now = performance.now();
        const ready = now - lastWheel > 350;
        lastWheel = now;
        if (ready) moveActivity(event.deltaY > 0 ? 1 : -1);
      }, { passive: true });
      viewer.showModal();
      if(mountLive)mountLive(viewer.querySelector('[data-activity-live]'));
      void refreshCoupons();
      if (readReaction) {
        const id = current().id;
        const buttons = [...viewer.querySelectorAll('[data-activity="heart"], [data-activity="bookmark"]')];
        buttons.forEach(button => button.disabled = true);
        readReaction(id).then(result => applyReaction(id, result)).catch(error => toast(error.message))
          .finally(() => buttons.forEach(button => button.disabled = false));
      }
      move(mediaPage, 'instant');
      sync();
    }

    function applyReaction(id, result) {
      if (Number.isInteger(result.mood) && moods[result.mood]) reactions.moods[id] = result.mood;
      else delete reactions.moods[id];
      reactions.bookmark = reactions.bookmark.filter(item => item !== id);
      if (result.bookmarked) reactions.bookmark.push(id);
      if (current()?.id !== id) return;
      const heart = host.querySelector('[data-activity="heart"]');
      const bookmark = host.querySelector('[data-activity="bookmark"]');
      heart?.setAttribute('aria-pressed', String(pressed('heart', id)));
      bookmark?.setAttribute('aria-pressed', String(result.bookmarked));
      if (heart) heart.title = moods[reactions.moods[id]]?.[1] ?? '愛心';
    }

    async function updateRemote(id, change) {
      applyReaction(id, await writeReaction(id, change));
    }

    host.addEventListener('click', async event => {
      const button = event.target.closest('button[data-activity]');
      if (!button) return;
      const kind = button.dataset.activity;
      if (kind === 'leave') { leave(); return; }
      const activity = current();
      if (!activity) return;
      if (kind === 'details') {
        if (openDetails) openDetails(activity, button);
        else showDetails(activity);
      }
      else if (kind === 'comment') openComments?.(activity,button);
      else if (kind === 'order') openProduct?.(activity.menuItemId,{activity,mediaIndex:mediaPage});
      else if (kind === 'coupon'&&!button.hidden) openCoupons?.(activity,button);
      else if (kind === 'heart') changeMood(activity.id, button);
      else if (kind === 'share') share(activity);
      else if (kind === 'bookmark') {
        const selected = pressed(kind, activity.id);
        if (writeReaction) {
          button.disabled = true;
          try { await updateRemote(activity.id, {bookmarked: !selected});toast(selected ? '已取消收藏' : '已加入收藏'); }
          catch (error) { toast(error.message); }
          finally { button.disabled = false; }
          return;
        }
        reactions.bookmark = selected ? reactions.bookmark.filter(id => id !== activity.id) : [...reactions.bookmark, activity.id];
        button.setAttribute('aria-pressed', String(!selected));
        toast(selected ? '已取消收藏' : '已加入收藏');
        save();
      }
    }, { signal: session.signal });
    addEventListener('hashchange', routeChanged, { signal: session.signal });
    addEventListener('popstate', routeChanged, { signal: session.signal });
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)void refreshCoupons();
    },{signal:session.signal});
    routeChanged();
    return {
      open,
      close: leave,
      refreshCoupons,
      getBookmarks: () => [...reactions.bookmark],
      destroy() {
        session.abort();
          host.replaceChildren();
        status.remove();
      }
    };
  }

  let heartAnimationId=0;
  function animateActivityHeart(viewer) {
    viewer.querySelector('.activity-like-animation')?.remove();
    const animation = document.createElement('span');
    animation.className = 'activity-like-animation';
    animation.setAttribute('aria-hidden', 'true');
    const id=++heartAnimationId;
    animation.innerHTML = ['large', 'medium', 'small'].map(size => {
      const gradient = 'activity-heart-color-' + id + '-' + size;
      return '<svg class="activity-heart-'+size+'" viewBox="0 0 24 24" fill="url(#'+gradient+')">'+
        '<defs><linearGradient id="'+gradient+'" x2=".75" y2="1">'+
        '<stop offset="0"/><stop offset="1"/></linearGradient></defs>'+svg.heart+'</svg>';
    }).join('');
    animation.lastElementChild.addEventListener('animationend', () => animation.remove(), { once: true });
    viewer.append(animation);
  }

  const socialIcon = kind => glyph(kind, 22);
  window.StoreActivities = { mount, socialIcon, animateActivityHeart };
})();
