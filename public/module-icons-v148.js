/* Local-only service artwork. Preserve animated GIF/WebP bytes; never execute SVG. */
(() => {
'use strict';
const limit=768*1024;
const names={pickup:'自取',membership:'會員'};
const defaults={pickup:'icons/cafe/pickup.svg',membership:'icons/cafe/member.svg'};
function mime(bytes){
 const starts=(a)=>a.every((v,i)=>bytes[i]===v);
 if(starts([137,80,78,71,13,10,26,10]))return 'image/png';
 if(starts([255,216,255]))return 'image/jpeg';
 const ascii=(start,len)=>String.fromCharCode(...bytes.slice(start,start+len));
 if(['GIF87a','GIF89a'].includes(ascii(0,6)))return 'image/gif';
 if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP')return 'image/webp';
 return '';
}
function valid(data){
 if(window.COFFEE_CLOUD_PHOTO?.(data))return true;
 if(typeof data!=='string'||data.length>limit*1.4)return false;
 const m=data.match(/^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!m)return false;
 try{const raw=atob(m[2]);return raw.length<=limit&&mime(Uint8Array.from(raw.slice(0,16),c=>c.charCodeAt(0)))===m[1]}catch{return false}
}
async function read(file){
 if(file.size>limit)throw Error('圖示需小於 768 KB，請先縮小檔案。');
 const bytes=new Uint8Array(await file.arrayBuffer()),type=mime(bytes);
 if(!type||type!==file.type)throw Error('請選擇內容有效的 PNG、JPEG、GIF 或 WebP；不接受 SVG 或其他可執行格式。');
 const url=URL.createObjectURL(file);
 try{await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>img.naturalWidth&&img.naturalHeight&&img.naturalWidth<=2048&&img.naturalHeight<=2048?resolve():reject(Error('圖示尺寸需在 2048 × 2048 以內。'));img.onerror=()=>reject(Error('圖示無法解碼。'));img.src=url})}finally{URL.revokeObjectURL(url)}
 const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('讀取圖示失敗。'));reader.readAsDataURL(file)});
 if(!valid(data))throw Error('圖示驗證失敗。');return data;
}
function controls(images,sizes={}){return '<fieldset class="module-icon-controls"><legend>個別圖示</legend><p class="small">直接儲存在此瀏覽器。PNG、JPEG、GIF、WebP，最大 768 KB／2048 px；保留 GIF／WebP 動畫。不接受 SVG。</p>'+Object.entries(names).map(([key,label])=>'<label>'+label+'圖示<img class="module-icon-preview" src="'+(valid(images[key])?images[key]:defaults[key])+'" alt="'+label+'圖示預覽"><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onchange="builder.importIcon(\''+key+'\',this)"></label>'+(key!=='membership'?'<label class="module-icon-size">'+label+'顯示尺寸 <output>'+(sizes[key]||44)+' px</output><input name="iconSize-'+key+'" type="range" aria-label="'+label+'顯示尺寸" min="36" max="56" step="1" value="'+(sizes[key]||44)+'" oninput="this.previousElementSibling.value=this.value+\' px\'"></label>':'')+'<button type="button" class="btn secondary" onclick="builder.resetIcon(\''+key+'\')">恢復'+label+'預設圖示</button>').join('')+'<p class="small">顯示尺寸只改畫面容器，不重算 GIF 像素；限制 36–56 px，避免手機文字被擠壓。</p></fieldset>'}
function apply(root,images,sizes={}){for(const [key,selector] of Object.entries({pickup:'.service button:first-child > :is(svg,.service-custom-icon)',membership:'.member-avatar,.member-custom-icon'})){const node=root.querySelector(selector),size=key==='pickup'?Math.max(36,Math.min(56,Number(sizes[key])||44)):38;if(!node)continue;if(key!=='membership')node.closest('button')?.style.setProperty('--service-icon-size',size+'px');if(!valid(images[key]))continue;const img=document.createElement('img');img.className='service-custom-icon '+(key==='membership'?'member-custom-icon':'');img.src=images[key];img.alt='';img.setAttribute('aria-hidden','true');node.replaceWith(img)}}
window.RestoModuleIcons=Object.freeze({read,valid,controls,apply,mime});
})();
