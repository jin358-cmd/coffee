// Official built-in Realtime lists checked 2026-11-17. Not a TTS-only catalog.
// https://developers.openai.com/api/docs/guides/realtime-conversations
// https://docs.x.ai/developers/model-capabilities/audio/voice
// Neither current catalog labels built-in voice gender. Do not infer it from names.
export const VOICES = Object.freeze({
  openai: Object.freeze('alloy ash ballad coral echo sage shimmer verse marin cedar'.split(' ')),
  grok: Object.freeze('carina zagan helix orion luna iris altair zenith perseus helios lux kepler rigel cosmo celeste ursa sirius lumen castor naksh atlas aurora liora ara eve leo rex sal'.split(' ')),
});
export const DEFAULT_VOICE = Object.freeze({openai:'marin',grok:'eve'});
export function isVoice(provider, voice) { return VOICES[provider]?.includes(voice) === true; }
export function voiceLabel(provider, voice) {
  return '('+(provider==='openai'?'O':'G')+') '+voice[0].toUpperCase()+voice.slice(1);
}
// Provider-specific shape: OpenAI GA uses audio.output.voice; xAI uses session.voice.
export function voiceSessionConfig(provider, voice = DEFAULT_VOICE[provider]) {
  if (!isVoice(provider, voice)) throw new Error('此供應商不支援所選聲音。');
  return provider==='openai' ? {audio:{output:{voice}}} : {voice};
}


export const VOICE_GROUPS = Object.freeze([
  Object.freeze({id:'male',label:'男聲'}),
  Object.freeze({id:'female',label:'女聲'}),
]);
// Owner listening checklist v1, supplied 2026-11-17. Perceived sound only,
// not official gender metadata. Grok labels completed by Owner 2026-11-17.
export const OWNER_VOICE_GROUPS = Object.freeze({
  openai: Object.freeze({alloy:'female',ash:'male',ballad:'male',coral:'female',echo:'male',sage:'female',shimmer:'female',verse:'male',marin:'female',cedar:'male'}),
  grok: Object.freeze({carina:'female',luna:'female',iris:'female',celeste:'female',ursa:'female',aurora:'female',liora:'female',ara:'female',eve:'female',zagan:'male',helix:'male',orion:'male',altair:'male',zenith:'male',perseus:'male',helios:'male',lux:'male',kepler:'male',rigel:'male',cosmo:'male',sirius:'male',lumen:'male',castor:'male',naksh:'male',atlas:'male',leo:'male',rex:'male',sal:'male'}),
});
export function resolvedVoiceGroup(provider, voice, saved) {
  // Explicit local changes (including reset to pending) take precedence.
  if (saved === 'pending' || saved === 'male' || saved === 'female') return saved;
  return OWNER_VOICE_GROUPS[provider]?.[voice] || 'pending';
}
export function voiceGroup(value) {
  return VOICE_GROUPS.some(group=>group.id===value) ? value : 'pending';
}
// No unheard voice is pre-labelled. Personal labels describe perceived sound,
// not the identity of a speaker or official provider gender metadata.
export function installVoiceSelector({provider, before, stop, preview, storage = globalThis.localStorage, document = globalThis.document}) {
  const row=document.createElement('div');
  row.setAttribute('class','voice-choice-row');
  row.setAttribute('style','display:grid;grid-template-columns:minmax(5rem,1fr) minmax(0,3fr);gap:8px;align-items:center');
  const category=document.createElement('select');
  category.setAttribute('aria-label','聲線');
  const select=document.createElement('select');
  select.setAttribute('aria-label','語音聲音');
  select.setAttribute('style','width:100%;min-width:0');
  for(const group of VOICE_GROUPS) {
    const option=document.createElement('option');option.value=group.id;option.textContent=group.label;category.append(option);
  }
  category.value='female';row.append(category,select);
  const settings=document.createElement('details');
  settings.className='voice-library';
  const summary=document.createElement('summary');summary.textContent='Voice Library 聲線庫 · 試聽與分類';
  const voiceLabelNode=document.createElement('label');voiceLabelNode.textContent='聲音 ';
  const review=document.createElement('select');review.setAttribute('aria-label','試聽與分類的聲音');
  voiceLabelNode.append(review);
  const sample=document.createElement('a');
  sample.textContent='官方試聽';sample.target='_blank';sample.rel='noopener noreferrer';
  const classificationLabel=document.createElement('label');classificationLabel.textContent='聽感 ';
  const classification=document.createElement('select');classification.setAttribute('aria-label','個人聽感分類');
  for(const group of [...VOICE_GROUPS,{id:'pending',label:'未分類'}]) {
    const option=document.createElement('option');option.value=group.id;option.textContent=group.label;classification.append(option);
  }
  classificationLabel.append(classification);
  const useVoice=document.createElement('button');useVoice.type='button';useVoice.textContent='確認選用';
  const previewButton=document.createElement('button');previewButton.type='button';previewButton.textContent='預聽聲音';
  const previewAudio=document.createElement('audio');previewAudio.controls=true;previewAudio.hidden=true;previewAudio.setAttribute('aria-label','OpenAI 聲線預聽');
  const current=document.createElement('span');current.setAttribute('role','status');
  const help=document.createElement('p');help.textContent='OpenAI 與 Grok 分類依 Owner 2026-11-17 聽感勾選表，非官方性別；自行調整只存本機。';
  settings.append(summary,voiceLabelNode,sample,previewButton,previewAudio,useVoice,classificationLabel,current,help);
  const providerLabel=provider.closest?.('label');
  if(providerLabel)providerLabel.hidden=true;else provider.hidden=true;
  provider.disabled=true;
  (providerLabel||before).before(row);
  before.before(settings);
  const key=(p,v)=>'chaoxi-voice-group-'+p+'-'+v;
  const read=k=>{try{return storage?.getItem(k)}catch{return null}};
  const readGroup=(p,v)=>resolvedVoiceGroup(p,v,read(key(p,v)));
  const all=['grok','openai'].flatMap(p=>VOICES[p].map(voice=>({provider:p,voice})));
  let entries=[];
  let previewedVoice='',previewUrl='',confirmedProvider='',confirmedVoice='',requiresPreview=false;
  const updatePreviewRequirement=()=>{requiresPreview=!!preview&&provider.value==='openai'&&(confirmedProvider!==provider.value||confirmedVoice!==select.value);};
  function clearPreview(){previewAudio.pause?.();previewAudio.removeAttribute?.('src');if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl='';previewedVoice='';}
  function reviewState() {
    const item=all.find(e=>e.voice===review.value)||all[0];
    clearPreview();
    previewButton.hidden=item.provider!=='openai'||!preview;
    previewAudio.hidden=item.provider!=='openai'||!preview;
    useVoice.disabled=item.provider==='openai'&&!!preview;
    classification.value=readGroup(item.provider,item.voice);
    sample.href=item.provider==='grok'?'https://x.ai/voice/text-to-speech':'https://www.openai.fm/';
    sample.setAttribute('aria-label','前往官方試聽 '+voiceLabel(item.provider,item.voice));
    current.textContent=voiceLabel(item.provider,item.voice)+' · '+(classification.value==='pending'?'尚未分類':'個人聽感');
  }
  function renderReview(retain) {
    review.replaceChildren();
    for(const p of ['grok','openai']) {
      const section=document.createElement('optgroup');section.label=p==='grok'?'Grok (G)':'OpenAI (O)';
      for(const item of all.filter(e=>e.provider===p)) {
        const option=document.createElement('option');option.value=item.voice;
        const group=readGroup(p,item.voice);
        option.textContent=voiceLabel(p,item.voice)+' · '+(group==='pending'?'未分類':group==='female'?'女聲':'男聲');
        section.append(option);
      }
      review.append(section);
    }
    review.value=all.some(e=>e.voice===retain)?retain:all[0].voice;reviewState();
  }
  function render(retain) {
    if(!VOICE_GROUPS.some(g=>g.id===category.value))category.value='female';
    select.replaceChildren();
    entries=all.filter(e=>readGroup(e.provider,e.voice)===category.value);
    const unknown=all.filter(e=>readGroup(e.provider,e.voice)==='pending');
    // Never break previously usable voice access just because gender is unverified.
    if(!entries.length)entries=unknown;
    else {
      const retained=unknown.find(e=>e.voice===retain);
      if(retained)entries=[...entries,retained];
    }
    for(const p of ['grok','openai']) {
      const items=entries.filter(e=>e.provider===p);if(!items.length)continue;
      const section=document.createElement('optgroup');section.label=p==='grok'?'Grok (G)':'OpenAI (O)';
      for(const item of items){const option=document.createElement('option');option.value=item.voice;option.textContent=voiceLabel(p,item.voice)+(readGroup(p,item.voice)==='pending'?' · 未分類':'');section.append(option);}
      select.append(section);
    }
    const choice=entries.find(e=>e.voice===retain)||entries.find(e=>e.provider===provider.value&&e.voice===DEFAULT_VOICE[provider.value])||entries[0];
    if(choice){select.value=choice.voice;provider.value=choice.provider;}
    else{
      const empty=document.createElement('option');empty.value='';empty.disabled=true;empty.textContent='尚未分類，請開啟試聽與分類';
      select.append(empty);select.value='';
    }
    select.disabled=!choice;before.disabled=!choice;
    if(choice&&before.textContent!=='結束語音')before.textContent=provider.value==='grok'?'啟動 Grok 語音':'啟動 OpenAI 語音';
  }
  function message() {
    return select.value
      ? '已切換至 '+(provider.value==='grok'?'B 組 Grok':'A 組 OpenAI')+' '+voiceLabel(provider.value,select.value)+(readGroup(provider.value,select.value)==='pending'?'（未分類）':'')+'，原連線已結束，請按啟動。'
      : '此聲線尚無已分類聲音，原連線已結束。請開啟「試聽與分類」。';
  }
  // Compatibility for existing provider lifecycle guard. Initial category stays female.
  select.refresh=()=>{
    const saved=read('chaoxi-voice-'+provider.value);
    const candidate=isVoice(provider.value,saved)?saved:DEFAULT_VOICE[provider.value];
    const group=readGroup(provider.value,candidate);
    if(group!=='pending')category.value=group;
    render(candidate);
    // The hidden legacy provider control is changed only by the host lifecycle.
    confirmedProvider=provider.value;confirmedVoice=select.value;
    requiresPreview=false;
  };
  category.addEventListener('change',()=>{render(select.value);updatePreviewRequirement();stop(requiresPreview?'請先預聽 '+voiceLabel(provider.value,select.value)+'，再按「確認選用」。':message());});
  select.addEventListener('change',()=>{
    const choice=entries.find(e=>e.voice===select.value);if(!choice)return;
    provider.value=choice.provider;
    updatePreviewRequirement();
    if(!preview||choice.provider!=='openai')try{storage?.setItem('chaoxi-voice-'+provider.value,select.value)}catch{}
    review.value=choice.voice;reviewState();
    if(preview&&choice.provider==='openai'&&(!select.isConfirmed?.())){settings.open=true;stop('請先預聽 '+voiceLabel(choice.provider,choice.voice)+'，再按「確認選用」。');}
    else stop(message());
  });
  review.addEventListener('change',reviewState);
  previewButton.addEventListener('click',async()=>{
    const item=all.find(e=>e.voice===review.value);if(!item||item.provider!=='openai'||!preview)return;
    previewButton.disabled=true;current.textContent='正在準備 '+voiceLabel(item.provider,item.voice)+' 試聽…';
    try{
      const sound=await preview(item.voice);
      if(review.value!==item.voice)return;
      clearPreview();previewUrl=URL.createObjectURL(sound);previewAudio.src=previewUrl;previewAudio.hidden=false;
      current.textContent='正在預聽 '+voiceLabel(item.provider,item.voice)+'；聽完後可確認選用。';
      try{await previewAudio.play();}catch{current.textContent='請按播放器預聽，聽完後可確認選用。';}
    }catch(error){current.textContent=error?.message||'預聽失敗，請稍後再試。';}
    finally{previewButton.disabled=false;}
  });
  previewAudio.addEventListener('ended',()=>{
    const item=all.find(e=>e.voice===review.value);
    if(item?.provider==='openai'&&previewUrl){previewedVoice=item.voice;useVoice.disabled=false;current.textContent=voiceLabel(item.provider,item.voice)+' 已預聽，請按「確認選用」。';}
  });
  useVoice.addEventListener('click',()=>{
    const item=all.find(e=>e.voice===review.value);if(!item)return;
    if(item.provider==='openai'&&preview&&previewedVoice!==item.voice){current.textContent='請先完整預聽，再確認選用。';return;}
    const group=readGroup(item.provider,item.voice);
    if(group!=='pending')category.value=group;
    render(item.voice);
    try{storage?.setItem('chaoxi-voice-'+item.provider,item.voice)}catch{}
    confirmedProvider=item.provider;confirmedVoice=item.voice;
    requiresPreview=false;
    stop(message());
  });
  classification.addEventListener('change',()=>{
    const item=all.find(e=>e.voice===review.value);if(!item)return;
    const oldVoice=select.value,oldProvider=provider.value;
    try {
      if(!storage)throw Error('Storage unavailable');
      storage.setItem(key(item.provider,item.voice),voiceGroup(classification.value));
      renderReview(item.voice);render(oldVoice);
      if(oldVoice!==select.value||oldProvider!==provider.value){updatePreviewRequirement();stop(message());}
      current.textContent=voiceLabel(item.provider,item.voice)+' · 已保存個人聽感';
    } catch {reviewState();current.textContent='無法保存本機分類。';}
  });
  const saved=read('chaoxi-voice-'+provider.value);
  render(saved);renderReview(select.value);
  confirmedProvider=provider.value;confirmedVoice=select.value;
  select.isConfirmed=()=>!requiresPreview;
  return select;
}
