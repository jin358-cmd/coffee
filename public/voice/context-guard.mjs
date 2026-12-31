export function installVoiceContextGuard({target,preferences,isActive,stop}) {
  const signature=()=>{const p=preferences();return JSON.stringify([p.branch,p.region,[...new Set(p.enabled)].sort()]);};
  let current=signature();
  const changed=()=>{
    const next=signature();if(next===current)return;current=next;
    if(isActive())stop('分類或分店設定已變更，語音已停止；請重新啟動以套用新權限。');
  };
  const menuChanged=()=>{if(isActive())stop('餐點測試說明已更新，語音已停止；請重新啟動以讀取新內容。');};
  target.addEventListener('chaoxi-menu-context-change',menuChanged);
  target.addEventListener('chaoxi-layer-change',changed);
  return ()=>{target.removeEventListener('chaoxi-layer-change',changed);target.removeEventListener('chaoxi-menu-context-change',menuChanged);};
}
