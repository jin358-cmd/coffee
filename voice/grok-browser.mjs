import { buildMenuContext } from './test-menu-context.mjs';
import { restaurantInstructions } from './restaurant-dialog.mjs';

// Playback gain only: never amplify microphone input or change provider settings.
export function createVoiceOutput(context, initialGain = 3) {
  const gain = context.createGain();
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -6;
  compressor.knee.value = 12;
  compressor.ratio.value = 8;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.15;
  gain.connect(compressor);
  compressor.connect(context.destination);
  function setGain(value) {
    const parsed = Number(value);
    const safe = Number.isFinite(parsed) ? Math.max(0, Math.min(3, parsed)) : 1;
    gain.gain.setTargetAtTime(safe, context.currentTime, 0.02);
  }
  setGain(initialGain);
  return { input: gain, setGain };
}

export function createGrokSession({ token, stream, signal, status, failed, outputGain = 3 }) {
  const context = new AudioContext({sampleRate:24000});
  const rate = context.sampleRate;
  const output = createVoiceOutput(context, outputGain);
  let socket;
  let ready = false;
  let next = 0;
  const playing = new Set();
  function clearPlayback() {
    for (const source of playing) source.stop();
    playing.clear();
    next = 0;
  }
  function close() {
    socket?.close();
    clearPlayback();
    if(context.state !== 'closed') void context.close().catch(()=>{});
  }
  signal.addEventListener('abort',close,{once:true});
  void connect().catch(error => { if (!signal.aborted) failed(error.message); });
  async function connect() {
    await context.resume();
    const result = await fetch('/api/voice-grok', {
      method:'POST',headers:{Authorization:'Bearer '+token},signal
    });
    if(!result.ok) throw new Error(result.status===503?'B 組測試服務尚未設定。':'無法建立 Grok 語音連線。');
    const {value} = await result.json();
    if(signal.aborted) return;
    socket = new WebSocket('wss://api.x.ai/v1/realtime?model=grok-voice-latest',['xai-client-secret.'+value]);
    const send = event => socket.send(JSON.stringify(event));
    socket.onopen = () => {
      const format = {type:'audio/pcm',rate};
      send({type:'session.update',session:{
        voice:'eve',turn_detection:{type:'server_vad'},
        audio:{input:{format},output:{format}},
        instructions:restaurantInstructions+'\n目前只支援語音回答。網站開頁與加購尚未接通。價格為新台幣。沒有活動或銷量時據實說明。菜單：'+buildMenuContext()
      }});
    };
    socket.onclose = () => { if(!signal.aborted) failed('Grok 語音連線中斷。'); };
    socket.onmessage = ({data}) => {
      if(signal.aborted) return;
      const event = JSON.parse(data);
      if(event.type==='error') return failed('Grok 語音服務回報錯誤。');
      if(event.type==='session.updated') {
        ready = true;
        status('已連線，可以說話。');
      }
      if(event.type==='input_audio_buffer.speech_started') clearPlayback();
      if(event.type!=='response.output_audio.delta'||!event.delta) return;
      const bytes = Uint8Array.from(atob(event.delta), char=>char.charCodeAt(0));
      if(bytes.length<2) return;
      const pcm = new DataView(bytes.buffer);
      const buffer = context.createBuffer(1,Math.floor(bytes.length/2),rate);
      const samples = buffer.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=pcm.getInt16(i*2,true)/32768;
      const source=context.createBufferSource();
      source.buffer=buffer;
      source.connect(output.input);
      source.onended=()=>playing.delete(source);
      playing.add(source);
      next=Math.max(next,context.currentTime);
      source.start(next);
      next+=buffer.duration;
    };
    const mic=context.createMediaStreamSource(stream);
    const processor=context.createScriptProcessor(1024,1,1);
    processor.onaudioprocess=event=>{
      if(!ready||socket.readyState!==WebSocket.OPEN||socket.bufferedAmount>262144) return;
      const input=event.inputBuffer.getChannelData(0);
      const bytes=new Uint8Array(input.length*2);
      const pcm=new DataView(bytes.buffer);
      for(let i=0;i<input.length;i++) {
        const sample=Math.max(-1,Math.min(1,input[i]));
        pcm.setInt16(i*2,sample*(sample<0?32768:32767),true);
      }
      send({type:'input_audio_buffer.append',audio:btoa(String.fromCharCode(...bytes))});
    };
    mic.connect(processor);
    processor.connect(context.destination);
  }
  return {close, setOutputGain: output.setGain};
}
