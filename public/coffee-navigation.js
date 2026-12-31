(() => {
  'use strict';
  const valid=point=>Number.isFinite(point?.latitude)&&Math.abs(point.latitude)<=90&&
    Number.isFinite(point?.longitude)&&Math.abs(point.longitude)<=180;
  const pointFromPosition=({coords})=>({latitude:coords.latitude,longitude:coords.longitude});
  const endpoint=(point,kind,label)=>({...point,kind,label});
  const demoStart={latitude:23.013,longitude:120.186};
  const shopPoint={latitude:23.012010031491034,longitude:120.18650587140326};
  // Street route from the demonstration origin to the configured shop entrance.
  const shopDemoRoute={distance:219.6,duration:41.7,coordinates:[
    [120.185948,23.012978],[120.186002,23.012866],[120.185639,23.012772],
    [120.185898,23.011898],[120.186524,23.012057],
  ]};
  const distanceText=meters=>meters>=1000?(meters/1000).toFixed(1)+' 公里':Math.round(meters)+' 公尺';
  const locationMessage=error=>error?.code===1?'未取得定位權限，請在手機設定允許定位。':'暫時無法取得位置，請稍後再試。';
  const providers=[
    'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
    'https://router.project-osrm.org/route/v1/driving/',
  ];
  async function drivingRoute(start,end,signal){
    if(!valid(start)||!valid(end))throw Error('起點或終點座標無效。');
    const points=[start,end].map(({longitude,latitude})=>longitude.toFixed(6)+','+latitude.toFixed(6)).join(';');
    for(const provider of providers){
      if(signal.aborted)break;
      const attempt=new AbortController();
      const abort=()=>attempt.abort();
      signal.addEventListener('abort',abort,{once:true});
      const timeout=setTimeout(abort,4000);
      try{
        const res=await fetch(provider+points+'?overview=simplified&geometries=geojson&radiuses=250;250',{
          signal:attempt.signal,credentials:'omit',referrerPolicy:'no-referrer',
        });
        if(!res.ok)continue;
        const route=(await res.json()).routes?.[0], coordinates=route?.geometry?.coordinates;
        if(route?.geometry?.type==='LineString'&&Array.isArray(coordinates)&&coordinates.length>1&&coordinates.length<=6000&&
          coordinates.every(point=>Array.isArray(point)&&point.length===2&&valid({longitude:point[0],latitude:point[1]}))&&
          Number.isFinite(route.distance)&&route.distance>=0&&Number.isFinite(route.duration)&&route.duration>=0){
          return {coordinates,distance:route.distance,duration:route.duration};
        }
      }catch{if(signal.aborted)break;}
      finally{clearTimeout(timeout);signal.removeEventListener('abort',abort);}
    }
    throw Error('暫時查不到可用的行車路線。');
  }

  function miniMap(host,center){
    const controller=new AbortController();
    const dialog=host.closest('dialog');
    const scope=dialog||host.parentElement;
    const canvas=host.querySelector('.coffee-mini-map-canvas');
    let map,watch;
    const active=()=>!controller.signal.aborted&&host.isConnected&&(!dialog||dialog.open);
    const observer=new MutationObserver(()=>{if(!active())dispose();});
    observer.observe(scope,{childList:true,subtree:true});
    dialog?.addEventListener('close',dispose);
    function stop(){
      if(watch!==undefined)navigator.geolocation.clearWatch(watch);
      watch=undefined;
    }
    function dispose(){
      observer.disconnect();
      dialog?.removeEventListener('close',dispose);
      controller.abort();
      stop();
      map?.destroy();
      map=undefined;
    }
    const ready=window.CoffeeStreetMap.mount(canvas,{center,signal:controller.signal,example:true,showRadius:false,compact:true})
      .then(instance=>{
        if(!active()){instance.destroy();return null;}
        map=instance;
        return instance;
      }).catch(()=>{
        if(active()){
          canvas.hidden=true;
          host.querySelector('[data-mini-map-status]').textContent='街道地圖暫時無法載入。';
        }
        return null;
      });
    function track(callback,error){
      stop();
      watch=navigator.geolocation.watchPosition(callback,error,{enableHighAccuracy:true,maximumAge:5000,timeout:12000});
    }
    return {active,ready,dispose,stop,track,signal:controller.signal};
  }

  function shop(host,item,map){
    if(!valid(item))return ()=>{};
    const finish=endpoint(item,'end',item.name);
    const status=host.querySelector('[data-mini-map-status]');
    const locate=host.querySelector('[data-mini-map-locate]');
    const sample=host.querySelector('[data-mini-map-sample]');
    const follow=host.querySelector('[data-shop-follow]');
    const demoRoute=finish.latitude===shopPoint.latitude&&finish.longitude===shopPoint.longitude?shopDemoRoute:null;
    let request,locationTimeout,shownRoute,watch;
    const draw=(points,coordinates)=>map.setNavigation({points,coordinates,
      padding:{top:host.getBoundingClientRect().bottom-host.closest('dialog').getBoundingClientRect().top+22,
        bottom:40,left:28,right:28}});
    locate.disabled=sample.disabled=false;
    follow.hidden=true;
    follow.textContent='開始導航';
    const setStatus=message=>{
      status.textContent=message+(shownRoute?.demo&&message?' · 地圖顯示示範路線':'');
    };
    function showRoute(start,data,demo){
      shownRoute={demo,line:data.coordinates};
      follow.hidden=demo;
      status.textContent=(demo?'示範路線':'行車路線')+' · '+distanceText(data.distance)+
        ' · 約 '+Math.max(1,Math.ceil(data.duration/60))+' 分鐘';
      draw([endpoint(start,'start',demo?'示範起點':'目前位置'),finish],data.coordinates);
    }
    function cancelRequest(){
      clearTimeout(locationTimeout);
      request?.abort();
      request=undefined;
      locate.disabled=false;
    }
    async function route(start,demo,current){
      if(request!==current)return;
      setStatus('查詢行車路線…');
      try{
        const data=await drivingRoute(start,finish,current.signal);
        if(request===current)showRoute(start,data,demo);
      }catch(error){
        if(request===current)setStatus(error.message);
      }finally{
        if(request===current)cancelRequest();
      }
    }
    function stopFollowing(){
      if(watch!==undefined)navigator.geolocation.clearWatch(watch);
      watch=undefined;
      follow.textContent='開始導航';
    }
    follow.onclick=()=>{
      if(watch!==undefined){
        stopFollowing();
        status.textContent='已停止導航。';
        return;
      }
      follow.textContent='停止導航';
      status.textContent='正在等待定位更新…';
      watch=navigator.geolocation.watchPosition(position=>{
        if(watch===undefined)return;
        const here=endpoint(pointFromPosition(position),'start','目前位置');
        map.setNavigation({points:[here,finish],coordinates:shownRoute.line,fit:false});
        map.centerShop(here);
        if(status.textContent!=='導航中 · 地圖會跟隨目前位置。'){
          status.textContent='導航中 · 地圖會跟隨目前位置。';
        }
      },error=>{
        if(watch===undefined)return;
        if(error.code===1){
          stopFollowing();
          status.textContent=locationMessage(error);
        }else{
          status.textContent='目前定位不穩定，等待新的位置回報。';
        }
      },{enableHighAccuracy:true,maximumAge:5000,timeout:12000});
    };
    function beginRequest(){
      cancelRequest();
      stopFollowing();
      follow.hidden=true;
      if(!shownRoute?.demo){shownRoute=undefined;draw([finish]);}
      request=new AbortController();
      return request;
    }
    function sampleRoute(){
      const current=beginRequest();
      if(demoRoute){showRoute(demoStart,demoRoute,true);cancelRequest();}
      else void route(demoStart,true,current);
    }
    sample.onclick=sampleRoute;
    locate.onclick=()=>{
      if(!navigator.geolocation){setStatus('此裝置無法使用定位。');return;}
      const current=beginRequest();
      locate.disabled=true;
      setStatus('正在取得目前位置…');
      const failed=error=>{
        if(request!==current)return;
        cancelRequest();
        setStatus(locationMessage(error));
      };
      // The browser's GPS timeout does not cover time spent waiting for a permission prompt.
      locationTimeout=setTimeout(()=>failed(),10000);
      navigator.geolocation.getCurrentPosition(position=>{
        if(request!==current)return;
        clearTimeout(locationTimeout);
        void route(pointFromPosition(position),false,current);
      },failed,{enableHighAccuracy:true,timeout:9000,maximumAge:10000});
    };
    sampleRoute();
    return ()=>{
      cancelRequest();
      stopFollowing();
      locate.onclick=sample.onclick=follow.onclick=null;
      map.setNavigation({fit:false});
    };
  }

  function courier(host){
    const status=host.querySelector('[data-mini-map-status]');
    const locate=host.querySelector('[data-mini-map-locate]');
    const finish=endpoint(shopPoint,'end','店家');
    const map=miniMap(host,finish);
    let tracking=false,revision=0;
    void map.ready.then(streetMap=>{
      if(map.active()&&streetMap)streetMap.setNavigation({points:[finish]});
    });
    function stop(){
      tracking=false;
      revision++;
      map.stop();
      locate.textContent='定位此手機';
    }
    locate.onclick=()=>{
      if(tracking){stop();status.textContent='已停止定位，地圖保留最後一筆位置。';return;}
      if(!navigator.geolocation){status.textContent='此裝置無法使用定位。';return;}
      const run=++revision;
      tracking=true;
      let first=true;
      locate.textContent='停止定位';
      status.textContent='等待此手機的定位…';
      map.track(async position=>{
        const streetMap=await map.ready;
        if(!map.active()||run!==revision)return;
        const current=endpoint(pointFromPosition(position),'courier','此手機即時位置');
        streetMap?.setNavigation({points:[current],fit:first});
        first=false;
        status.textContent='此手機位置更新於 '+new Date(position.timestamp).toLocaleTimeString('zh-TW')+
          (streetMap?'':'。街道地圖暫時無法載入。');
      },error=>{
        if(!map.active()||run!==revision)return;
        stop();
        status.textContent=locationMessage(error);
      });
    };
    return map.dispose;
  }
  window.CoffeeNavigation=Object.freeze({shop,courier});
})();
