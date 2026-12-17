(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const stage = $('stage'), draw = window.createAstra(stage);
  const now=()=>performance.now(), rad=Math.PI/180, clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const wrap = x => Math.atan2(Math.sin(x),Math.cos(x));
  const degrees = n => Math.round(n/rad)+'°';
  const period=6000, tolerance=400, stillLimit=.68, turnLimit=6;
  const points=new Map(), marks=[], history=[];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const zero=()=>({yaw:0,pitch:0,roll:0});
  const view=zero(), spin=zero();
  let mode='explore', zoom=1, hue=0, time=0, energy=0, clutch=null;
  let start=now(), stillStart=null, settled=false, streak=0, lastBeat=0, lastScored=0;
  let msg='', msgUntil=0, lastFrame=now(), maxTouches=0, paused=false, nextPanel=0;
  let enabled=false, permission='Motion is off. Tap Enable motion to use phone sensors.', attempt=0;
  let sample=null, origin=null, angles=zero(), lastOri=-Infinity,lastAcc=-Infinity;
  let accel=null, gravity=null, rate=null, movement=-Infinity, lastImpulse=-Infinity, stablePose=null;
  let changes=0, orientation=screenAngle(), frame={};
  const liveOri=()=>enabled && now()-lastOri<2000;
  const liveAcc=()=>enabled && now()-lastAcc<2000;
  const live=()=>liveOri() || liveAcc();
  function screenAngle(){return screen.orientation?.angle ?? window.orientation ?? 0}
  function feedback(text,ms=1500){msg=text;msgUntil=now()+ms}
  function record(name, data={}){
    history.unshift({at:new Date().toISOString(),mode,name,...data});
    if(history.length>80)history.pop();
    nextPanel=0;
  }
  function resetTest(){start=now();stillStart=null;stablePose=null;settled=false;streak=lastBeat=lastScored=0;msgUntil=0}
  function selectMode(name){
    mode=name;resetTest();stopSpin();
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===name));
  }
  for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>selectMode(button.dataset.mode);
  function stopSpin(){Object.assign(spin,zero())}
  function recenter(){
    release();Object.assign(view,zero());stopSpin();angles=zero();origin=sample;zoom=1;time=0;hue=0;energy=0;
    resetTest();record('Recenter');feedback(liveOri()?'Calibrated':'View centered');
  }
  $('center').onclick=recenter;

  // Relative Z-X′-Y″ device attitude, then screen correction. Work in quaternions
  // before extracting local Y-X-Z angles so upright yaw and pitch stay independent.
  function mul([x,y,z,w],[a,b,c,d]){
    return [w*a+x*d+y*c-z*b,w*b-x*c+y*d+z*a,w*c+x*b-y*a+z*d,w*d-x*a-y*b-z*c];
  }
  function axis(i,v){const q=[0,0,0,Math.cos(v/2)];q[i]=Math.sin(v/2);return q}
  function pose(a,b,c){
    return mul(mul(mul(axis(2,a*rad),axis(0,b*rad)),axis(1,c*rad)),axis(2,-screenAngle()*rad));
  }
  function distance(a,b){
    return 2*Math.acos(clamp(Math.abs(a.reduce((s,v,i)=>s+v*b[i],0)),0,1))/rad;
  }
  function onOrientation(e){
    if(!enabled||document.hidden||![e.beta,e.gamma].every(Number.isFinite))return;
    const t=now(),q=pose(Number.isFinite(e.alpha)?e.alpha:0,e.beta,e.gamma);
    if(!sample || !liveOri()){
      origin=q;angles=zero();movement=t;
      feedback('Motion calibrated');
    }else if(t>lastOri){
      const change=distance(sample,q);
      if(change>Math.max(.22,(t-lastOri)*turnLimit/1000))movement=t;
    }
    sample=q;lastOri=t;
    const [x,y,z,w]=mul([-origin[0],-origin[1],-origin[2],origin[3]],sample);
    angles={
      yaw:Math.atan2(2*(x*z+w*y),1-2*(x*x+y*y)),
      pitch:Math.asin(clamp(2*(w*x-y*z),-1,1)),
      roll:Math.atan2(2*(x*y+w*z),1-2*(x*x+z*z))
    };
    if(clutch){
      const turn=wrap(angles.roll-clutch.roll), tilt=wrap(angles.pitch-clutch.pitch);
      hue=clutch.hue+turn/Math.PI;
      zoom=clamp(clutch.zoom*Math.exp(-tilt),.48,2.4);
      clutch.twist=turn;clutch.tilt=tilt;
    }
  }
  function triple(a){return a&&[a.x,a.y,a.z].every(Number.isFinite)?[a.x,a.y,a.z]:null}
  function onMotion(e){
    if(!enabled||document.hidden)return;
    const t=now(), r=e.rotationRate;
    rate=r&&[r.alpha,r.beta,r.gamma].every(Number.isFinite)?Math.hypot(r.alpha,r.beta,r.gamma):null;
    if(rate>turnLimit)movement=t;
    let linear=triple(e.acceleration);
    const total=triple(e.accelerationIncludingGravity);
    if(!linear&&total){
      // Older phones may only report gravity-inclusive acceleration.
      gravity=gravity?gravity.map((v,i)=>v*.85+total[i]*.15):total;
      linear=total.map((v,i)=>v-gravity[i]);
    }
    if(!linear)return;
    lastAcc=t;accel=Math.hypot(...linear);
    if(accel>stillLimit)movement=t;
    if(paused)return;
    energy=Math.max(energy,clamp(accel/9,0,1));
    if(accel>=3.3 && t-lastImpulse>800){
      lastImpulse=t;
      if(mode!=='stillness')pulse('Impulse',{acceleration:+accel.toFixed(2)});
    }
  }
  function disable(){
    attempt++;enabled=false;
    removeEventListener('deviceorientation',onOrientation);removeEventListener('devicemotion',onMotion);
    release();sample=origin=gravity=rate=accel=null;lastOri=lastAcc=-Infinity;angles=zero();
    $('motion').setAttribute('aria-pressed','false');$('motion').querySelector('span').textContent='Enable motion';
    permission='Motion is off. Touch and keyboard controls are available.';resetTest();
  }
  function request(api){
    if(!api)return Promise.resolve('unavailable');
    if(typeof api.requestPermission!=='function')return Promise.resolve('listening');
    try{return Promise.resolve(api.requestPermission()).catch(()=>'blocked')}catch{return Promise.resolve('blocked')}
  }
  $('motion').onclick=async()=>{
    if(enabled){disable();feedback('Motion off');return}
    if(!window.isSecureContext){
      permission='Motion needs a secure connection. Open this page over HTTPS.';
      feedback('Open over HTTPS for motion',3400);return;
    }
    const id=++attempt;
    // Both Safari permission calls must start synchronously inside the tap.
    const [o,m]=await Promise.all([request(window.DeviceOrientationEvent),request(window.DeviceMotionEvent)]);
    if(id!==attempt)return;
    const ok=s=>s==='listening'||s==='granted';
    permission='Orientation '+o+' · Motion '+m;
    if(!ok(o)&&!ok(m)){
      feedback(o==='unavailable'&&m==='unavailable'?'No sensors · Use touch controls':'Motion blocked · Check site settings',3500);return;
    }
    enabled=true;resetTest();
    if(ok(o))addEventListener('deviceorientation',onOrientation);
    if(ok(m))addEventListener('devicemotion',onMotion);
    $('motion').setAttribute('aria-pressed','true');$('motion').querySelector('span').textContent='Disable motion';
    feedback('Waiting for sensors…',1800);
    setTimeout(()=>{
      if(id===attempt&&!live()){
        const detail=permission;
        disable();permission=detail+'. No samples received. Check site permissions or try a phone.';
        feedback('No signal · Try a phone or drag',3200);
      }
    },3200);
  };
  function onRotate(){
    if(screenAngle()===orientation)return;
    orientation=screenAngle();changes++;sample=null;origin=null;angles=zero();release();resetTest();
    record('Screen rotated',{orientation});feedback('Screen rotated · Recenter if needed',2300);
  }
  screen.orientation?.addEventListener?.('change',onRotate);
  addEventListener('orientationchange',onRotate);
  $('lock').onclick=async()=>{
    const b=$('lock'),locked=b.getAttribute('aria-pressed')==='true';
    try{
      if(locked)screen.orientation.unlock();
      else await screen.orientation.lock(innerWidth>innerHeight?'landscape':'portrait');
      b.setAttribute('aria-pressed',String(!locked));
      b.title=locked?'Lock screen orientation':'Unlock screen orientation';b.setAttribute('aria-label',b.title);
      $('shackle').setAttribute('d','M8 10V7a4 4 0 0 1 8 0'+(locked?'':'V10'));
      feedback(locked?'Screen unlocked':'Screen locked');
    }catch{feedback('Use your phone’s orientation lock',3200)}
  };
  function ring(color){
    if(!reduced.matches)marks.push({t:now(),x:frame.cx,y:frame.cy,color});
    if(marks.length>8)marks.shift();
  }
  function pulse(name,data={}){
    const t=now();
    if(mode==='stillness'){movement=t;return}
    if(mode==='pulse'){
      const beat=Math.round((t-start)/period);
      const delta=Math.round(t-start-beat*period);
      const hit=beat>0 && Math.abs(delta)<=tolerance;
      if(hit&&beat===lastScored)return;
      if(hit)lastScored=beat;
      streak=hit?streak+1:0;
      const text=beat===0?'Wait for the light':(hit?'Hit · ':'')+Math.abs(delta)+' ms '+(delta<0?'early':'late');
      feedback(text);record(name,{...data,beat,deltaMs:delta,hit,streak});
      ring(hit?[90,255,200]:[246,125,186]);
    }else{
      hue+=.17;feedback(name);record(name,data);ring([162,132,255]);
    }
    energy=1;
  }
  function camera(){
    const pose=clutch||angles;
    return {yaw:view.yaw-pose.yaw,pitch:view.pitch-pose.pitch,roll:view.roll-pose.roll};
  }
  function release(){
    if(!clutch)return;
    Object.assign(view,clutch.view);
    origin=sample;angles=zero();
    record('Clutch release',{twist:degrees(clutch.twist),tilt:degrees(clutch.tilt)});
    clutch=null;
  }
  function cancel(){
    for(const p of points.values())clearTimeout(p.timer);
    points.clear();release();stopSpin();movement=now();
  }
  function move(e){
    const p=points.get(e.pointerId);if(!p)return;
    const t=now(),x=e.clientX,y=e.clientY, dx=x-p.x,dy=y-p.y;
    if(!dx&&!dy)return;
    const elapsed=Math.max(8,t-p.t);
    p.dist=Math.max(p.dist,Math.hypot(x-p.x0,y-p.y0));
    if(p.dist>12)clearTimeout(p.timer);
    if(Math.hypot(x-p.ax,y-p.ay)>6){movement=t;p.ax=x;p.ay=y}
    const pair=[...points.values()].slice(0,2);
    if(mode!=='stillness'&&points.size>1&&pair.includes(p)){
      const q=pair.find(a=>a!==p);
      const s=Math.max(8,Math.hypot(x-q.x,y-q.y))/Math.max(8,Math.hypot(p.x-q.x,p.y-q.y));
      const turn=wrap(Math.atan2(y-q.y,x-q.x)-Math.atan2(p.y-q.y,p.x-q.x));
      zoom=clamp(zoom*s,.48,2.4);view.roll+=turn;
      for(const a of pair){a.turn+=turn;a.scale*=s}
      feedback('Twist '+degrees(p.turn)+' · '+zoom.toFixed(2)+'×',550);
    }else if(mode!=='stillness'&&points.size===1&&!p.multi){
      if(e.shiftKey || clutch){
        view.roll+=dx*.009;
        hue+=dy*.004;
        if(clutch){clutch.view.roll+=dx*.009;clutch.hue+=dy*.004}
      }else{
        const factor=1.4/frame.size;
        view.yaw+=dx*factor;view.pitch-=dy*factor;
        p.vx=dx*factor*1000/elapsed;p.vy=-dy*factor*1000/elapsed;
      }
    }
    p.x=x;p.y=y;p.t=t;p.path.push({x,y});if(p.path.length>26)p.path.shift();
  }
  stage.onpointerdown=e=>{
    if(e.button!==0)return;
    e.preventDefault();stage.setPointerCapture(e.pointerId);
    const x=e.clientX,y=e.clientY,t=now();
    const p={x,y,x0:x,y0:y,ax:x,ay:y,t,start:t,dist:0,path:[{x,y}],vx:0,vy:0,scale:1,turn:0};
    stopSpin();points.set(e.pointerId,p);maxTouches=Math.max(points.size,maxTouches);movement=t;
    if(points.size>1){
      release();
      for(const a of points.values()){
        a.multi=true;a.peak=Math.max(a.peak||0,points.size);clearTimeout(a.timer);
      }
      if(points.size>=3)record(points.size+'-finger contact',{fingers:points.size});
    }else if(mode==='explore'){
      p.timer=setTimeout(()=>{
        if(!points.has(e.pointerId)||mode!=='explore')return;
        clutch={...angles,view:camera(),hue,zoom,tilt:0,twist:0};
        record('Clutch');ring([77,237,222]);
      },525);
    }
  };
  stage.oncontextmenu=e=>e.preventDefault();
  stage.onpointermove=move;
  function finish(e){
    const p=points.get(e.pointerId);if(!p)return;
    if(e.type==='pointerup')move(e);
    clearTimeout(p.timer);
    const t=now(),duration=t-p.start,detail={durationMs:Math.round(duration),distancePx:Math.round(p.dist)};
    if(e.type!=='pointerup')record('Cancelled');
    else if(clutch){feedback('Released');release()}
    else if(p.multi){
      if(points.size===2){
        if(Math.abs(p.scale-1)>.03||Math.abs(p.turn)>3*rad){
          record('Pinch / twist',{...detail,scale:+p.scale.toFixed(2),twist:degrees(p.turn)});
        }else if(p.peak===2)record('Two-finger contact',detail);
      }
    }else if(mode!=='stillness'){
      if(p.dist<=12&&duration<=300)pulse('Tap',detail);
      else if(p.dist>55&&p.dist/duration>.7&&t-p.t<100&&!reduced.matches){
        spin.yaw=clamp(p.vx,-6,6);spin.pitch=clamp(p.vy,-6,6);
        feedback('Flick',800);record('Flick',detail);
      }else record('Drag',detail);
    }
    points.delete(e.pointerId);movement=t;if(!points.size)release();
  }
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=finish;
  stage.addEventListener('wheel',e=>{
    e.preventDefault();movement=now();zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),.48,2.4);
  },{passive:false});
  addEventListener('keydown',e=>{
    if(paused||e.ctrlKey||e.metaKey||e.altKey)return;
    const actions={ArrowUp:()=>view.pitch+=.13,ArrowDown:()=>view.pitch-=.13,
      ArrowLeft:()=>view.yaw-=.13,ArrowRight:()=>view.yaw+=.13,
      q:()=>view.roll-=.13,e:()=>view.roll+=.13,r:recenter,'+':()=>zoom=clamp(zoom+.1,.48,2.4),
      '-':()=>zoom=clamp(zoom-.1,.48,2.4),' ':()=>pulse('Key pulse')};
    if(e.key===' '&&e.target.closest('button,a')&&e.target.matches(':focus-visible'))return;
    if(Object.hasOwn(actions,e.key)){e.preventDefault();movement=now();actions[e.key]()}
  });

  function getState(){
    return {
      mode,enabled,permission,screenAngle:orientation,orientationChanges:changes,
      orientationLive:liveOri(),accelerationLive:liveAcc(),calibrated:!!origin,
      viewDegrees:Object.fromEntries(Object.entries(camera()).map(([key,v])=>[key,+(v/rad).toFixed(2)])),
      relativeDegrees:liveOri()?Object.fromEntries(Object.entries(angles).map(([key,v])=>[key,+(v/rad).toFixed(2)])):null,
      acceleration:liveAcc()?accel:null,rotationRate:liveAcc()?rate:null,
      activeFingers:points.size,maxTouches,maxTouchPoints:navigator.maxTouchPoints||0,clutch:!!clutch,zoom,
      streak,settled,periodMs:period,toleranceMs:tolerance,stillLimit,turnLimit,
      history:history.slice(0,30)
    };
  }
  function updatePanel(){
    const s=getState();
    $('permission').textContent=permission;
    const fields={
      'Screen':orientation+'° · '+changes+' turns',
      'Orientation':s.orientationLive?'Live':'No signal',
      'Yaw / pitch / roll':s.relativeDegrees?Object.values(s.relativeDegrees).map(n=>n.toFixed(1)+'°').join(' / '):'—',
      'Acceleration':s.acceleration===null?'—':s.acceleration.toFixed(2)+' m/s²',
      'Rotation rate':s.rotationRate===null?'—':s.rotationRate.toFixed(1)+'°/s',
      'Touch peak':maxTouches+' · capacity '+(navigator.maxTouchPoints||'mouse'),
      'Zoom':zoom.toFixed(2)+'×'
    };
    $('values').replaceChildren();
    for(const [key,v] of Object.entries(fields)){
      const name=document.createElement('dt'),value=document.createElement('dd');
      name.textContent=key;value.textContent=v;$('values').append(name,value);
    }
    $('log').replaceChildren();
    for(const h of history.slice(0,6)){
      const li=document.createElement('li');
      const detail=Object.entries(h).slice(3).map(([k,v])=>k+' '+v).join(' · ');
      li.textContent=h.name+(detail?' · '+detail:'');$('log').append(li);
    }
    if(!history.length)$('log').textContent='No gestures yet.';
  }
  async function copy(){
    const text=JSON.stringify(getState(),null,2);
    try{
      await navigator.clipboard.writeText(text);$('copied').textContent='Summary copied.';
    }catch{
      $('fallback').hidden=false;$('fallback').value=text;$('fallback').select();
      $('copied').textContent='Copy the selected text.';
    }
    return text;
  }
  window.__motionLab={getState,copySummary:copy,recenter};
  $('copy').onclick=copy;
  $('clear').onclick=()=>{
    history.length=0;maxTouches=changes=0;$('copied').textContent='History cleared.';$('fallback').hidden=true;updatePanel();
  };
  function pause(){
    paused=document.hidden||$('help').open||$('panel').open;
    cancel();resetTest();lastFrame=now();
  }
  for(const [button,id] of [['guide','help'],['readings','panel']]){
    const d=$(id);
    $(button).onclick=()=>{updatePanel();$('copied').textContent='';$('fallback').hidden=true;d.showModal();pause()};
    d.querySelector('.close').onclick=()=>d.close();
    d.onclose=pause;
    d.onclick=e=>{if(e.target===d)d.close()};
  }
  document.addEventListener('visibilitychange',pause);
  addEventListener('blur',cancel);
  function layout(){
    const box=$('space').getBoundingClientRect();
    const padding=innerHeight>670?105:77;
    frame={cx:box.left+box.width/2,cy:box.top+box.height/2+1,
      size:Math.max(42,Math.min((box.width-18)/2.8,(box.height-padding)/2.84))};
  }
  new ResizeObserver(layout).observe($('space'));
  addEventListener('resize',layout);
  layout();
  const put=(id,s)=>{if($(id).textContent!==s)$(id).textContent=s};
  function tick(t){
    requestAnimationFrame(tick);
    if($('panel').open&&t>=nextPanel){updatePanel();nextPanel=t+220}
    if(paused)return;
    const dt=clamp((t-lastFrame)/1000,0,.1);lastFrame=t;
    if(!reduced.matches&&!clutch&&!points.size&&!liveOri()&&mode!=='stillness')time+=dt;
    if(!reduced.matches){
      view.yaw+=spin.yaw*dt;view.pitch+=spin.pitch*dt;
      spin.yaw*=Math.exp(-dt*2.8);spin.pitch*=Math.exp(-dt*2.8);
    }
    energy*=Math.exp(-dt*3);
    while(marks[0]&&t-marks[0].t>1000)marks.shift();
    const active=live();
    const source=liveOri()?(liveAcc()?'Motion live':'Orientation'):liveAcc()?'Acceleration':enabled?'Waiting':'Touch only';
    const count=points.size;
    let progress=null,success=false,beatPulse=0;
    let status=count?count+(count>1?' touches':' touch'):zoom.toFixed(1)+'×';
    let hint=liveOri()?'Turn to look · Hold to clutch · Pinch to zoom':
      matchMedia('(pointer:fine)').matches?'Drag to orbit · Scroll to zoom · Click to pulse':'Drag to orbit · Pinch to zoom · Tap to pulse';
    let label='';
    if(mode==='pulse'){
      const elapsed=Math.max(0,t-start),beat=Math.floor(elapsed/period),offset=elapsed%period;
      progress=offset/period;
      if(beat>lastBeat){lastBeat=beat;ring([117,197,255])}
      if(beat&&offset>tolerance&&lastScored<beat)streak=0;
      beatPulse=beat?Math.exp(-offset/370):0;
      success=lastScored>0 && Math.abs(elapsed-lastScored*period)<900;
      status='Streak '+streak;
      label='Pulse in '+((period-offset)/1000).toFixed(1)+' s';
      hint=(liveAcc()?'Tap or gently move':'Tap')+' when the light reaches the top';
    }else if(mode==='stillness'){
      const ready=active||count>0;
      if(!ready||movement>=(stillStart??Infinity)||(liveOri()&&stablePose&&distance(stablePose,sample)>2)){
        if(!settled || ready){stillStart=null;settled=false;stablePose=null}
      }
      if(ready&&stillStart===null){stillStart=t;stablePose=sample}
      const elapsed=stillStart===null?0:clamp(t-stillStart,0,period);
      progress=elapsed/period;
      if(progress===1&&!settled){
        settled=true;record('Stillness',{source});ring([97,245,196]);
      }
      success=settled;status=settled?'Complete':'6 s target';
      label=settled?'Steady for 6 seconds':(elapsed/1000).toFixed(1)+' s';
      hint=settled?'Move to try again':active?'Keep your phone steady':'Press and hold still on the knot';
    }else if(clutch){
      label='Clutched · '+degrees(clutch.twist);
      hint=liveOri()?'Twist for color · Tilt to zoom · Lift to release':'Drag to roll and change color · Lift to release';
    }else if(liveOri())status='Yaw '+degrees(angles.yaw)+' · Pitch '+degrees(angles.pitch);
    put('source',source);$('status').classList.toggle('live',active);put('detail',status);
    put('hint',hint);put('feedback',t<msgUntil&&!clutch?msg:label);
    draw({...frame,time,...camera(),
      hue,zoom,energy:reduced.matches?0:energy,pulse:reduced.matches?0:beatPulse,points:points.values(),
      marks:marks.map(m=>({...m,age:clamp((t-m.t)/1000,0,1)})),progress,success});
  }
  requestAnimationFrame(tick);
})();
