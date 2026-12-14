// Orthographic view of the measured seven-axis motion. Units are millimeters.
(() => {
  "use strict";
  const {sin, cos, PI, hypot} = Math;
  const add = (a,b) => a.map((v,i) => v + b[i]);
  const sub = (a,b) => a.map((v,i) => v - b[i]);
  const mul = (a,k) => a.map(v => k*v);
  const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const cross = ([a,b,c],[x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x];
  const unit = a => mul(a,1/hypot(...a));
  const zero = [0,0,0], up = [0,0,1], basis = [[1,0,0],[0,1,0],up];

  // Standard DH transform: rotate about Z, translate along Z and rotated X,
  // then twist the frame around X. The last joint includes the tool offset.
  const lengths = [0,0,82.5,-82.5,0,88,0];
  const offsets = [333,0,316,0,384,0,210];
  const centers = [141,0,195,0,125,-15,51];
  const twist = [-1,1,1,-1,1,1,0];
  function forward([t,...q]) {
    let [x,y,z] = basis, origin = zero;
    const joints = [], axes = [];
    for (let i=0; i<7; i++) {
      joints.push(add(origin,mul(z,centers[i])));
      axes.push(z);
      const a = q[i] - (i===6 ? PI/4 : 0);
      x = add(mul(x,cos(a)),mul(y,sin(a)));
      const normal = cross(z,x);
      origin = add(add(origin,mul(z,offsets[i])),mul(x,lengths[i]));
      if (twist[i]) [y,z] = [mul(z,twist[i]),mul(normal,-twist[i])];
      else y = normal;
    }
    return {t,q,joints,axes,tip:origin,frame:[x,y,z]};
  }

  // Reusable local meshes, transformed by a frame at draw time. Surface of
  // revolution profiles store radius, height, radial normal and axial normal.
  function lathe(profile) {
    const data = [];
    function vertex([r,h,n,m],a) {
      data.push(r*cos(a),r*sin(a),h, n*cos(a),n*sin(a),m);
    }
    for (let j=1;j<profile.length;j++) for (let i=0;i<32;i++) {
      const a = i*PI/16, b = (i+1)*PI/16;
      const p = profile[j-1], q = profile[j];
      vertex(p,a); vertex(p,b); vertex(q,a);
      vertex(q,a); vertex(p,b); vertex(q,b);
    }
    return data;
  }
  const roundEnd = Array.from({length:21},(_,i) => {
    const a = i*PI/20 - PI/2;
    return [cos(a),sin(a),cos(a),sin(a)];
  });
  function box() {
    const data = [];
    for (const normal of basis) for (const sign of [-1,1]) {
      const n = mul(normal,sign), u = basis[(basis.indexOf(normal)+1)%3], v = cross(n,u);
      for (const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]])
        data.push(...add(n,add(mul(u,x),mul(v,y))), ...n);
    }
    return data;
  }

  function renderer(gl) {
    const program = gl.createProgram();
    function shader(type,source) {
      const s = gl.createShader(type);
      gl.shaderSource(s,source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);
    }
    shader(gl.VERTEX_SHADER,`
      attribute vec3 p, normal;
      uniform mat3 view, rotation;
      uniform vec3 offset, scale, lens;
      varying vec3 n;
      void main() {
        gl_Position = vec4((view * (rotation * (scale*p) + offset)) * lens, 1.);
        n = view * rotation * normal;
      }`);
    shader(gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying vec3 n;
      uniform vec3 paint;
      void main() {
        vec3 N=normalize(n);
        vec3 L=normalize(vec3(-0.6,0.86,0.46));
        vec3 H=normalize(L+vec3(0.,0.,1.));
        float diffuse=0.62+0.35*max(0.,dot(N,L))+0.12*N.y;
        float gloss=pow(max(0.,dot(N,H)),44.);
        float rim=pow(1.-abs(clamp(N.z,-1.,1.)),3.);
        gl_FragColor=vec4(paint*diffuse+0.24*gloss+vec3(.08,.13,.18)*rim,1.);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const loc = {};
    for (const name of ['view','rotation','offset','scale','lens','paint'])
      loc[name] = gl.getUniformLocation(program,name);
    const ball = lathe(roundEnd);
    const tube = lathe([[0,-1,0,-1],[1,-1,0,-1],[1,-1,1,0],[1,1,1,0],[1,1,0,1],[0,1,0,1]]);
    const shell = lathe([[0,-1,0,-1],[.85,-1,0,-1],[.98,-.88,.9,-.43],[1,-.79,1,0],
                         [.93,.7,1,.08],[.85,.9,.8,.6],[.68,1,0,1],[0,1,0,1]]);
    const data = [], ranges = {};
    for (const [name,arr] of Object.entries({ball,tube,shell,box:box()})) {
      ranges[name] = [data.length/6,arr.length/6];
      data.push(...arr);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
    for (const [name,start] of [['p',0],['normal',12]]) {
      const i = gl.getAttribLocation(program,name);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,start);
      gl.enableVertexAttribArray(i);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const white=[.97,.985,1], metal=[.67,.74,.84], ink=[.14,.19,.28], blue=[.13,.41,.99];
    function draw(shape,center,frame,size,color) {
      gl.uniformMatrix3fv(loc.rotation,false,frame.flat());
      gl.uniform3fv(loc.offset,sub(center,focus));
      gl.uniform3fv(loc.scale,size);
      gl.uniform3fv(loc.paint,color);
      gl.drawArrays(gl.TRIANGLES,...ranges[shape]);
    }
    function rod(a,b,r,color,shape='tube') {
      const d=sub(b,a), z=unit(d);
      const x=unit(cross(z,Math.abs(z[2])>.95 ? basis[0] : up));
      draw(shape,mul(add(a,b),.5),[x,cross(z,x),z],[r,r,hypot(...d)/2],color);
    }
    const sphere = (p,r,color) => draw('ball',p,basis,[r,r,r],color);
    return (pose,geometry,view,lens) => {
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(loc.view,false,basis.flatMap((_,i) => view.map(axis=>axis[i])));
      gl.uniform3fv(loc.lens,lens);
      const {tip,joints,axes,frame} = pose;
      const hand = (y,z) => add(tip,add(mul(frame[1],y),mul(frame[2],z)));
      const link = [zero,...joints.slice(1),hand(0,-80)];
      if (geometry) {
        [70,55,55,55,50,45,45].forEach((r,i)=>{
          const c = i%2 ? [.17,.55,.99] : [.24,.37,.83];
          rod(link[i],link[i+1],r,c);
          sphere(link[i],r,c); sphere(link[i+1],r,c);
        });
        draw('box',hand(0,-83.5),frame,[36,104,46.5],metal);
        for(const s of [-1,1]) draw('box',hand(40.5*s,-12.5),frame,[10,15.5,32.5],blue);
      } else {
        // Original stylized casing around the measured joint centers.
        rod(zero,[0,0,23],99,ink);
        rod([0,0,23],[0,0,35],95,metal);
        rod([0,0,35],joints[0],88,white,'shell');
        for (let i=0;i<7;i++) {
          const j=joints[i], axis=axes[i], r=[70,64,58,55,51,46,40][i];
          const along = k=>add(j,mul(axis,k*r));
          if(i<6) rod(j,joints[i+1],r*.98,white,'shell');
          sphere(j,r*.96,white);
          rod(along(-.76),along(.76),r,white,'shell');
          for (const sign of [-1,1]) {
            const end=k=>along(k*sign);
            rod(end(.69),end(.94),r*.84,ink);
            rod(end(.94),end(1.02),r*.72,metal);
            rod(end(1.02),end(1.07),r*.62,white);
            rod(end(1.07),end(1.10),r*.29,blue);
          }
        }
        rod(joints[6],hand(0,-106),39,ink);
        rod(hand(0,-131),hand(0,-119),40,blue);
        draw('box',hand(0,-79),frame,[29,93,27],white);
        draw('box',hand(0,-51),frame,[25,85,6],ink);
        for(const s of [-1,1]) {
          draw('box',hand(s*40,-32),frame,[13,15,15],metal);
          draw('box',hand(s*31,-5),frame,[9,6,24],ink);
        }
      }
      draw('box',tip,frame,[25,25,25],[1,.60,.09]);
    };
  }

  const focus = [342,0,344];
  function makeView(node,poses) {
    const canvas=node.querySelector('#arm-model'), floor=node.querySelector('#arm-floor');
    const ctx=floor.getContext('2d');
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true});
    let render = gl && renderer(gl);
    const update = (pose,geometry,yaw,pitch,zoom) => {
      const w=node.clientWidth,h=node.clientHeight,dpr=Math.min(devicePixelRatio,2);
      if(!w||!h) return;
      for(const c of [canvas,floor]) {
        if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)) {
          c.width=Math.round(w*dpr); c.height=Math.round(h*dpr);
        }
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,w,h);
      const k=zoom*Math.min(w/1030,h/980);
      const right=[cos(yaw),sin(yaw),0],eye=[sin(yaw)*cos(pitch),-cos(yaw)*cos(pitch),sin(pitch)];
      const top=cross(eye,right);
      function project(p) {
        const v=sub(p,focus);
        return [w/2+dot(v,right)*k,h/2-dot(v,top)*k];
      }
      function stroke(points,color,width=1) {
        ctx.beginPath();
        for(const p of points) ctx.lineTo(...project(p));
        ctx.strokeStyle=color; ctx.lineWidth=width; ctx.stroke();
      }
      ctx.lineJoin='round'; ctx.lineCap='round';
      for (let t=-1200;t<=1800;t+=100) {
        stroke([[t,-1400,0],[t,1400,0]],'#bbcad982');
        stroke([[-1200,t,0],[1800,t,0]],'#bbcad982');
      }
      function shadow(p,rx,ry) {
        ctx.save();ctx.translate(...project(p));ctx.scale(rx*k,ry*k);
        const g=ctx.createRadialGradient(0,0,0,0,0,1);
        g.addColorStop(0,'#213f6880');g.addColorStop(1,'#213f6800');
        ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
      }
      shadow([110,0,0],370,90); shadow(zero,148,48);
      const base=[pose.tip[0],pose.tip[1],0];
      ctx.setLineDash([3,4]); stroke([base,pose.tip],'#4766a7');
      ctx.setLineDash([]);
      const trail = poses.filter((_,i)=>i%4===0 || i===poses.length-1).map(p=>p.tip);
      stroke(trail,'#2259df',2.6);
      for(const i of [0,133,255,poses.length-1]) {
        ctx.beginPath();ctx.arc(...project(poses[i].tip),3,0,2*PI);
        ctx.fillStyle='#174ac2';ctx.fill();
      }
      if(render) render(pose,geometry,[right,top,eye],[2*k/w,2*k/h,-1/2000]);
      else {
        // Project the very same joint samples when the browser disables WebGL.
        const pts=[zero,...pose.joints,pose.tip];
        stroke(pts,'#1e3971',40*k);stroke(pts,'#f6fbff',29*k);
        for(const j of pose.joints) {
          ctx.beginPath();ctx.arc(...project(j),25*k,0,2*PI);
          ctx.fillStyle='#2151c3';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
        }
        const [x,y]=project(pose.tip);
        ctx.fillStyle='#ec9400';ctx.fillRect(x-22*k,y-22*k,44*k,44*k);
      }
      node.parentNode.querySelector('.arm-scale').style.width=(100*k)+'px';
    };
    return {update,available:!!gl,restore(){render=renderer(gl);}};
  }
  window.StrataArm = {forward,makeView};
})();
