// Extend the game with a quiet evening shoreline in the wide-screen margins.
// Draw once per resize at pixel-art resolution, without a second animation loop.
export function paintShore(cat) {
  const canvas = document.getElementById('shore');
  const ctx = canvas.getContext('2d');
  const draw = () => {
    if (!canvas.clientHeight) return;
    const w = canvas.width = Math.round(256 * canvas.clientWidth / canvas.clientHeight);
    canvas.height = 256;
    ctx.imageSmoothingEnabled = false;
    let seed = 6182;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    function rect(x,y,a,b,color) {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(a), Math.round(b));
    }
    function gradient(y, h, colors) {
      const fill = ctx.createLinearGradient(0, y, 0, y+h);
      colors.forEach((c,i) => fill.addColorStop(i/(colors.length-1),c));
      rect(0,y,w,h,fill);
    }
    function disk(x,y,r,c) {
      for(let i=-r; i<=r; i++) {
        const half = Math.round(Math.sqrt(r*r - i*i));
        rect(x-half,y+i,half*2+1,1,c);
      }
    }
    function pine(x,y,h,c) {
      for(let i=0; i<h; i++) {
        const k = Math.floor((i+(i%5)*1.1)*0.19);
        rect(x-k,y-h+i,2*k+1,1,c);
      }
    }

    const edge = (w-118)/2;
    const mx = Math.round(edge*.57);
    gradient(0,139,['#1e243f','#354773','#717d9d','#d6978b']);
    for(let i=0;i<w*.46;i++) {
      const x=rand()*w, y=rand()*94;
      if(i%16===0) {
        rect(x-1,y,3,1,'#eee5c78c');
        rect(x,y-1,1,3,'#eee5c78c');
      }
      rect(x,y,1,1,i%3===0 ? '#ffe2b2' : '#c4d8ea77');
    }
    if(edge>48) {
      for(let r=32;r>12;r-=4) disk(mx,68,r,'#fff0b609');
      disk(mx,68,12,'#ffe1a2');
      disk(mx-1,67,11,'#fff0c7');
      disk(mx-6,66,2,'#ffe4aa');
      disk(mx-2,71,1,'#ffe4aa');
    }
    for(let i=0;i<w/29;i++) {
      const x=rand()*w, y=75+rand()*33;
      for(let j=0;j<6;j++) rect(x+rand()*32,y+rand()*6,6+rand()*28,1+rand()*2,'#ffd2b11c');
    }

    // Overlapping hills, a tree line and a strip of golden windows along the lake.
    for(let x=0;x<w;x++) {
      const y=102 + Math.sin(x*.06)*8 + Math.sin(x*.126)*3 + Math.cos(x*.016)*6;
      rect(x,y,1,140-y,'#5d6585');
      const near=117+Math.sin(x*.039+1)*5+Math.cos(x*.079)*5;
      rect(x,near,1,140-near,'#404e70');
      const bank=133+Math.sin(x*.04)*3;
      rect(x,bank,1,140-bank,'#293955');
      if(x%2===0) pine(x,bank+2,Math.round(rand()*7)+4,'#293955');
    }
    gradient(139,117,['#777e99','#445f80','#2b4366','#202d4c']);
    for(let i=0;i<w*1.4;i++) {
      rect(rand()*w,139+rand()*101,1+rand()*9,1,i%2 ? '#1418362c' : '#b3ccd72e');
    }
    for(let i=0;i<45;i++) {
      const y=rand()*77;
      rect(mx+(rand()-.5)*(13+y*.54),141+y,rand()*7+1,1,'#ffe1a152');
    }
    for(let i=0;i<19;i++) {
      const x=Math.round(rand()*w);
      rect(x,135,1+rand(),1,'#fdcd89');
      rect(x,140+rand()*3,1,1,'#facd927d');
    }
    for (const sign of [1,-1]) {
      const fromSide = x => sign===1 ? x : w-1-x;
      for (let i=0;i<edge*.52;i++) {
        const f = i/(edge*.52);
        const y = 154 - Math.round(8*f);
        rect(fromSide(i),128+f*17,1,y-128-f*17,'#1f304b');
        if(i%3===0) pine(fromSide(i),y-3,Math.round((1-f)*(rand()*30+17)+2),'#1f304b');
      }
    }

    // The sleeping calico uses the same sprite as the photo album.
    if (edge>67) {
      const dock = Math.min(103,Math.round(edge*.8));
      for(let x=w-dock+4;x<w;x+=28) {
        rect(x,214,6,37,'#20243c');
        rect(x-1,210,8,6,'#393248');
      }
      rect(w-dock,203,dock,16,'#33283e');
      for(let x=w-dock+1;x<w;x+=11) {
        rect(x,204,10,9,'#745463');
        rect(x,204,10,1,'#b88379');
        rect(x,209+rand()*3,rand()*6+1,1,'#543f55');
      }
      ctx.drawImage(cat,w-dock+6,172,40,40);
    }
    for(let x=0;x<w;x++) {
      const y=234+Math.sin(x*.035)*5+Math.sin(x*.12)*2;
      rect(x,y,1,256-y,'#181f36');
      if(rand()>.34) continue;
      const h=Math.floor(rand()*21);
      for(let j=0;j<h;j++) rect(x+j*j*.012-1,y-j,1,2,'#181f36');
      if(h>17) rect(x+h*h*.012-2,y-h-5,3,7,'#312b40');
      if(rand()>.81) {
        const fy=y-6-rand()*39;
        disk(x,fy,2,'#ffcc6826');
        rect(x,fy,1,1,'#ffdf8c');
      }
    }
  };
  new ResizeObserver(draw).observe(canvas);
  draw();
}
