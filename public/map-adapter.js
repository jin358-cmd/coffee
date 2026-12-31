/* OpenFreeMap + OpenStreetMap / Overpass prototype adapter.
 * No requests or coordinates until explicit location approval in map-tab.js.
 * Public Overpass is best-effort, not a production restaurant directory/SLA.
 */
(() => {
  'use strict';
  const root=new URL('.',document.currentScript.src);
  const foodIcons=new Map([
    ['咖啡廳','coffee'],['咖啡廳首頁','coffee'],['甜點店','dessert'],['飲品店','drinks'],['調酒吧','cocktail'],
  ]);
  let libraryPromise;
  function library() {
    if(window.maplibregl)return Promise.resolve(window.maplibregl);
    if(libraryPromise)return libraryPromise;
    libraryPromise=new Promise((resolve,reject)=>{
      const css=document.createElement('link'); css.rel='stylesheet'; css.href=new URL('maplibre-gl-5.6.1.css',root);document.head.append(css);
      const js=document.createElement('script');js.src=new URL('maplibre-gl-5.6.1.js',root);js.onload=()=>resolve(window.maplibregl);js.onerror=()=>{libraryPromise=null;reject(new Error('地圖元件載入失敗'));};document.head.append(js);
    });return libraryPromise;
  }
  // Recolor the basemap. Keep sources, geometry, zoom/filter expressions,
  // label layout, sprite/icon paint, glyphs and DOM shop markers untouched.
  function applyStreetPalette(style) {
    for(const layer of style.layers||[]) {
      const key=(String(layer.id||'')+' '+String(layer['source-layer']||'')).toLowerCase();
      const water=/water|ocean|river|lake/.test(key),road=/road|transportation|highway|street|bridge|tunnel/.test(key),building=/building/.test(key);
      const arterial=road&&/motorway|trunk|primary|secondary|tertiary/.test(key);
      const casing=/casing|outline/.test(key);
      const colors={
        'background-color':'#f8f6f3',
        'fill-color':water?'#d9dcdf':building?'#e3e0db':'#efedea',
        'fill-outline-color':water?'#c3c8cd':'#c9c5bf',
        'fill-extrusion-color':'#e3e0db',
        'line-color':water?'#c3c8cd':arterial?(casing?'#d59b70':'#f5c99e'):road?(casing?'#c9c5bf':'#ffffff'):'#b7b2ac',
        'text-color':'#413a33',
        'text-halo-color':'#ffffff'
      };
      const paint=layer.paint;
      if(!paint)continue;
      if(layer.type==='raster')paint['raster-saturation']=-1;
      for(const [property,color] of Object.entries(colors))if(Object.prototype.hasOwnProperty.call(paint,property))paint[property]=color;
    }
    return style;
  }
  const adapter={
    verified:true,streetsOnly:true,
    providerName:'OpenFreeMap 街道地圖與 OpenStreetMap 餐廳資料',
    recipients:'OpenFreeMap（tiles.openfreemap.org，地圖圖磚會透露附近範圍）與 Overpass（overpass-api.de，搜尋時傳送座標）',
    async mount(container,{center,signal,example=false,onInteract,showRadius=true,compact=false}) {
      if(!center || !Number.isFinite(center.latitude) || !Number.isFinite(center.longitude) || Math.abs(center.latitude)>90 || Math.abs(center.longitude)>180)throw new Error('需要有效授權定位');
      // Reveal measurable map container before MapLibre measures it.
      if(!compact)container.style.minHeight='300px';
      container.style.display='block';
      const lib=await library();
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      const response=await fetch(new URL('map-streets-style.json',root),{signal});if(!response.ok)throw new Error('Map style unavailable');
      const style=await response.json();
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      // Defense in depth: all symbol layers except street-name/shield layers removed.
      style.layers=style.layers.filter(layer=>layer['source-layer']!=='poi' && (layer.type!=='symbol'||layer['source-layer']==='transportation_name'));
      applyStreetPalette(style);
      // Remove orphaned canvas left by a previous failed constructor before retry.
      container.replaceChildren?.();
      let instance;
      try{instance=new lib.Map({container,style,center:[center.longitude,center.latitude],zoom:16,attributionControl:false});instance.addControl(new lib.AttributionControl({compact:true}), 'bottom-left')}catch(error){instance?.remove?.();container.replaceChildren?.();throw new Error('地圖繪圖初始化失敗：'+String(error?.message||'WebGL unavailable').slice(0,140))}


      let markers=[],markerElements=[],selectedId=null;
      let navigationMarkers=[];
      const setSelected=id=>{selectedId=id;markerElements.forEach(({id:markerId,element})=>element.setAttribute('aria-pressed',String(markerId===id)));};
      const cameraDuration=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:320;
      if(typeof onInteract==='function')instance.on?.('dragstart',onInteract);
      function setRadius(radius){
        const points=[],R=6371000,lat=center.latitude*Math.PI/180,lon=center.longitude*Math.PI/180,d=radius/R;
        for(let i=0;i<=96;i++){const bearing=2*Math.PI*i/96,phi=Math.asin(Math.sin(lat)*Math.cos(d)+Math.cos(lat)*Math.sin(d)*Math.cos(bearing)),lambda=lon+Math.atan2(Math.sin(bearing)*Math.sin(d)*Math.cos(lat),Math.cos(d)-Math.sin(lat)*Math.sin(phi));points.push([lambda*180/Math.PI,phi*180/Math.PI]);}
        const data={type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:[points]}};
        if(instance.getSource("cq-search-range"))instance.getSource("cq-search-range").setData(data);
        else{instance.addSource("cq-search-range",{type:"geojson",data});instance.addLayer({id:"cq-range-fill",type:"fill",source:"cq-search-range",paint:{"fill-color":"#bd563b","fill-opacity":.055}});instance.addLayer({id:"cq-range-line",type:"line",source:"cq-search-range",paint:{"line-color":"#bd563b","line-width":1.5,"line-opacity":.65,"line-dasharray":[3,3]}});}
      }
      try {
        await new Promise((resolve,reject)=>{
          let settled=false;
          const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);error?reject(error):resolve();};
          const abort=()=>finish(new DOMException('Aborted','AbortError'));
          const timer=setTimeout(()=>finish(new Error('地圖服務逾時')),18000);
          signal?.addEventListener('abort',abort,{once:true});
          if(signal?.aborted){abort();return;}
          instance.once('load',()=>finish());instance.once('error',event=>finish(new Error('地圖來源載入失敗：'+String(event?.error?.message||'來源回應無法使用').slice(0,160))));
        });
      } catch(error) {instance.remove();throw error;}
      const locationElement=document.createElement('div');locationElement.className='cq-current-location';locationElement.setAttribute('role','img');locationElement.setAttribute('aria-label',example?'測試區中心，非目前位置':'目前授權定位位置');
      const locationDot=document.createElement('span');locationDot.className='cq-location-dot';locationElement.append(locationDot);
      const locationMarker=new lib.Marker({element:locationElement,anchor:'center'}).setLngLat([center.longitude,center.latitude]).addTo(instance);
      if(!example&&showRadius)setRadius(500);
      if(example)locationElement.hidden=true;
      return {
        setSelected,
        captureCamera(){return {center:instance.getCenter(),zoom:instance.getZoom(),bearing:instance.getBearing(),pitch:instance.getPitch(),padding:instance.getPadding()};},
        centerShop(record,{y=0}={}){
          const offset=markerElements.find(marker=>marker.id===record.id)?.offset??[0,0];
          instance.easeTo({center:[record.longitude,record.latitude],offset:[-offset[0],y],duration:cameraDuration()});
        },
        restoreCamera(camera){instance.easeTo({...camera,duration:cameraDuration()});},
        setRadius:example?()=>{}:setRadius,
        resize(){instance.resize();},
        setNavigation({points=[],coordinates=[],fit=true,padding=30}){
          const data={type:'FeatureCollection',features:coordinates.length>1?
            [{type:'Feature',properties:{},geometry:{type:'LineString',coordinates}}]:[]};
          const source=instance.getSource('cq-navigation-route');
          if(source)source.setData(data);
          else{
            instance.addSource('cq-navigation-route',{type:'geojson',data});
            for(const [id,color,width] of [['outline','#fffdf6',8],['line','#216349',5]]){
              instance.addLayer({id:'cq-navigation-'+id,type:'line',source:'cq-navigation-route',
                layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':color,'line-width':width}});
            }
          }
          navigationMarkers.forEach(marker=>marker.remove());
          const bounds=new lib.LngLatBounds();
          for(const coordinate of coordinates)bounds.extend(coordinate);
          navigationMarkers=points.map(({longitude,latitude,label,kind})=>{
            const pin=document.createElement('span');
            pin.className='cq-navigation-pin';
            pin.dataset.kind=kind;
            pin.title=label;
            pin.setAttribute('role','img');
            pin.setAttribute('aria-label',label);
            pin.textContent=kind==='courier'?'送':kind==='end'?'店':'起';
            const point=[longitude,latitude];
            bounds.extend(point);
            return new lib.Marker({element:pin}).setLngLat(point).addTo(instance);
          });
          if(fit&&!bounds.isEmpty())instance.fitBounds(bounds,{padding,maxZoom:16,duration:0});
        },
        fitMarkers(records){const bounds=new lib.LngLatBounds([center.longitude,center.latitude],[center.longitude,center.latitude]);for(const record of records)bounds.extend([record.longitude,record.latitude]);instance.fitBounds(bounds,{padding:48,maxZoom:15,duration:0});},
        setMarkers(records,onSelect) {
          markers.forEach(marker=>marker.remove());markers=[];markerElements=[];
          const locationKey=record=>`${record.longitude},${record.latitude}`;
          const locations=new Map();
          for(const record of records){
            const key=locationKey(record);
            if(!locations.has(key))locations.set(key,[]);
            locations.get(key).push(record);
          }
          records.forEach(record=>{
            const el=document.createElement('button');el.type='button';el.className='cq-map-marker';el.classList.toggle('cq-map-marker-home',!!record.home);
            el.setAttribute('aria-label',`${record.label} 號 ${record.name}，${record.home?'開啟店家畫面':'查看店家小卡'}`);
            el.title=record.name;
            if(record.liveStore||record.couponStoreId)el.dataset.liveStore=record.liveStore||record.couponStoreId;
            if(record.couponStoreId)el.dataset.couponStore=record.couponStoreId;
            const badge=document.createElement('span');
            badge.className='cq-map-marker-badge';
            badge.dataset.foodIcon=foodIcons.get(record.type)||'dinein';
            const icon=document.createElement('img');
            if(record.home){
              badge.className+=' cq-map-store-logo';
              icon.src=new URL('icons/icon-192.png',root).href;
            }else icon.src=new URL('icons/cafe/'+badge.dataset.foodIcon+'.svg',root).href;
            icon.alt='';
            badge.append(icon);
            el.append(badge);
            const group=locations.get(locationKey(record));
            // Keep coincident storefronts clickable without altering their coordinates.
            const offset=[42*(group.indexOf(record)-(group.length-1)/2),0];
            markerElements.push({id:record.id,element:el,offset});
            if(onSelect)el.addEventListener('click',event=>{event.stopPropagation();onSelect(record,el);});
            markers.push(new lib.Marker({element:el,offset}).setLngLat([record.longitude,record.latitude]).addTo(instance));
          });
          setSelected(selectedId);
        },
        destroy(){locationMarker.remove();markers.forEach(marker=>marker.remove());navigationMarkers.forEach(marker=>marker.remove());instance.remove();container.style.minHeight='';}
      };
    },
    async search({query,center,radiusMeters,signal}) {
      const controller=new AbortController();const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();
      const timeout=setTimeout(abort,20000);
      // Query user-supplied text locally instead of interpolating it into Overpass QL.
      const q=`[out:json][timeout:15];nwr["amenity"="restaurant"](around:${Math.min(2000,Math.max(1,radiusMeters))},${center.latitude},${center.longitude});out center tags;`;
      try {
        const response=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:new URLSearchParams({data:q}),signal:controller.signal,credentials:'omit'});
        if(!response.ok)throw new Error('公開 Overpass 服務忙碌或無法使用');
        const data=await response.json();if(data.remark || !Array.isArray(data.elements))throw new Error('Overpass 未完成查詢');
        const normalized=query.toLocaleLowerCase();const generic=['餐廳','餐厅','restaurant','restaurants'].includes(normalized);
        const records=data.elements.filter(item=>item.tags?.amenity==='restaurant' && (item.tags['name:zh']||item.tags.name) && (generic || Object.entries(item.tags).filter(([key])=>key==='name'||key.startsWith('name:')||key==='cuisine').some(([,value])=>String(value).toLocaleLowerCase().includes(normalized))));
        // Collapse duplicate mapped nodes/ways with same name at near-identical coords.
        const seen=new Set();return records.map(item=>({id:`${item.type}/${item.id}`,name:item.tags['name:zh']||item.tags.name,latitude:item.lat??item.center?.lat,longitude:item.lon??item.center?.lon,sourceUrl:`https://www.openstreetmap.org/${item.type}/${item.id}`,website:item.tags.website||item.tags['contact:website']||null,menuUrl:item.tags['website:menu']||item.tags['contact:menu']||null,phone:item.tags.phone||item.tags['contact:phone']||null,address:item.tags['addr:full']||[item.tags['addr:city'],item.tags['addr:district'],item.tags['addr:street'],item.tags['addr:housenumber']].filter(Boolean).join('')||null,openingHours:item.tags.opening_hours||null,rating:null,price:null,verified:true,isRestaurant:true,matchesQuery:true})).filter(item=>{const key=`${item.name}|${Number(item.latitude).toFixed(4)}|${Number(item.longitude).toFixed(4)}`;if(seen.has(key))return false;seen.add(key);return true;});
      } finally {clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
    }
  };
  window.CoffeeStreetMap=Object.freeze(adapter);
  window.ChaoqiMap?.configure(adapter);
})();
