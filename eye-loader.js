/* eye-loader.js
 * Self-contained animated ASCII eye loader. Vanilla JavaScript; no dependencies.
 * Install early in <head>: <script src="eye-loader.js"></script>
 */
(function () {
  "use strict";

  var win = window, doc = document, root = doc.documentElement;
  var config = Object.assign({ speed: 1, once: true, bg: "#0b090c", pink: "#ff5fa2" }, win.EyeLoaderConfig || {});
  var RAMP = " .`-':,_^=;><+!rc*/z?sLTv)J7(|Fi{C}fI31tlu[neoZ5Yxjya]2ESwqkP6h9d4VpOGbUAKXHm8RD#$Bg0MNWQ%&@";
  var reduced = false;
  try { reduced = win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (_) {}
  var storageKey = "eye-loader-seen";
  var alreadySeen = false;
  try { alreadySeen = !!win.sessionStorage.getItem(storageKey); } catch (_) {}
  var active = false, destroyed = false, raf = 0, startTime = 0, lastFlicker = 0;
  var canvas, ctx, off, offCtx, cover, resizeHandler, keyHandler, clickHandler;
  var originalOverflow = root.style.overflow;
  var W = 0, H = 0, dpr = 1, cols = 0, rows = 0;
  var cellW = 8, cellH = 12, eyeUnit = 1, particles = [], sparkles = [];
  var dissolveImage = null, dissolveStart = 0, dissolveDuration = 1.3, blocks = [], blockSize = 12;
  var startedDissolve = false, doneEventSent = false;
  var pink = parseHex(config.pink) || [255,95,162];

  function parseHex(hex) {
    if (typeof hex !== "string") return null;
    var h = hex.replace("#", "").trim();
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
  }
  function clamp(v,a,b) { return Math.max(a, Math.min(b,v)); }
  function mix(a,b,t) { return a + (b-a)*t; }
  function smooth(t) { t = clamp(t,0,1); return t*t*t*(t*(t*6-15)+10); }
  function cubic(t) { t = clamp(t,0,1); return t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2; }
  function rgba(c,a) { return "rgba("+Math.round(c[0])+","+Math.round(c[1])+","+Math.round(c[2])+","+clamp(a,0,1)+")"; }
  function colorScale(a,b,t) { return [mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]; }
  function rgbLuma(c) { return (.2126*c[0]+.7152*c[1]+.0722*c[2])/255; }
  function rand(a,b) { return a + Math.random()*(b-a); }

  function setup() {
    if (reduced || (config.once !== false && alreadySeen)) return;
    active = true;
    cover = doc.createElement("style");
    cover.textContent = "html,body{background:"+config.bg+"!important}html{overflow:hidden!important}";
    (doc.head || root).appendChild(cover);
    root.style.overflow = "hidden";

    canvas = doc.createElement("canvas");
    canvas.setAttribute("aria-hidden","true");
    canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:none;display:block;";
    (doc.body || root).appendChild(canvas);
    ctx = canvas.getContext("2d", { alpha: true });
    off = doc.createElement("canvas");
    offCtx = off.getContext("2d", { alpha: true });
    resize();
    resizeHandler = resize;
    win.addEventListener("resize", resizeHandler, { passive:true });
    keyHandler = function (e) { if (active && !startedDissolve) beginSkip(); };
    clickHandler = function () { if (active && !startedDissolve) beginSkip(); };
    doc.addEventListener("keydown", keyHandler, true);
    doc.addEventListener("pointerdown", clickHandler, true);
    startTime = performance.now();
    raf = requestAnimationFrame(frame);
    try { win.sessionStorage.setItem(storageKey, "1"); } catch (_) {}
  }

  function resize() {
    if (!canvas) return;
    W = Math.max(1, win.innerWidth); H = Math.max(1, win.innerHeight);
    dpr = Math.min(2, win.devicePixelRatio || 1);
    canvas.width = Math.round(W*dpr); canvas.height = Math.round(H*dpr);
    off.width = canvas.width; off.height = canvas.height;
    cols = Math.ceil(W/cellW); rows = Math.ceil(H/cellH);
    eyeUnit = Math.min(W*.40,H*.95);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    offCtx.setTransform(dpr,0,0,dpr,0,0);
    if (startedDissolve) prepareDissolve();
  }

  function phaseAt(t, a, duration) { return cubic((t-a)/duration); }
  function gazeAt(p) {
    var keys = [[0,0,0],[.12,0,0],[.24,-.42,.02],[.40,-.42,.02],[.50,.38,-.04],[.64,.38,-.04],[.74,-.12,-.16],[.86,-.12,-.16],[1,0,0]];
    for (var i=1;i<keys.length;i++) if (p <= keys[i][0]) {
      var u = (p-keys[i-1][0])/(keys[i][0]-keys[i-1][0]);
      return [mix(keys[i-1][1],keys[i][1],cubic(u)),mix(keys[i-1][2],keys[i][2],cubic(u))];
    }
    return [0,0];
  }
  function lidShape(x, openness) {
    var ex = x/.86;
    var top = .52*Math.pow(Math.max(0,1-Math.pow(ex-.1,2)/1.05),.62)*(1-.15*Math.max(0,ex));
    var bottom = .34*Math.pow(Math.max(0,1-Math.pow(ex+.14,2)/1.1),.8);
    return [top*openness + .06*ex, -bottom*openness + .06*ex];
  }
  function insideEye(x,y,open) {
    var lids = lidShape(x,open);
    return Math.abs(x) <= 1 && y <= lids[0] && y >= lids[1];
  }
  function eyePixel(x,y,open,gx,gy,time,zoom,morph) {
    var zx = x/zoom, zy = y/zoom;
    var lids = lidShape(zx,open);
    var top = lids[0], bottom = lids[1];
    var inside = Math.abs(zx)<=1 && zy<=top && zy>=bottom;
    var edge = Math.max(0,1-Math.pow(zx,2));
    var skinDist = Math.min(Math.abs(zy-top),Math.abs(zy-bottom));
    var col = [150,100,115], b = 0, alpha = 0;
    if (inside) {
      var sclera = Math.max(0,1-Math.pow(zx,2)*.7-Math.pow(zy/.58,2)*.2);
      var corner = Math.pow(Math.abs(zx),2.4);
      b = .44 + .28*sclera - .18*corner;
      col = colorScale([190,165,178],[236,228,232],sclera);
      b -= .23*Math.exp(-Math.max(0,top-zy)*12);
      b -= .10*Math.exp(-Math.max(0,zy-bottom)*18);
      var dx=zx-gx, dy=zy-gy, r=Math.sqrt(dx*dx+dy*dy);
      var irisR=.37*(1+.012*Math.sin(time*2));
      var pMorph=morph;
      var pExp=mix(2,.5,pMorph), shape=Math.pow(Math.abs(dx),pExp)+Math.pow(Math.abs(dy),pExp);
      var irisInside = pMorph < .999 ? shape < Math.pow(irisR,pExp) : shape < Math.pow(.36,pExp);
      if (irisInside) {
        var angle=Math.atan2(dy,dx), fiber=(Math.sin(angle*37)+.55*Math.sin(angle*71+1.2)+.25*Math.sin(angle*113+2.1))/1.8;
        var radial=clamp(r/irisR,0,1);
        var ring=Math.exp(-Math.pow((radial-.60)/.075,2));
        var darkEdge=clamp((radial-.82)/.18,0,1);
        var inner=clamp((.25-radial)/.2,0,1);
        var irisCol=colorScale([255,196,224],pink,clamp(radial*.9 + .13*fiber,0,1));
        irisCol=colorScale(irisCol,[120,20,70],darkEdge*.9);
        irisCol=colorScale(irisCol,[255,196,224],ring*.45 + Math.max(0,dy)*.25);
        irisCol=colorScale(irisCol,[120,20,70],inner*.55);
        b=.68 + .16*fiber + ring*.16 - darkEdge*.3 + Math.max(0,dy)*.2;
        col=irisCol;
        var pupilR=.37*irisR*(1-.95*pMorph)*(1+.035*Math.sin(time*1.3));
        if (r < pupilR) { col=[28,12,24]; b=.12; }
        if (pMorph < .12 && ((dx+.13)*(dx+.13)+(dy+.13)*(dy+.13)<.004 || (dx-.16)*(dx-.16)+(dy-.14)*(dy-.14)<.001)) { col=[255,255,255]; b=1; }
      }
      alpha=1;
    } else {
      var skinZone = Math.exp(-Math.pow(skinDist/.24,2));
      b=.12 + .30*skinZone + .10*edge;
      col=colorScale([35,25,35],[150,100,115],skinZone);
      alpha=clamp(.25+skinZone*.75,0,1);
    }
    // Lash base and lid crease add definition around the almond silhouette.
    var lash=Math.abs(zy-top)<.018 && Math.abs(zx)<.99;
    if (lash) { col=[48,22,39]; b=.18; alpha=1; }
    var crease=Math.abs(zy-(top+.095))<.012 && Math.abs(zx)<.88 && !inside;
    if (crease) { col=[105,58,83]; b=.28; alpha=.9; }
    // Morph turns the iris into a four-point star and washes away the eye.
    if (morph>0) {
      var fade=1-morph;
      col=colorScale(col,[255,255,255],morph*.45);
      b=mix(b,.98,morph*.6);
      alpha*=fade;
      var sx=Math.abs(zx-gx), sy=Math.abs(zy-gy);
      var star=(sx<.025 && sy<.36) || (sy<.025 && sx<.36) || (sx+sy<.31 && sx>.02 && sy>.02);
      if (star && morph>.35) { col=colorScale(pink,[255,255,255],clamp((morph-.35)/.65,0,1)); b=.95; alpha=Math.max(alpha,morph); }
    }
    return {b:clamp(b,0,1),c:col,a:alpha};
  }

  function drawAscii(t, openness, gaze, zoom, morph, alphaAll) {
    offCtx.clearRect(0,0,W,H);
    offCtx.fillStyle=config.bg; offCtx.fillRect(0,0,W,H);
    offCtx.font='600 11px ui-monospace, Menlo, Consolas, monospace';
    offCtx.textBaseline="top";
    var cx=W/2, cy=H/2;
    var gx=gaze[0], gy=gaze[1];
    var blink=0;
    var blinkCenter=.45, blinkWidth=.12;
    var gp=(t-2.5)/2;
    if (gp>0 && gp<1) {
      var d=Math.abs(gp-blinkCenter);
      if (d<blinkWidth) blink=Math.sin((1-d/blinkWidth)*Math.PI/2);
    }
    var open=openness*(1-.96*blink);
    for (var r=0;r<rows;r++) {
      for (var c=0;c<cols;c++) {
        var x=(c+.5)*cellW, y=(r+.5)*cellH;
        var ex=(x-cx)/eyeUnit, ey=(y-cy)/eyeUnit;
        // The field fades in from the top, with sparse characters at first.
        var topReveal=clamp((t+.12-(y/H)*.55)/.5,0,1);
        var eye=eyePixel(ex,ey,open,gx,gy,t,zoom,morph);
        var ambient=Math.max(0,.035 + .035*Math.sin(c*12.9898+r*78.233));
        var brightness=Math.max(eye.b*eye.a,ambient)*alphaAll*topReveal;
        if (r%2===1) brightness*=.84;
        brightness=clamp(brightness+rand(-.08,.08),0,1);
        if (brightness<.035) continue;
        var idx=Math.floor(brightness*(RAMP.length-1));
        var color=eye.a>.1 ? eye.c : colorScale(pink,[255,255,255],brightness);
        offCtx.fillStyle=rgba(color,alphaAll*(.3+.7*brightness));
        offCtx.fillText(RAMP[idx],x,y);
      }
    }
    // Sparse lash marks along the upper edge, in the same character language.
    if (morph<.5 && open>.2) {
      offCtx.fillStyle=rgba([48,22,39],alphaAll*.8);
      for (var i=0;i<13;i++) {
        var lx=cx+(-.88+i*.146)*eyeUnit, ly=cy-.49*eyeUnit;
        offCtx.fillText(i%3===0?"\\":i%3===1?"|":"/",lx,ly);
      }
    }
  }

  function phaseValues(elapsed) {
    var s=Math.max(.05,Number(config.speed)||1);
    var t=elapsed/s;
    var fade=phaseAt(t,0,.5);
    var open=phaseAt(t,.5,1);
    var look=phaseAt(t,1.5,2);
    var zoom=phaseAt(t,3.5,1.3);
    var morph=phaseAt(t,3.5+1.3*.55,1.2);
    var sparkle=phaseAt(t,3.5+1.3*.55+1.2*.60,1.3);
    var dissolveAt=3.5+1.3*.55+1.2*.60+1.3;
    return {t:t,fade:fade,open:open,look:look,zoom:zoom,morph:morph,sparkle:sparkle,dissolveAt:dissolveAt};
  }

  function makeSparkles() {
    sparkles=[];
    var count=Math.max(18,Math.floor(W*H/8000));
    for (var i=0;i<count;i++) sparkles.push({x:rand(0,W),y:rand(0,H),size:Math.pow(Math.random(),2)*48+7,phase:rand(0,Math.PI*2),born:rand(.05,.85),burst:false});
    sparkles.push({x:W/2,y:H/2,size:Math.min(eyeUnit*.72,180),phase:0,born:0,center:true,burst:false});
  }

  function prepareDissolve() {
    blocks=[];
    makeSparkles();
    for (var y=0;y<H;y+=blockSize) for (var x=0;x<W;x+=blockSize) {
      var nearest=Infinity, owner=null;
      for (var i=0;i<sparkles.length;i++) {
        var sp=sparkles[i], d=Math.hypot(x+blockSize/2-sp.x,y+blockSize/2-sp.y)/(Math.max(22,sp.size)*2.6);
        if (d<nearest) { nearest=d; owner=sp; }
      }
      blocks.push({x:x,y:y,delay:clamp(nearest*.52+Math.random()*.15,0,1),owner:owner,cleared:false});
    }
  }

  function startDissolve(now) {
    if (startedDissolve) return;
    startedDissolve=true; dissolveStart=now; prepareDissolve();
    canvas.style.pointerEvents="none";
    root.classList.add("eye-loaded");
  }
  function beginSkip() {
    if (!active || startedDissolve) return;
    startDissolve(performance.now());
  }

  function spawnPixel(x,y,color,size,bright) {
    var pieces=bright>.78 ? 4 : 1;
    for (var i=0;i<pieces;i++) {
      var sz=size/(pieces===4?2:1);
      particles.push({x:x+(pieces===4?(i%2)*sz:0),y:y+(pieces===4?Math.floor(i/2)*sz:0),vx:rand(-100,100),vy:rand(-250,-70),g:900,life:rand(.65,1),age:0,size:sz,color:color});
    }
  }
  function drawParticles(dt) {
    for (var i=particles.length-1;i>=0;i--) {
      var p=particles[i]; p.age+=dt; p.vy+=p.g*dt; p.x+=p.vx*dt; p.y+=p.vy*dt;
      if (p.age>=p.life) { particles.splice(i,1); continue; }
      ctx.fillStyle=rgba(p.color,1-p.age/p.life); ctx.fillRect(p.x,p.y,p.size,p.size);
    }
  }

  function renderDissolve(now) {
    var elapsed=(now-dissolveStart)/1000, p=clamp(elapsed/dissolveDuration,0,1);
    ctx.clearRect(0,0,W,H);
    // The canvas itself is the remaining cover. Cleared blocks reveal the page below.
    ctx.fillStyle=config.bg; ctx.fillRect(0,0,W,H);
    for (var i=0;i<blocks.length;i++) {
      var b=blocks[i], turn=clamp((p-b.delay*.78)/.22,0,1);
      if (!b.cleared && turn>0) {
        b.cleared=true;
        // Estimate the block's former eye/character colour and luminance.
        var ex=(b.x+b.x/2-W/2)/eyeUnit, ey=(b.y+b.y/2-H/2)/eyeUnit;
        var sample=eyePixel(ex,ey,1,0,0,0,1,1);
        var color=sample.c, lum=rgbLuma(color);
        if (lum>.32) spawnPixel(b.x,b.y,color,blockSize,lum);
      }
      if (!b.cleared) ctx.fillRect(b.x,b.y,blockSize,blockSize);
    }
    // Sparkles twinkle while the wave passes; each bursts once when reached.
    sparkles.forEach(function(sp) {
      var dist=Math.hypot(sp.x-W/2,sp.y-H/2)/Math.max(W,H);
      var reach=clamp((p-(sp.born*.35+dist*.18))/.12,0,1);
      if (reach>0 && !sp.burst) {
        sp.burst=true;
        for (var k=0;k<8;k++) spawnPixel(sp.x+rand(-8,8),sp.y+rand(-8,8),k%2?pink:[255,255,255],rand(2,5),.9);
      }
      if (!sp.burst) {
        var tw=.5+.5*Math.sin(elapsed*8+sp.phase);
        ctx.save(); ctx.shadowBlur=sp.size*.55; ctx.shadowColor=rgba(pink,.9);
        ctx.fillStyle=rgba(colorScale(pink,[255,255,255],clamp(p*.8,0,1)),(1-p)*(.35+.65*tw));
        ctx.font="600 "+Math.max(7,sp.size*(.6+.4*tw))+"px ui-monospace, monospace";
        ctx.fillText("✦",sp.x,sp.y); ctx.restore();
      }
    });
    // A few brief horizontal glitch slices during the first 60%.
    if (p<.6) for (var g=0;g<3;g++) {
      var gy=Math.floor((g*97+elapsed*173)%Math.max(1,H));
      var gh=rand(2,7), shift=rand(-22,22);
      ctx.drawImage(canvas,0,gy,canvas.width,Math.max(1,Math.floor(gh*dpr)),shift,gy, W,gh);
    }
    drawParticles(1/60);
    if (p>=1 && particles.length===0) finish();
  }

  function frame(now) {
    if (!active || destroyed) return;
    var elapsed=(now-startTime)/1000, v=phaseValues(elapsed);
    if (!startedDissolve && v.t>=v.dissolveAt) startDissolve(now);
    if (startedDissolve) {
      renderDissolve(now);
    } else {
      var gaze=v.look>0 ? gazeAt(v.look) : [0,0];
      var zoom=1+.9*v.zoom;
      var morph=v.morph;
      var overallAlpha=v.fade;
      drawAscii(v.t,v.open>0 ? (.04+.96*v.open) : .04,gaze,zoom,morph,overallAlpha);
      ctx.clearRect(0,0,W,H);
      ctx.drawImage(off,0,0,W,H);
      if (cover && v.fade>.01) { cover.remove(); cover=null; }
      if (v.sparkle>0) {
        // Small star glyphs appear over the eye before the dissolve.
        if (!sparkles.length) makeSparkles();
        sparkles.forEach(function(sp) {
          var tw=.5+.5*Math.sin(now/170+sp.phase);
          ctx.save(); ctx.shadowBlur=sp.size*.45; ctx.shadowColor=rgba(pink,.8);
          ctx.fillStyle=rgba(colorScale(pink,[255,255,255],v.sparkle),v.sparkle*(.25+.75*tw));
          ctx.font="600 "+Math.max(7,sp.size*(.55+.45*tw))+"px ui-monospace, monospace";
          ctx.fillText("✦",sp.x,sp.y); ctx.restore();
        });
      }
    }
    raf=requestAnimationFrame(frame);
  }

  function finish() {
    if (destroyed) return;
    destroyed=true; active=false;
    if (raf) cancelAnimationFrame(raf);
    if (canvas) canvas.remove();
    if (cover) cover.remove();
    if (resizeHandler) win.removeEventListener("resize",resizeHandler);
    if (keyHandler) doc.removeEventListener("keydown",keyHandler,true);
    if (clickHandler) doc.removeEventListener("pointerdown",clickHandler,true);
    root.style.overflow=originalOverflow;
    if (!root.classList.contains("eye-loaded")) root.classList.add("eye-loaded");
    if (!doneEventSent) {
      doneEventSent=true;
      doc.dispatchEvent(new CustomEvent("eyeloader:done"));
    }
  }

  function replay() {
    if (active) return;
    destroyed=false; doneEventSent=false; startedDissolve=false; particles=[]; sparkles=[]; blocks=[];
    originalOverflow=root.style.overflow;
    setup();
  }
  function skip() { beginSkip(); }

  // The sole public API.
  win.EyeLoader = { replay: replay, skip: skip };
  setup();
})();
