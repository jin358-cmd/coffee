import { buildMenuContext } from './test-menu-context.mjs';
import { createGrokSession, createVoiceOutput } from './grok-browser.mjs';

const panel = document.querySelector('#voice-a-test');
const start = panel.querySelector('button');
const provider = panel.querySelector('select');
provider.addEventListener('change', () => stop('已切換語音助理，請按啟動。'));
const token = panel.querySelector('input');
const status = panel.querySelector('[role=status]');
const audio = panel.querySelector('audio');
let connection;
let microphone;
let request;
let outputContext;
let output;
// One control and one gain policy for both A/B providers. Never store credentials.
const volumeLabel = document.createElement('label');
volumeLabel.textContent = '語音音量 ';
const volume = document.createElement('input');
volume.type = 'range';
volume.min = '0'; volume.max = '3'; volume.step = '0.1'; volume.value = '3';
volume.setAttribute('aria-label', '語音播放音量');
const volumeValue = document.createElement('output');
volumeValue.textContent = '300%';
volumeLabel.append(volume, volumeValue);
audio.before(volumeLabel);
volume.addEventListener('input', () => {
  volumeValue.textContent = Math.round(Number(volume.value) * 100) + '%';
  output?.setGain(Number(volume.value));
  connection?.setOutputGain?.(Number(volume.value));
});

function stop(message = '語音已結束。') {
  request?.abort();
  connection?.close();
  microphone?.getTracks().forEach(track => track.stop());
  connection = microphone = request = undefined;
  audio.pause();
  audio.srcObject = null;
  if (outputContext?.state === 'running') void outputContext.suspend().catch(() => {});
  start.textContent = provider.value === 'grok' ? '啟動 Grok 語音' : '啟動 OpenAI 語音';
  status.textContent = message;
}

start.addEventListener('click', async () => {
  if (request) return stop();
  if (!token.value.trim()) {
    status.textContent = '請輸入測試通行碼。';
    token.focus();
    return;
  }
  const controller = new AbortController();
  request = controller;
  start.textContent = '結束語音';
  status.textContent = '正在連線…';
  try {
    if (provider.value !== 'grok') {
      if (!outputContext) {
        outputContext = new AudioContext();
        output = createVoiceOutput(outputContext, Number(volume.value));
        outputContext.createMediaElementSource(audio).connect(output.input);
      }
      await outputContext.resume();
      if (controller.signal.aborted) return;
      audio.volume = 1;
      audio.muted = false;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (controller.signal.aborted) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    microphone = stream;
    if (provider.value === 'grok') {
      connection = createGrokSession({
        token: token.value.trim(), stream, signal: controller.signal,
        outputGain: Number(volume.value),
        status: message => { if (request === controller) status.textContent = message; },
        failed: message => { if (request === controller) stop(message); },
      });
      return;
    }
    const peer = new RTCPeerConnection();
    connection = peer;
    peer.ontrack = ({ streams }) => {
      audio.srcObject = streams[0];
      audio.play().catch(() => {
        if (request === controller) status.textContent = '請按音訊播放器啟用聲音。';
      });
    };
    peer.onconnectionstatechange = () => {
      if (request === controller && peer.connectionState === 'failed') stop('語音連線中斷。');
    };
    stream.getTracks().forEach(track => peer.addTrack(track, stream));
    const events = peer.createDataChannel('oai-events');
    events.addEventListener('open', () => {
      if (request !== controller) return;
      status.textContent = '已連線，可以說話。';
      events.send(JSON.stringify({
        type: 'conversation.item.create',
        item: { type: 'message', role: 'user', content: [{
          type: 'input_text',
          text: '這是測試站菜單資料，價格單位為新台幣。空白價格表示尚未設定。沒有銷量或活動資料時請如實說明。' + buildMenuContext(),
        }] },
      }));
    });
    events.addEventListener('message', event => {
      if (request === controller && JSON.parse(event.data).type === 'error') {
        status.textContent = '語音服務回報錯誤。';
      }
    });
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    const response = await fetch('/api/voice-openai', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Authorization: 'Bearer ' + token.value.trim() },
      body: offer.sdp,
      signal: controller.signal,
    });
    const answer = await response.text();
    if (!response.ok) {
      throw new Error(response.status === 401 ? '測試通行碼無效。'
        : response.status === 503 ? 'A 組測試服務尚未設定。' : '無法建立 OpenAI 語音連線。');
    }
    if (request === controller) await peer.setRemoteDescription({ type: 'answer', sdp: answer });
  } catch (error) {
    if (request === controller) stop(error.name === 'NotAllowedError' ? '請允許網站使用麥克風。' : error.message);
  }
});
window.addEventListener('pagehide', () => stop());

