(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const films = document.querySelectorAll('.outcomes video');
  const onScreen = new IntersectionObserver(entries => {
    for (const e of entries) if (!e.isIntersecting) e.target.pause();
  });
  films.forEach(clip => {
    clip.addEventListener("play",()=>films.forEach(other=>{ if (other!==clip) other.pause(); }));
    onScreen.observe(clip);
  });

  const panel = $('arm-explorer');
  if (!window.strataLift || !window.StrataArm) return;
  const poses = window.strataLift.map(StrataArm.forward);
  const first = poses[0].t, last = poses[poses.length-1].t;
  const view = panel.querySelector('.viewport');
  const model = StrataArm.makeView(view,poses);
  const toggle = $('geometry'), play = $('arm-play'), slider = $('arm-time');
  const jumps = [...panel.querySelectorAll('[data-pose]')];
  const descriptions = [
    "The fingers lift the cube about 150 mm clear of its support.",
    "The hand travels across the workspace and turns toward the goal.",
    "The hand lowers to the center. The cube comes back up on the next move."
  ];
  const bars = poses[0].q.map((_,i) => {
    const row = document.createElement('li');
    row.innerHTML = '<span>J'+(i+1)+'</span><i aria-hidden="true"></i><b></b>';
    panel.querySelector('.joint-list').append(row);
    return [row.querySelector('i'),row.querySelector('b')];
  });
  let time=poses[189].t, pose, phase=-1, shapes=false, preview=true;
  let yaw=.58, pitch=.38, zoom=1, speed=2, frame=0, start;
  slider.min=first; slider.max=last;
  slider.step='any';
  const trace = $('show-trace');
  function redraw() { model.update(pose,shapes,yaw,pitch,zoom,trace.checked); }
  trace.addEventListener('change',redraw);
  function seek(t) {
    time=Math.max(first,Math.min(t,last));
    slider.value=time;
    slider.style.setProperty('--played',100*(time-first)/(last-first)+'%');
    const clock=time.toFixed(2)+' s';
    $('arm-clock').value=clock;
    slider.setAttribute('aria-valuetext',clock);
    const step=time<48.422 ? 0 : time<52.567 ? 1 : 2;
    if(step!==phase) {
      phase=step;
      jumps.forEach((btn,i)=>btn.setAttribute('aria-pressed',i===step));
      $('arm-caption').textContent=descriptions[step];
    }
    // Only show a pose once its timestamp has passed. Preserve capture gaps.
    const next=poses.findLast(p=>p.t<=time);
    if(next===pose) return;
    pose=next;
    $('arm-height').textContent=pose.tip[2].toFixed(1)+' mm';
    pose.q.forEach((q,i)=>{
      const deg=q*180/Math.PI;
      const [bar,text]=bars[i];
      bar.style.setProperty('--start', Math.min(50,50+deg/360*100)+'%');
      bar.style.setProperty('--size', Math.abs(deg)/360*100+'%');
      text.textContent=deg.toFixed(1)+'°';
    });
    redraw();
  }
  function pause() {
    cancelAnimationFrame(frame);frame=0;
    play.classList.remove('playing');
    play.setAttribute('aria-label',preview || time===last ? 'Play from the start' : 'Play transfer');
  }
  function tick(stamp) {
    const elapsed=Math.max(0,stamp-start);
    start=stamp;
    seek(time+elapsed*speed/1000);
    if(time>=last) pause();
    else frame=requestAnimationFrame(tick);
  }
  play.onclick=()=>{
    if(frame) return pause();
    if(preview || time>=last) seek(first);
    preview=false;
    play.classList.add('playing');
    play.setAttribute('aria-label','Pause transfer');
    start=performance.now();
    frame=requestAnimationFrame(tick);
  };
  $('arm-speed').onclick=()=>{
    speed= speed===2 ? .5 : speed*2;
    $('arm-speed').textContent=speed+'×';
    $('arm-speed').setAttribute('aria-label','Change playback speed, now '+speed+' times');
  };
  function cue(t) { preview=false; seek(t); pause(); }
  slider.oninput=()=>cue(slider.valueAsNumber);
  slider.onkeydown=e=>{
    const keys={ArrowLeft:time-.1,ArrowRight:time+.1,ArrowUp:time+.1,ArrowDown:time-.1,Home:first,End:last};
    if(Object.hasOwn(keys,e.key)){e.preventDefault();cue(keys[e.key]);}
  };
  jumps.forEach(b=>b.onclick=()=>cue(poses[Number(b.dataset.pose)].t));
  // The geometry is optional: no model download on the main reading path.
  const status = $('mesh-status');
  const tools = panel.querySelector('.arm-tools');
  function photo(message) {
    tools.hidden=true;
    view.hidden=true;
    $('arm-still').hidden=false;
    panel.querySelector('.arm-scale').hidden=true;
    status.textContent=message;
    panel.dataset.model='photo';
  }
  function display() {
    try {
      model.restore();
      redraw();
      status.textContent='';
      tools.hidden=false;
      panel.dataset.model='fr3';
    } catch(error) {
      console.error(error);
      photo('3D unavailable · Still from the lift');
    }
  }
  if (model.available) {
    // Ignore a sliver of the viewer while the opening video controls settle.
    const loader = new IntersectionObserver(entries => {
      if (entries.some(e => e.intersectionRatio >= .08)) loadMesh();
    },{threshold:.08});
    function loadMesh() {
      if (panel.dataset.model) return;
      panel.dataset.model='loading';
      loader.disconnect();
      window.removeEventListener('hashchange',followModelLink);
      const asset = document.createElement('script');
      asset.src='assets/fr3.js';
      asset.fetchPriority='high';
      asset.onload=display;
      asset.onerror=()=>photo('Model unavailable · Still from the lift');
      document.head.append(asset);
    }
    function followModelLink() {
      if (location.hash === '#team') loadMesh();
    }
    loader.observe(view);
    window.addEventListener('hashchange',followModelLink);
    followModelLink();
  } else photo('WebGL unavailable · Still from the lift');
  toggle.onclick=()=>{
    shapes=!shapes;
    toggle.setAttribute('aria-pressed',shapes);
    redraw();
  };
  function orbit(a,b) {
    yaw=a;pitch=Math.min(1.46,Math.max(.035,b));redraw();
  }
  function magnify(value) {
    zoom=Math.min(1.6,Math.max(.8,Math.round(value*10)/10));
    $('zoom-in').disabled=zoom>=1.6;
    $('zoom-out').disabled=zoom<=.8;
    redraw();
  }
  $('zoom-in').onclick=()=>magnify(zoom+.2);
  $('zoom-out').onclick=()=>magnify(zoom-.2);
  $('reset-view').onclick=()=>{ yaw=.58; pitch=.38; magnify(1); };
  let drag;
  view.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0) return;
    view.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch};
  };
  view.onpointermove=e=>{
    if(e.pointerId!==drag?.id) return;
    orbit(drag.yaw-(e.clientX-drag.x)*.012,drag.pitch+(e.clientY-drag.y)*.009);
  };
  view.onlostpointercapture=()=>{drag=null;};
  view.onkeydown=e=>{
    if (e.key==='Home') { e.preventDefault(); $('reset-view').click(); return; }
    if (['+','=','-'].includes(e.key)) {
      e.preventDefault(); magnify(zoom+(e.key==='-' ? -.2 : .2)); return;
    }
    const keys={ArrowLeft:[yaw-.16,pitch],ArrowRight:[yaw+.16,pitch],ArrowUp:[yaw,pitch+.13],ArrowDown:[yaw,pitch-.13]};
    if(Object.hasOwn(keys,e.key)){e.preventDefault();orbit(...keys[e.key]);}
  };
  $('arm-model').addEventListener('webglcontextlost',e=>{e.preventDefault();pause();});
  $('arm-model').addEventListener('webglcontextrestored',()=>{if (window.fr3Meshes) display();});
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) pause(); });
  new IntersectionObserver(([entry])=>{if(!entry.isIntersecting) pause();}).observe(panel);
  panel.hidden=false;
  seek(time);
  new ResizeObserver(redraw).observe(view);
})();
