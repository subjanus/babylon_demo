// A parametric knot in camera space. Canvas projection keeps this usable without WebGL.
(() => {
  'use strict';
  const {sin, cos, PI, hypot, max, min} = Math;
  const tau = PI*2;
  const rgb = (c,a=1) => 'rgba('+c.join(',')+','+a+')';
  const palette = [
    [60,232,255],[28,120,255],[81,57,255],[173,70,255],
    [251,60,209],[255,94,97],[255,188,79],[255,79,166],
    [165,64,255],[74,143,255],[28,254,217]
  ];
  function color(t, l=1, white=0) {
    const s = ((t%1+1)%1)*palette.length, i=Math.floor(s);
    return palette[i].map((v,k) => Math.round(min(255,white+l*(v+(palette[(i+1)%palette.length][k]-v)*(s-i)))));
  }
  function unit([x,y,z]) {
    const len = hypot(x,y,z)||1;
    return [x/len,y/len,z/len];
  }
  function cross([a,b,c],[x,y,z]) {return [b*z-c*y,c*x-a*z,a*y-b*x]}
  function curve(t) {
    // The radial lobes curl past one another in alternating depth.
    return [(sin(t)+2*sin(2*t))*.31, (cos(t)-2*cos(2*t))*.31, .36*sin(3*t)];
  }
  function geometry(n) {
    return Array.from({length:n}, (_,i) => {
      const u = i*tau/n, a=curve(u), b=curve(u+.001), c=curve(u-.001);
      const t=unit(b.map((v,j)=>v-c[j])), f=unit(cross(t,[0,0,1]));
      return {a, f, g:cross(t,f), u};
    });
  }
  function createSpace(canvas) {
    const ctx = canvas.getContext('2d',{alpha:false});
    const path = new Path2D();
    path.arc(0,0,1,0,tau);
    let seed=39547;
    function rand() {seed=(seed*16807)%2147483647; return seed/2147483647}
    const stars = Array.from({length:1200},()=>[rand(),rand(),rand(),rand()]);
    const nodes=geometry(420);
    const style = canvas.style;
    let w=0, h=0, dpr=0;
    function resize() {
      w=innerWidth; h=innerHeight;
      dpr=min(2,devicePixelRatio,Math.sqrt(3400000/(w*h)));
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
      style.width=w+'px'; style.height=h+'px';
    }
    resize();
    window.addEventListener('resize', resize);
    function dot(x,y,r,c){
      ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
    }
    function glow(x,y,r,c,amount){
      const grad=ctx.createRadialGradient(x,y,0,x,y,r);
      grad.addColorStop(0,rgb(c,amount));grad.addColorStop(.45,rgb(c,amount*.37));grad.addColorStop(1,rgb(c,0));
      ctx.fillStyle=grad;ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    function draw(state) {
      const {time:t, yaw,pitch,roll,zoom,pulse,energy,hue,cx,cy,size,marks,points,progress,success} = state;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.fillStyle='#060713';ctx.fillRect(0,0,w,h);
      const scale=size*zoom*(1+.018*sin(1.5*t)+pulse*.07+energy*.035);
      const dx=-sin(yaw)*size*.14,dy=-sin(pitch)*size*.13;
      const ox=cx+dx, oy=cy+dy;
      ctx.globalCompositeOperation='lighter';
      glow(ox-size*.55,oy-size*.24,size*2.45,[38,46,183],.26);
      glow(ox+size*.69,oy+size*.1,size*2.15,[106,26,172],.24);
      glow(ox,oy,size*1.65,[51,63,158],.22);
      const n=min(stars.length,Math.round(w*h/970)+180);
      for (let i=0;i<n;i++){
        const [a,b,c,d]=stars[i], depth=.3+c*c*2;
        const x=((a*w+dx*depth+t*depth*1.6)%w+w)%w, y=((b*h+dy*depth)%h+h)%h;
        const tint=d>.85?'175,154,255':d<.25?'130,203,255':'225,244,255';
        dot(x,y,.28+c*c*.76,'rgba('+tint+','+(.21+c*.31+.18*sin(t*1.2+d*31))+')');
        if(c>.98){
          glow(x,y,7,[130,149,255],.4);
          ctx.fillStyle='#dbedffab';ctx.fillRect(x-.35,y-3.5,.7,7);ctx.fillRect(x-3.5,y-.35,7,.7);
        }
      }
      // Fine orbital rails and a clock with 60 radial ticks.
      function ring(r,c,width=1,span=1){
        ctx.beginPath();ctx.arc(cx,cy,r,-PI/2,-PI/2+tau*span);ctx.lineWidth=width;ctx.strokeStyle=c;ctx.stroke();
      }
      const track = size*1.36;
      ring(track,'#9a9bff30');ring(track+12,'#a8a6ff0d');
      for(let j=0;j<120;j++){
        const ang=j*tau/120, x=sin(ang),y=-cos(ang), a=track+4,b=a+(j%10===0?8:j%2===0?4:1);
        ctx.beginPath();ctx.moveTo(cx+x*a,cy+y*a);ctx.lineTo(cx+x*b,cy+y*b);
        ctx.lineWidth=1;ctx.strokeStyle=j%10===0?'#d3c3ff9d':'#a59bf74f';ctx.stroke();
      }
      if(progress!=null)ring(track,success?'#6fffd0':'#a7e9ff',3,progress);
      const theta = progress==null?t*.16+1.1:progress*tau;
      const bx=cx+sin(theta)*track,by=cy-cos(theta)*track;
      glow(bx,by,14,[121,193,255],.8);dot(bx,by,2.7,'white');
      const a=yaw+.13*sin(t*.29), b=pitch+.16*cos(t*.36), c=roll+.29+.075*t;
      function rotate([x,y,z]){
        const u=cos(a)*x+sin(a)*z, v=-sin(a)*x+cos(a)*z, q=y*cos(b)-v*sin(b);
        return [u*cos(c)-q*sin(c),u*sin(c)+q*cos(c),y*sin(b)+v*cos(b)];
      }
      const rings=[];
      for(const {a:p,f,g,u} of nodes){
        const [x,y,z]=rotate(p), [ux,uy]=rotate(f), [vx,vy]=rotate(g);
        const s=scale*4.1/(4.1-z), radius=s*(.224+.034*sin(6*u-t*1.4)+.018*cos(9*u+t*.6)+.025*energy);
        const px=ox+s*x,py=oy+s*y;
        const tint=u/tau+hue+t*.035+.06*sin(3*u-t*.7);
        rings.push({px,py,z,ux,uy,vx,vy,radius,tint,u});
        if(rings.length%10===0)glow(px,py,radius*2.5,color(tint),.115+energy*.055);
      }
      rings.sort((o,p)=>o.z-p.z);
      ctx.globalCompositeOperation='source-over';
      for (const {px,py,z,ux,uy,vx,vy,radius:r,tint,u} of rings){
        ctx.setTransform(dpr*ux*r,dpr*uy*r,dpr*vx*r,dpr*vy*r,dpr*px,dpr*py);
        const l=1+z*.51;
        ctx.fillStyle=rgb(color(tint,l*.19,3),.47);ctx.fill(path);
        ctx.strokeStyle=rgb(color(tint,l*1.02,10),.9);ctx.lineWidth=1.45/r;ctx.stroke(path);
        const v=u*5+t*1.3;
        ctx.beginPath();ctx.arc(0,0,1,v,v+1.52);ctx.lineWidth=2/r;
        ctx.strokeStyle=rgb(color(tint+.03,l,110),.91);ctx.stroke();
        ctx.strokeStyle=rgb(color(tint+.16,l,15),.92);
        ctx.beginPath();ctx.arc(0,0,.78,v+2,v+5.5);ctx.lineWidth=1.3/r;ctx.stroke();
        ctx.strokeStyle=rgb(color(tint+.035,l*.96,35),.64);
        ctx.beginPath();ctx.arc(0,0,.62,v+1,v+6);ctx.lineWidth=1/r;ctx.stroke();
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalCompositeOperation='lighter';
      for(let i=0;i<220;i++){
        const [a,b,c,d]=stars[i],u=a*tau+t*(.18+d*.13),p=curve(u);
        const [x,y,z]=rotate(p.map((val,k)=>val+(.45+.33*energy)*sin(k*4+22*b+u*2)));
        if(z<0&&b<.67)continue;
        const s=scale*4.1/(4.1-z), col=color(u/tau+hue,1,65);
        dot(ox+s*x,oy+s*y,c*1.6+.25,rgb(col,.55+.4*sin(t+d*45)));
        if(c>.85)glow(ox+s*x,oy+s*y,7,col,.3);
      }
      for(const mark of marks){
        const f=mark.age, rad=(.16+f*1.65)*size;
        ctx.beginPath();ctx.arc(mark.x,mark.y,rad,0,tau);
        ctx.strokeStyle=rgb(mark.color,(1-f)**2*.9);ctx.lineWidth=3*(1-f)+1;ctx.stroke();
        glow(mark.x,mark.y,rad,mark.color,(1-f)*.2);
      }
      let i=0;
      for(const p of points){
        const shade=color(i++*.19,1,60);
        glow(p.x,p.y,38,shade,.32);
        ctx.strokeStyle=rgb(shade,.9);ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(p.x,p.y,18,0,tau);ctx.stroke();
        ctx.beginPath();for(const pt of p.path)ctx.lineTo(pt.x,pt.y);ctx.stroke();
        dot(p.x,p.y,3,'white');
      }
      ctx.globalCompositeOperation='source-over';
    }
    return draw;
  }
  window.createAstra = createSpace;
})();
