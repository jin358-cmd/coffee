import {coffeeActivities} from './public/coffee-activities-data.mjs';
import {publishedActivityIds} from './uls-publication.mjs';
import {liveStorage} from './coffee-live.mjs';

const ids = new Set(coffeeActivities.map(({id}) => id));
const noStore = {'Cache-Control': 'no-store'};
const maxPhotoLength = 100000;
const commentId = /^[a-f0-9-]{36}$/;
const cookieName = 'jiaen_activity_visitor';
const json = (data, status = 200) => Response.json(data, {status, headers: noStore});

export async function handleCoffeeActivity(request, env, url) {
  const [id, ...tail] = url.pathname.slice('/api/coffee-activities/'.length).split('/');
  const custom=/^custom-[a-f0-9]{32}$/.test(id);
  if (id!=='bookmarks'&&!ids.has(id)&&!custom) return json({error: '找不到活動。'}, 404);
  if (!['GET', 'POST'].includes(request.method)) return json({error: '此操作不支援。'}, 405);
  if (!env.COFFEE_ACTIVITIES) return json({error: '目前無法載入活動互動。'}, 503);
  if(custom){
    try {
      if(!(await publishedActivityIds(env,url)).includes(id))return json({error:'找不到活動。'},404);
    } catch {
      return json({error:'暫時無法載入活動，請稍後再試。'},503);
    }
  }
  if (tail.length) {
    const [collection, photoId, resource] = tail;
    if ((!ids.has(id)&&!custom)||tail.length!==3||collection!=='comments'||!commentId.test(photoId)||resource!=='image') {
      return json({error:'找不到留言圖片。'},404);
    }
    if (request.method!=='GET') return json({error:'此操作不支援。'},405);
    return env.COFFEE_ACTIVITIES.getByName(id).fetch('https://activity.internal/photo/'+photoId);
  }
  const cookie = request.headers.get('Cookie') || '';
  const actor = cookie.match(new RegExp('(?:^|;\\s*)' + cookieName + '=([a-f0-9-]{36})(?:;|$)'))?.[1];
  if (id==='bookmarks') {
    if (request.method!=='GET') return json({error: '此操作不支援。'}, 405);
    if (!actor) return json({bookmarks: []});
    try {
      const published=await publishedActivityIds(env,url).catch(()=>[]);
      const saved = await Promise.all([...new Set([...ids,...published])].map(async activityId => {
        const response = await env.COFFEE_ACTIVITIES.getByName(activityId).fetch('https://activity.internal/bookmark', {
          headers: {'X-Activity-Visitor': actor},
        });
        if (!response.ok) throw new Error('bookmark_unavailable');
        return (await response.json()).bookmarked ? activityId : null;
      }));
      return json({bookmarks: saved.filter(Boolean)});
    } catch {
      return json({error: '暫時無法載入收藏，請稍後再試。'}, 503);
    }
  }
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return json({error: '請開啟活動頁再操作。'}, 403);
    if (!actor) return json({error: '請允許網站 Cookie，並重新開啟活動。'}, 403);
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip && env.COFFEE_ACTIVITY_RATE_LIMIT) {
      const {success} = await env.COFFEE_ACTIVITY_RATE_LIMIT.limit({key: ip});
      if (!success) return json({error: '操作太頻繁，請稍後再試。'}, 429);
    }
  }
  const visitor = actor || crypto.randomUUID();
  const stub = env.COFFEE_ACTIVITIES.getByName(id);
  const response = await stub.fetch('https://activity.internal/', {
    method: request.method,
    headers: {'X-Activity-Visitor': visitor},
    body: request.method === 'POST' ? request.body : undefined,
  });
  if (actor || request.method !== 'GET' || !response.ok) return response;
  const result = new Response(response.body, response);
  result.headers.append('Set-Cookie', cookieName + '=' + visitor +
    '; Path=/api/coffee-activities/; Max-Age=31536000; HttpOnly; SameSite=Lax' +
    (url.protocol === 'https:' ? '; Secure' : ''));
  return result;
}

async function readAction(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxPhotoLength + 4096) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, {stream: true});
  }
  try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}

function commentPhoto(value) {
  if (typeof value!=='string'||value.length>maxPhotoLength) return null;
  let bytes;
  try {
    bytes = Uint8Array.from(atob(value),character=>character.charCodeAt(0));
  } catch {
    return null;
  }
  if (bytes[0]!==0xff||bytes[1]!==0xd8||bytes.at(-2)!==0xff||bytes.at(-1)!==0xd9) return null;
  for (let offset=2;offset+8<bytes.length;) {
    const marker = bytes[offset+1];
    const length = 256*bytes[offset+2]+bytes[offset+3];
    if (bytes[offset]!==0xff||length<2||offset+2+length>bytes.length||marker===0xda) return null;
    if (marker===0xc0||marker===0xc2) {
      const height = 256*bytes[offset+5]+bytes[offset+6];
      const width = 256*bytes[offset+7]+bytes[offset+8];
      return length>=8&&width>0&&height>0&&width<=640&&height<=640?bytes:null;
    }
    offset += 2+length;
  }
  return null;
}

export class CoffeeActivityStore {
  constructor(ctx,env) {
    this.ctx = ctx;
    this.env = env;
    this.liveWrites = Promise.resolve();
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS reactions (actor TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (actor, kind))');
    this.sql.exec('CREATE INDEX IF NOT EXISTS reactions_by_kind ON reactions (kind)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, actor TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS comment_photos (id TEXT PRIMARY KEY, image BLOB NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS comments_by_time ON comments (created DESC, id DESC)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS comments_by_actor ON comments (actor, created DESC)');
  }

  snapshot(actor) {
    const own = new Set(this.sql.exec('SELECT kind FROM reactions WHERE actor = ?', actor).toArray().map(row => row.kind));
    return {
      likes: this.sql.exec("SELECT COUNT(*) AS count FROM reactions WHERE kind = 'like'").one().count,
      liked: own.has('like'),
      mood: Number([...own].find(kind=>kind.startsWith('mood:'))?.slice(5))||null,
      bookmarked: own.has('bookmark'),
      comments: this.sql.exec('SELECT c.id, c.body, c.created, p.id IS NOT NULL AS hasImage FROM comments c LEFT JOIN comment_photos p ON p.id = c.id ORDER BY c.created DESC, c.id DESC LIMIT 100').toArray(),
    };
  }

  async fetch(request) {
    if(new URL(request.url).pathname.startsWith('/live/')){
      const handle=()=>liveStorage(request,this.ctx.storage,this.env);
      if(request.method==='GET')return handle();
      const result=this.liveWrites.then(handle);
      this.liveWrites=result.catch(()=>{});
      return result;
    }
    const actor = request.headers.get('X-Activity-Visitor');
    if (request.method === 'GET') {
      const path = new URL(request.url).pathname;
      if (path.startsWith('/photo/')) {
        const [photo] = this.sql.exec('SELECT image FROM comment_photos WHERE id = ?',path.slice(7)).toArray();
        if (!photo) return json({error:'找不到留言圖片。'},404);
        return new Response(photo.image,{headers:{
          'Content-Type':'image/jpeg',
          'X-Content-Type-Options':'nosniff',
          'Cache-Control':'public, max-age=3600',
        }});
      }
      if (path==='/bookmark') {
        const bookmarked=this.sql.exec("SELECT 1 FROM reactions WHERE actor = ? AND kind = 'bookmark'", actor).toArray().length>0;
        return json({bookmarked});
      }
      return json(this.snapshot(actor));
    }
    const action = await readAction(request);
    if (['like', 'bookmark'].includes(action?.type) && typeof action.active === 'boolean') {
      if (action.active) this.sql.exec('INSERT OR IGNORE INTO reactions (actor, kind) VALUES (?, ?)', actor, action.type);
      else this.sql.exec('DELETE FROM reactions WHERE actor = ? AND kind = ?', actor, action.type);
    } else if (action?.type==='mood' && (action.value===null ||
      (Number.isInteger(action.value)&&action.value>=1&&action.value<=5))) {
      const value=action.value;
      this.ctx.storage.transactionSync(()=>{
        this.sql.exec("DELETE FROM reactions WHERE actor = ? AND (kind = 'like' OR kind GLOB 'mood:*')", actor);
        if(value!==null)this.sql.exec('INSERT INTO reactions (actor, kind) VALUES (?, ?)', actor, 'mood:'+value);
        if(value>=4)this.sql.exec("INSERT INTO reactions (actor, kind) VALUES (?, 'like')", actor);
      });
    } else if (action?.type === 'comment' && typeof action.body === 'string' &&
      typeof action.id === 'string' && commentId.test(action.id)) {
      const body = action.body.trim();
      const image = action.image===undefined||action.image===''?null:commentPhoto(action.image);
      if (action.image!==undefined&&action.image!==''&&!image) return json({error:'留言圖片格式錯誤或超過大小限制。'},422);
      if ((!body&&!image)||body.length>300) return json({error:'請輸入 1 至 300 字的留言或加入圖片。'},422);
      const now = Date.now();
      const status = this.ctx.storage.transactionSync(() => {
        if (this.sql.exec('SELECT 1 FROM comments WHERE id = ? AND actor = ?', action.id, actor).toArray().length) return 200;
        const {count} = this.sql.exec('SELECT COUNT(*) AS count FROM comments WHERE actor = ? AND created >= ?', actor, now - 3600000).one();
        if (count >= 8) return 429;
        if (this.sql.exec('SELECT 1 FROM comments WHERE id = ?',action.id).toArray().length) return 409;
        this.sql.exec('INSERT INTO comments (id, actor, body, created) VALUES (?, ?, ?, ?)',action.id,actor,body,now);
        if (image) this.sql.exec('INSERT INTO comment_photos (id, image) VALUES (?, ?)',action.id,image.buffer);
        return 200;
      });
      if (status === 409) return json({error:'這則留言無法儲存，請重新整理活動後再試。'},409);
      if (status === 429) return json({error: '留言太頻繁，請稍後再試。'}, status);
    } else {
      return json({error: '無法處理這個活動操作。'}, 422);
    }
    return json(this.snapshot(actor));
  }
}
