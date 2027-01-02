(() => {
'use strict';
const filters=['all','letters','figures','signs'];
const names=['All','Letters','Figures','Punctuation & signs'];
const group=e=>e.category==='letter'?1:e.category==='figure'?2:3;
const symbols={Understood:'OK',Error:'ERR','Invitation to transmit':'INV',Wait:'WAIT',
  'End of work':'END','Starting signal':'GO',"'":'’','-':'−','"':'“”'};
const captions={':':'Colon or division','?':'Question or request to repeat',
  '-':'Hyphen, dash or subtraction','/':'Fraction bar or division','"':'Quotation marks',
  '+':'Cross or addition','×':'Multiplication','@':'Commercial at'};
const symbol=e=>symbols[e.label]||e.label;
function caption(e){
  const s=(e.category!=='prosign'&&e.aliases[0])||e.label;
  return captions[e.label]||s[0].toUpperCase()+s.slice(1);
}

// Keep each logical prefix, including junctions with no visible badge.
// The figure rails share an 80-unit column grid across all four side branches.
function figures(points){
  for(const p of points.values()){
    const c=p.code;
    if(!c){p.x=480;p.y=400;continue;}
    const left=c[0]==='.';
    const shared=c.split(left?'-':'.')[0].length;
    p.x=(left?76:884)+(left?1:-1)*(c.length-shared)*80;
    p.y=400-shared*64;
  }
  return {points,width:960,height:445};
}
// Give each leaf its own column. Forks share the outer rail of their
// subtree, so each inner branch can turn once without crossing its siblings.
function circuit(points,overview){
  const margin=overview?38:56,step=overview?62:96;
  let leaf=0;
  function allocate(c){
    const p=points.get(c);
    if(!p) return;
    const left=allocate(c+'.'),right=allocate(c+'-');
    if(!left&&!right) p.lo=p.hi=margin+step*leaf++;
    else{
      p.lo=(left||right).lo;
      p.hi=(right||left).hi;
    }
    return p;
  }
  allocate('');
  const width=2*margin+step*(leaf-1);
  // In All, the first turn leaves Press horizontally. The next four
  // 80-unit steps clear the focus rings even at 85% vertical pitch.
  const rows=[520,468,388,308,228,148,34];
  for(const p of points.values()){
    const n=p.code.length;
    p.x=!n?width/2:p.code[0]==='.'?p.lo:p.hi;
    if(overview){
      // Keep two unlabeled junctions between 5 and ERR on the same rail.
      p.y=p.code==='......'?100:p.code==='.......'?82:rows[Math.min(n,6)];
    }else{
      p.y=n<6?600-70*n:70+(8-n)*(p.code==='.'.repeat(n)?60:0);
    }
  }
  return {points,width,height:overview?rows[0]+48:650};
}
function build(root,i){
  function pack(node){
    if(!node) return [];
    const l=pack(node.dot),r=pack(node.dash);
    const labels=node.labels.filter(e=>!i||group(e)===i);
    if(!labels.length&&!l.length&&!r.length) return [];
    if(i===1){
      let d=!l.length||!r.length?18:24;
      for(const a of l) for(const b of r){
        if(a.code.length===b.code.length) d=Math.max(d,(a.x-b.x+62)/2);
      }
      for(const p of l) p.x-=d;
      for(const p of r) p.x+=d;
    }
    return [{code:node.code,labels,x:0},...l,...r];
  }
  const band=pack(root),points=new Map(band.map(p=>[p.code,p]));
  if(i===2) return figures(points);
  if(i===0||i===3) return circuit(points,i===0);
  // Widen forks before straightening the single-child U–F–É and R–L runs.
  const offset=42-Math.min(...band.map(p=>p.x));
  for(const p of band) p.x=(p.x+offset)*1.36;
  for(const p of band){
    const children=[points.get(p.code+'.'),points.get(p.code+'-')].filter(Boolean);
    if(children.length!==1) continue;
    const child=children[0],dx=p.x-child.x;
    for(const q of band) if(q.code.startsWith(child.code)) q.x+=dx;
  }
  const xs=band.map(p=>p.x),min=Math.min(...xs);
  const height=Math.max(...band.map(p=>p.code.length))*69+84;
  for(const p of band){
    p.x+=52-min;
    p.y=height-42-p.code.length*69;
  }
  return {points,width:Math.max(...xs)-min+104,height};
}

// Precompute the location on each connector as a fraction of path length.
// During motion the signal slides along its own line, including around bends.
function anchors({points},overview){
  for(const [c,p] of points){
    if(!c) continue;
    const parent=points.get(c.slice(0,-1));
    const h=Math.abs(p.x-parent.x),v=parent.y-p.y;
    p.bend=h&&v?1:0;
    // Keep a visible length of rail on both sides of a signal. A dash needs
    // more clearance along a horizontal rail than across a vertical one.
    const dot=c.endsWith('.');
    p.r=dot?10:15;
    if(overview){
      if(c.startsWith('......')){
        // Space the final three dots evenly, 40 units clear of either badge.
        p.f=parent.labels.length?5/6:p.labels.length?1/6:.5;
        p.r=6.25;
        continue;
      }
      p.r=dot?8:h?11:6;
    }
    const start=!parent.code?50:parent.labels.length?22:0;
    const end=p.labels.length?21:0;
    if(h-start>=34) p.f=(h+start)/(2*(h+v));
    else p.f=(h+(v+(h?0:start)-end)/2)/(h+v);
  }
}
// In portrait the two first-mark branches can each use the full width.
// Keep the bounds with the pose so redirects interpolate the same projection.
function bounds({points},letters){
  const span=side=>{
    const xs=[...points.values()].filter(p=>p.code.startsWith(side)).map(p=>p.x);
    const lo=Math.min(...xs),hi=Math.max(...xs);
    return {center:(lo+hi)/2,width:hi-lo};
  };
  const dot=span('.'),dash=span('-');
  // After folding, center the two ABC forks on Press without moving the
  // outer columns. Keep their offsets in the pose for reversals and redirects.
  return {dot:dot.center,dash:dash.center,
    dotShift:letters?dot.center-points.get('.').x:0,
    dashShift:letters?dash.center-points.get('-').x:0,
    width:Math.max(dot.width,dash.width)+72,
    rise:points.get('').y-Math.min(...[...points.values()].map(p=>p.y))};
}
function blend(a,b,mix){
  return {dot:mix(a.dot,b.dot),dash:mix(a.dash,b.dash),
    dotShift:mix(a.dotShift,b.dotShift),dashShift:mix(a.dashShift,b.dashShift),
    width:mix(a.width,b.width),rise:mix(a.rise,b.rise)};
}
const instances=new WeakMap();
let serial=0;
function mount(container,{onSelect,pressKey:key}={}){
  const doc=container.ownerDocument,view=doc.defaultView;
  instances.get(container)?.dispose();
  const stage=doc.createElement('div'),port=container;
  const paper='morse-paper-'+ ++serial;
  stage.className='tree-stage';
  stage.innerHTML=`<svg role="group" aria-label="Morse code. Left for dot, right for dash, down to undo, Home for Press." xmlns="http://www.w3.org/2000/svg">
<defs><pattern id="${paper}" width="20" height="20" patternUnits="userSpaceOnUse">
<circle cx="10" cy="10" r="1" fill="#e7eee9"/></pattern></defs>
<rect width="100%" height="100%" fill="url(#${paper})"/>
<g class="lines" aria-hidden="true"></g><g class="nodes" text-anchor="middle" font-weight="700"></g>
</svg>`;
  const home=doc.createComment('Press');
  key.before(home);
  stage.prepend(key);
  port.append(stage);
  const layouts=filters.map((_,i)=>build(globalThis.Morse.root,i)),all=layouts[0].points;
  layouts.forEach((layout,i)=>{anchors(layout,i===0);layout.bounds=bounds(layout,i===1);});
  const svg=stage.querySelector('svg'),lines=svg.querySelector('.lines'),nodes=svg.querySelector('.nodes');
  const ink='#153547',teal='#006e64',red='#bc3f2b',gold='#ffc756',blue='#254ad2';
  const caps=[1760,1370,1050,1536];
  let mode=0,current='',disposed=false,preferred=0;
  function attrs(el,obj){
    for(const name in obj) el.setAttribute(name,obj[name]);
  }
  function el(parent,tag,obj,text){
    const item=doc.createElementNS(svg.namespaceURI,tag);
    attrs(item,obj);
    if(text!==undefined) item.textContent=text;
    parent.append(item);
    return item;
  }
  function navigate(e,c){
    if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||e.isComposing) return;
    const next={ArrowLeft:c+'.',ArrowRight:c+'-',ArrowDown:c.slice(0,-1),Home:''}[e.key];
    const commit=c!==''&&(e.key==='Enter'||e.key===' ');
    if(!commit&&typeof next!=='string') return;
    e.preventDefault();
    if(!commit||!e.repeat) activate(commit?c:next,commit);
  }
  const fromKey=e=>navigate(e,'');
  key.addEventListener('keydown',fromKey);
  for(const [c,p] of all){
    if(!c) continue;
    p.edge=el(lines,'g',{'data-path':c});
    p.line=el(p.edge,'path',{fill:'none','stroke-linejoin':'round','stroke-linecap':'round'});
    p.pad=el(p.edge,'circle',{class:'backing'});
    p.mark=c.endsWith('.')?el(p.edge,'circle',{r:4.6}):el(p.edge,'rect',{width:16,height:4.8,rx:2});
    const g=p.g=el(nodes,'g',{class:'node','data-code':c});
    p.title=el(g,'title',{});
    p.ring=el(g,'rect',{x:-25,y:-26,width:50,height:52,class:'ring',fill:'transparent'});
    g.onclick=()=>activate(c,true);
    g.onkeydown=e=>navigate(e,c);
  }
  function paint(p,entries){
    if(p.shown===entries) return;
    const previous=p.shown;
    p.shown=entries;
    // A compact layout often keeps exactly the same glyph and spoken label.
    if(desktop&&previous?.length===entries.length&&previous.every((e,i)=>e===entries[i])) return;
    const {g,ring,code:c}=p;
    while(g.lastChild!==ring) g.lastChild.remove();
    const spoken=[...c].map(s=>s==='.'?'dot':'dash').join(' ');
    const labels=entries.map(e=>names[group(e)]+' · '+caption(e)).join(' / ');
    p.title.textContent=labels?labels+'  '+spoken:'Prefix '+spoken;
    g.setAttribute('aria-label',p.title.textContent);
    g.classList.toggle('junction',!entries.length);
    g.setAttribute('role',entries.length?'button':'group');
    if(!entries.length) return;
    const rect=(w,h,rx,fill)=>el(g,'rect',{x:-w/2,y:-h/2,width:w,height:h,rx,fill});
    const txt=(s,size,fill,y=0)=>el(g,'text',{y:y+size*.35,'font-size':size,fill},s);
    const category=group(entries[0]);
    ring.setAttribute('rx',entries.length===1&&category===1?26:14);
    const s=symbol(entries[0]);
    if(entries.length===2){
      rect(42,47,10,teal);
      txt(s,20,'white',-8);
      txt(symbol(entries[1]),s==='X'?19:12,'white',11);
    }else if(category===1){rect(41,41,21,teal);txt(s,22,'white');}
    else if(category===2){rect(41,41,8,gold);txt(s,22,ink);}
    else{
      rect(44,40,12,red);
      txt(s,s.length>2?13:s==='OK'?16:24,'white',s==='.'?-6:s===','?-3:['’','“”'].includes(s)?1:0);
    }
  }
  // An elbow is part of an existing segment and never creates a signal.
  function place(p,x,y,u,v,f,bend,r,scale=1){
    if(fold){
      const upper=p.code[0]==='.',dir=upper?-1:1;
      const dx=fold.x-(upper?fold.dot:fold.dash);
      const shift=upper?fold.dotShift:fold.dashShift;
      x+=dx;
      y=fold.y+dir*(fold.gap+(fold.root-y)*fold.unit);
      if(p.code.length===1){
        x+=shift;
        u=fold.x;v=fold.y;
      }else{
        u+=dx;
        if(p.code.length===2) u+=shift;
        v=fold.y+dir*(fold.gap+(fold.root-v)*fold.unit);
      }
    }
    if(wide){
      x*=wide.sx;
      u*=wide.sx;
      y=wide.root+(y-wide.root)*wide.sy;
      v=wide.root+(v-wide.root)*wide.sy;
    }
    p.g.setAttribute('transform','matrix('+scale+' 0 0 '+scale+' '+x+' '+y+')');
    const a=u+(x-u)*bend;
    attrs(p.line,{d:'M'+u+' '+v+(bend?' H'+a:'')+' L'+x+' '+y});
    const run=Math.abs(a-u),tail=Math.hypot(x-a,y-v);
    let at=(run+tail)*f;
    if(fold&&p.code.length===1){
      // Interpolate the signal along the elbow from the key's lower/upper
      // edge to its side. Keep it clear even while Press stays finger-sized.
      const across=(run+fold.halfKey)/2;
      const along=run+tail*(.5+(fold.halfHeight-21)/(2*Math.abs(v-y)));
      at=along+(across-along)*smooth((run-fold.halfKey-14)/50);
    }
    const head=at<run;
    const z=head?at/run:(at-run)/(tail||1);
    const cx=head?u+(a-u)*z:a+(x-a)*z,cy=head?v:v+(y-v)*z;
    attrs(p.pad,{cx,cy});
    if(p.ar!==r){
      p.pad.setAttribute('r',r);
      p.ar=r;
    }
    attrs(p.mark,p.code.endsWith('.')?{cx,cy}:{x:cx-8,y:cy-2.4});
  }
  const shell=container.closest('main')||container;
  let fold=null,wide=null;
  let desktop=null;
  function frame(w,h,cap,x,y,box,moving=false){
    // Half the width change lands on each side. Align both margins to
    // WebKit's 1/64 CSS pixel grid without snapping to entire pixels.
    shell.style.setProperty('--tree-cap',Math.round(cap*32)/32+'px');
    // At rest, retain the browser's exact approved sizing. During the morph,
    // do not read a freshly resized, integer-rounded clientWidth every frame.
    const cached=moving&&desktop;
    const px=cached?cap-desktop.inset:Math.max(1,port.clientWidth);
    const fit=!cached&&view.getComputedStyle?.(port).getPropertyValue('--tree-fit').trim();
    if(!moving){
      const available=shell.parentElement?.clientWidth||doc.body.clientWidth||view.innerWidth;
      desktop=!fit&&available&&px>1?{available,inset:Math.min(available,cap)-px}:null;
    }
    let scale=px/w,top=0;
    fold=wide=null;
    if(fit==='portrait'){
      // Leave room for a 44px key and keep badges out of adjacent rows.
      const height=Math.max(1,port.clientHeight);
      w=box.width;
      scale=Math.min(px/w,Math.max(1,height/2-20)/(.85*box.rise+36));
      h=height/scale;
      const gap=20/scale;
      fold={...box,x:w/2,y:h/2,root:y,gap,unit:(h/2-gap-36)/box.rise,
        halfKey:Math.max(50,38/scale),halfHeight:Math.max(21.5,22/scale)};
      // A classic scrollbar can engage portrait CSS on a narrow desktop.
      if(view.innerWidth>740) fold.dotShift=fold.dashShift=0;
      x=fold.x;y=fold.y;
    }else if(fit==='landscape'){
      // Use the full width on short screens. Only compress row spacing,
      // never the badge shapes, and keep the bottom of Press in the stage.
      const available=Math.max(1,port.clientHeight-29);
      scale=Math.min(scale,available/(.85*box.rise+36));
      const above=Math.min(box.rise+36,available/scale);
      wide={sx:px/(scale*w),sy:(above-36)/box.rise,root:y};
      w=px/scale;
      x*=wide.sx;
      top=y-above;
      y=above;
      h=above+29/scale;
    }
    svg.setAttribute('viewBox','0 '+top+' '+w+' '+h);
    stage.style.width=(fold?w*scale:px)+'px';
    stage.style.height=h*scale+'px';
    key.style.left=100*x/w+'%';
    key.style.top=100*y/h+'%';
    stage.style.setProperty('--unit',scale+'px');
  }
  function size(){
    const {points,width,height,bounds}=layouts[mode],origin=points.get('');
    frame(width,height,caps[mode],origin.x,origin.y,bounds);
    for(const [c,q] of points){
      if(!c) continue;
      const parent=points.get(c.slice(0,-1));
      place(all.get(c),q.x,q.y,parent.x,parent.y,q.f,q.bend,q.r);
    }
  }
  function finish(i){
    mode=i;
    const {points}=layouts[i];
    for(const [c,p] of all){
      if(!c) continue;
      const q=points.get(c);
      p.g.style.display=p.edge.style.display=q?'':'none';
      if(!q) continue;
      paint(p,q.labels);
    }
    size();
    highlight(points.has(current)?current:'');
  }
  // The host owns confirmation and playback. Block user navigation only;
  // trace() must still be able to draw each mark and the native key stays separate.
  let selectionEnabled=true;
  function updateTabStop(p){
    p.g.setAttribute('tabindex',selectionEnabled&&p.shown?.length?0:-1);
  }
  function setSelectionEnabled(enabled){
    if(disposed||enabled===selectionEnabled) return;
    selectionEnabled=enabled;
    svg.setAttribute('aria-disabled',String(!enabled));
    if(request) return; // The transition restores tab stops when it settles.
    for(const p of all.values()) if(p.code) updateTabStop(p);
  }
  function highlight(c){
    current=c;
    for(const [code,p] of all){
      if(!code) continue;
      const hit=code===c,on=c.startsWith(code);
      p.g.classList.toggle('chosen',hit);
      updateTabStop(p);
      attrs(p.line,{stroke:on?blue:'#94abae','stroke-width':on?4:2.5});
      p.edge.setAttribute('fill',on?blue:ink);
    }
  }

  // All routes keep the reversible timeline. Compact pairs share one morph.
  const reduced=view.matchMedia('(prefers-reduced-motion: reduce)');
  const cue=300,end=cue+1150;
  let target=0,branch=0,phase=0,request=0,previous=0;
  function smooth(t){
    t=Math.max(0,Math.min(1,t));
    return t*t*(3-2*t);
  }
  function limit(i){
    return Math.min(desktop?.available||view.innerWidth,caps[i]);
  }
  // Use one easing curve in screen pixels. Weight logical coordinates by
  // each endpoint's scale so both width and height follow that same curve,
  // including when redirecting from a partially morphed pose.
  function motion(from,startCap,i,progress){
    const endCap=limit(i),cap=startCap+(endCap-startCap)*progress;
    if(clearance){
      // The host clears the displayed signal immediately after filter().
      // Release that space along the same curve instead of jumping a row.
      remaining=clearance*(source||!mode?1-progress:progress);
      stage.style.marginBottom=remaining+'px';
    }
    if(!desktop) return {cap,t:progress};
    const start=(startCap-desktop.inset)/from.width;
    const end=(endCap-desktop.inset)/layouts[i].width;
    return {cap,t:progress*end/((1-progress)*start+progress*end)};
  }
  let glow=0,clearance=0,remaining=0;
  function tween(i,ms,elapsed=0){
    const {cap,t}=motion(layouts[0],limit(0),i,smooth((ms-cue)/(end-cue)));
    // Geometry reverses. Emphasis belongs only to the incoming category.
    // A reversal during its cue can fade the existing light, never raise it.
    const pulse=smooth(ms/100)*(1-smooth((ms-175)/335));
    glow=target===i?Math.min(pulse,glow+elapsed/65):Math.max(0,glow-elapsed/90);
    const mix=(a,b)=>a+(b-a)*t;
    const layout=layouts[i];
    const ghost=1-smooth(ms/cue);
    // During the stationary cue only the highlight and opacity change.
    const held=desktop&&t===0&&viewport?.overview;
    const mid=4*t*(1-t);
    illuminate(i,glow);
    for(const [c,p] of all){
      const q=layout.points.get(c);
      p.ax=q?mix(p.x,q.x):p.x;
      p.ay=q?mix(p.y,q.y):p.y;
      if(!c){
        if(!held) movingFrame(layouts[0],layout,cap,mix,t===0);
        continue;
      }
      // Once a branch has faded, its descendants are also absent. Leave its
      // SVG geometry alone until the fade reverses or another route needs it.
      if(desktop&&!q&&t>0){
        p.g.style.opacity=p.edge.style.opacity=0;
        continue;
      }
      const parent=all.get(c.slice(0,-1)),hit=q&&q.labels.length;
      // Leave the rotating figure arms clear of the badge during travel.
      const f=mix(p.f,q?.f??p.f)-(i===2&&hit ? .07*mid : 0);
      if(!held) movingPoint(p,parent,f,mix(p.bend,q?.bend??p.bend),mix(p.r,q?.r??p.r),1-.20*mid);
      paint(p,!ghost&&q?q.labels:p.labels);
      p.g.classList.toggle('halo',!!hit&&glow>.001);
      p.g.style.opacity=hit?1:ghost;
      p.edge.style.opacity=q?1-.22*glow:ghost;
    }
  }
  let source=null,viewport;
  function movingPoint(p,parent,f,bend,r,size){
    p.af=f;
    p.ab=bend;
    p.size=size;
    place(p,p.ax,p.ay,parent.ax,parent.ay,f,bend,r,size);
  }
  function movingFrame(from,to,cap,mix,overview){
    const origin=all.get('');
    const width=mix(from.width,to.width),height=mix(from.height,to.height);
    const bounds=blend(from.bounds,to.bounds,mix);
    viewport={width,height,cap,overview,bounds};
    frame(width,height,cap,origin.ax,origin.ay,bounds,true);
  }
  // Redirect from the last rendered pose, even when the click arrives before
  // the preceding request gets another animation frame.
  function capture(){
    if(!request) return {...layouts[mode],cap:limit(mode)};
    const points=new Map();
    for(const [c,p] of all){
      if(!c){points.set(c,{x:p.ax,y:p.ay});continue;}
      if(!Number(p.edge.style.opacity)) continue;
      points.set(c,{x:p.ax,y:p.ay,labels:p.shown,f:p.af,bend:p.ab,r:p.ar,size:p.size,
        opacity:Number(p.g.style.opacity),edgeOpacity:Number(p.edge.style.opacity)});
    }
    return {...viewport,points};
  }
  function illuminate(i,amount){
    const color=['0,0,0','0,214,158','255,184,0','255,78,52'][i];
    svg.style.setProperty('--glow','rgba('+color+','+amount+')');
  }
  // A direct switch keeps the common Morse prefixes connected. Each side
  // branch travels with its nearest common ancestor as it recedes or opens.
  function compact(from,u){
    // Redirects to or from All reveal the dense branches only at full size.
    const start=from.overview?cue/end:0,stop=target?1:1-cue/end;
    const v=Math.max(0,Math.min(1,(u-start)/(stop-start)));
    // Quintic easing keeps speed and acceleration at zero at both ends.
    const {cap,t}=motion(from,from.cap,target,v*v*v*(10+v*(-15+6*v)));
    const to=layouts[target],mid=4*t*(1-t);
    const mix=(a,b)=>a+(b-a)*t;
    const outgoing=from.overview?1-smooth(u/start):1-smooth((u-.09)/.28);
    const incoming=target?smooth((u-.63)/.28):smooth((u-stop)/(1-stop));
    const light=target?smooth((u-.57)/.19)*(1-smooth((u-.77)/.23)):0;
    illuminate(target,light);
    for(const [c,p] of all){
      const a=from.points.get(c),b=to.points.get(c);
      if(!a&&!b){
        p.edge.style.opacity=p.g.style.opacity=0;
        p.g.classList.remove('halo');
        continue;
      }
      const prefix=c.slice(0,-1),parent=all.get(prefix);
      if(a&&b){
        p.ax=mix(a.x,b.x);
        p.ay=mix(a.y,b.y);
      }else{
        const node=a||b,base=(a?from:to).points.get(prefix);
        const scale=a?1-t:t;
        p.ax=parent.ax+(node.x-base.x)*scale;
        p.ay=parent.ay+(node.y-base.y)*scale;
      }
      if(!c){
        movingFrame(from,to,cap,mix,!!((from.overview&&v===0)||(!target&&v===1)));
        continue;
      }
      const f=a&&b?mix(a.f,b.f):(a||b).f;
      const bend=a&&b?mix(a.bend,b.bend):(a||b).bend;
      const r=a&&b?mix(a.r,b.r):(a||b).r;
      const scale=mix(a?.size??1,1)*(1-.4*mid);
      // Center the signal while its arm turns, then restore its original offset.
      movingPoint(p,parent,f+(.5-f)*mid,bend,r,scale);
      const enter=b?.labels.length&&(!a?.labels.length||u>=.5);
      // K/INV and X/× share codes. Change the glyph at zero opacity.
      const same=b&&a?.labels===b.labels;
      const swap=a?.labels.length&&b?.labels.length&&!same;
      const age=enter?1-u:u;
      paint(p,(enter?b:a||b).labels);
      p.g.classList.toggle('halo',!!(light&&enter));
      const alpha=a?.opacity??1;
      const fade=swap?1-smooth((age-.34)/.16):1-smooth((age-.38)/.30);
      if(same) p.g.style.opacity=mix(alpha,1);
      else if(a&&b&&(enter?target:!from.overview)) p.g.style.opacity=enter?fade:alpha*fade;
      else p.g.style.opacity=enter?incoming:alpha*outgoing;
      const opacity=a?.edgeOpacity??1;
      p.edge.style.opacity=a&&b?mix(opacity,1):a?opacity*outgoing:incoming;
    }
  }
  function settle(){
    if(request) view.cancelAnimationFrame(request);
    request=0;
    source=viewport=null;
    if(clearance){
      stage.style.marginBottom='';
      remaining=clearance=0;
    }
    glow=0;
    svg.removeAttribute('inert');
    for(const p of all.values()){
      if(!p.code) continue;
      p.g.classList.remove('halo');
      p.g.style.opacity=p.edge.style.opacity='';
    }
    finish(target);
  }
  function step(now){
    if(disposed) return;
    const dt=Math.max(0,now-previous);
    previous=Math.max(previous,now);
    if(source){
      phase+=dt;
      if(phase>=end) return settle();
      compact(source,phase/end);
    }else{
      phase+=branch===target?dt:-dt;
      if(target?phase>=end:phase<=0) return settle();
      tween(branch,phase,dt);
    }
    request=view.requestAnimationFrame(step);
  }
  function filter(category){
    const i=filters.indexOf(category);
    if(disposed||i<0) return false;
    preferred=i;
    if(i===target) return true;
    target=i;
    current='';
    if(reduced.matches){settle();return true;}
    // Reverse an All route in place. A different pair starts from this frame.
    const signal=port.nextElementSibling;
    clearance=request?remaining:desktop&&signal?.id==='keys'?signal.getBoundingClientRect().height:0;
    const redirect=request ? source||clearance||(i&&i!==branch) : mode&&i;
    if(redirect){
      source=capture();
      phase=0;
      glow=0;
    }
    if(!request){
      highlight('');
      svg.setAttribute('inert','');
      for(const p of all.values()){
        if(!p.code) continue;
        p.g.setAttribute('tabindex',-1);
        p.g.style.display=p.edge.style.display='';
      }
      if(!source){
        branch=mode||i;
        phase=mode?end:0;
        tween(branch,phase);
      }
    }
    if(source) compact(source,0);
    if(!request) request=view.requestAnimationFrame(step);
    previous=view.performance.now();
    return true;
  }

  // The host owns the single native key, timing, audition and draft selection.
  // Arrow navigation can explore a prefix, but only a labeled node commits.
  function activate(code,commit){
    if(disposed||request||!selectionEnabled||doc.hidden) return;
    const node=layouts[mode].points.get(code);
    if(!node||(commit&&!node.labels.length)) return;
    highlight(code);
    (code?all.get(code).g:key).focus({preventScroll:true});
    if(commit) onSelect?.(code);
  }
  function trace(code){
    if(disposed||!all.has(code)) return false;
    // The host calls trace('') immediately after filter(). Keep the morph.
    if(request&&!code) return true;
    current=code;
    target=layouts[preferred].points.has(code)?preferred:0;
    if(request||mode!==target) settle();
    else highlight(code);
    return true;
  }
  function state(){
    return {code:current,filter:filters[mode],target:filters[target],preferred:filters[preferred],
      moving:!!request,entries:layouts[mode].points.get(current).labels.slice()};
  }
  const motionChanged=()=>{if(reduced.matches&&request) settle();};
  // A classic scrollbar can change the width used by WebKit media queries.
  // Use the outer layout viewport (including its scrollbar) to avoid a loop.
  function reserveScrollbar(){
    const {innerWidth:w,innerHeight:h}=view;
    doc.body.classList.toggle('tree-desktop',w>1100||(w>740&&h>540));
  }
  reserveScrollbar();
  const resized=()=>{
    reserveScrollbar();
    desktop=null;
    if(!request&&!disposed&&port.clientWidth) size();
  };
  view.addEventListener('resize',resized);
  function fitIdleTree(){
    if(!disposed&&!request&&port.clientWidth) size();
  }
  const observer=new view.ResizeObserver(()=>{
    if(disposed||request) return;
    // An embedded editor also observes its host. Do not change the host's
    // height during the same resize delivery. Keep standalone sizing immediate.
    if(shell.parentElement&&shell.parentElement!==doc.body) view.requestAnimationFrame(fitIdleTree);
    else fitIdleTree();
  });
  function dispose(){
    if(disposed) return;
    disposed=true;
    if(request) view.cancelAnimationFrame(request);
    observer.disconnect();
    view.removeEventListener('resize',resized);
    reduced.removeEventListener('change',motionChanged);
    key.removeEventListener('keydown',fromKey);
    key.style.removeProperty('left');
    key.style.removeProperty('top');
    home.replaceWith(key);
    stage.remove();
    shell.style.removeProperty('--tree-cap');
    doc.body.classList.toggle('tree-desktop',false);
    instances.delete(container);
  }
  finish(0);
  observer.observe(port);
  reduced.addEventListener('change',motionChanged);
  const api=Object.freeze({trace,filter,setSelectionEnabled,state,dispose});
  instances.set(container,api);
  return api;
}
globalThis.MorseTree=Object.freeze({mount});
})();
