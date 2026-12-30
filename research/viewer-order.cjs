const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.argv[2];
async function run(warmCoarse,warmFine,reverse){
 let now=1,id=0,active=0,aborted=0,started=0,completed=0,failed=0,level=8;const timers=new Map(),pending=[];
 const setTimeout=(f,d)=>{timers.set(++id,{f,t:now+d});return id}, clearTimeout=i=>timers.delete(i);
 const $={DEFAULT_SETTINGS:{timeout:20000,imageLoaderLimit:0,maxImageCacheCount:200},console:{...console,error:()=>{},warn:()=>{}},extend:(...a)=>{if(typeof a[0]==='boolean')a.shift();return Object.assign(...a)},EventSource:function(){},positiveModulo:(x,n)=>((x%n)+n)%n,Promise,converter:{destroy(){}},now:()=>now};
 function pump(){while(active<8&&pending.length){const q=pending.shift();if(q.done)continue;active++;started++;q.started=true;q.timer=setTimeout(()=>{q.done=true;active--;completed++;q.opts.success(q.xhr);pump();},500);}}
 $.makeAjaxRequest=opts=>{const q={opts,done:false,started:false};q.xhr={response:new Uint8Array([1,2,3]).buffer,abort(){if(q.done)return;q.done=true;aborted++;if(q.started){active--;clearTimeout(q.timer);}opts.error(q.xhr);pump();}};pending.push(q);pump();return q.xhr;};
 const ctx=vm.createContext({OpenSeadragon:$,window:{location:{href:'https://test.invalid/'},setTimeout,clearTimeout,Blob},setTimeout,clearTimeout,Image:class{},URL,console});
 for(const f of ['point.js','rectangle.js','tilesource.js','tile.js','tilecache.js','imageloader.js','tiledimage.js'])vm.runInContext(fs.readFileSync(path.join(root,'src',f),'utf8'),ctx,{filename:f});
 const cache=new $.TileCache({maxImageCacheCount:200}),loader=new $.ImageLoader({jobLimit:8,tileRetryMax:0}),source=Object.create($.TileSource.prototype);
 const n=l=>2**(l-6),bounds=(l,x,y)=>new $.Rect(x/n(l),y/n(l),1/n(l),1/n(l));
 Object.assign(source,{minLevel:6,maxLevel:8,getPixelRatio:l=>new $.Point(2**-l,2**-l),getNumTiles:l=>new $.Point(n(l),n(l)),hasTransparency:()=>false});
 const tiles=new Map(),image=Object.create($.TiledImage.prototype);
 for(let l=6;l<=8;l++)for(let y=0;y<n(l);y++)for(let x=0;x<n(l);x++){const key=`${l}/${x}/${y}`,url=`https://test.invalid/${key}`;const t=new $.Tile(l,x,y,bounds(l,x,y),true,url,null,true,null,null,null,url);t.tiledImage=image;tiles.set(key,t);}
 Object.assign(image,{source,_imageLoader:loader,_tileCache:cache,_lastSettledMaxLevel:-1,_lastDrawn:[],_tilesToDraw:[],_arrayCacheMap:[],coverage:{},loadingCoverage:{},_currentMaxTilesPerFrame:8,maxTilesPerFrame:8,savedCutOffLevel:6,minPixelRatio:.5,discardLevelsBelowDownsampleRatio:1,immediateRender:true,blendTime:0,alwaysBlend:false,lastResetTime:-1,
 viewport:{getZoom:()=>level,deltaPixelsFromPointsNoRotate:p=>p.times(.8*2**level),getCenter:()=>new $.Point(.5,.5),pixelFromPoint:p=>p},_scaleSpring:{current:{value:1},isAtTargetValue:()=>true},getDrawArea:()=>new $.Rect(0,0,1,1),getLoadArea:()=>new $.Rect(0,0,1,1),getTileBounds:bounds,
 viewer:{tileRetryMax:0,numberOfHandlers:()=>0,raiseEvent(e){if(e==='tile-load-failed')failed++;},raiseEventAwaiting:()=>Promise.resolve(),world:{getItemCount:()=>1,ensureTilesUpToDate(){},requestTileInvalidateEvent:()=>Promise.resolve()},isDestroyed:()=>true},redraw(){},
 _getTile(x,y,l,time){const t=tiles.get(`${l}/${x}/${y}`);t.lastTouchTime=time;return t;},_positionTile(t,o,v,c,vis){t.visibility=vis;t.squaredDistance=0;},_visitTiles(l,a,cb){for(let y=0;y<n(l);y++)for(let x=0;x<n(l);x++){const b=bounds(l,x,y);if(b.x<a.x+a.width && a.x<b.x+b.width&&b.y<a.y+a.height&&a.y<b.y+b.height){if(cb(x,y,n(l)**2)===false)return false;}}return true;}});
 async function flush(){for(let i=0;i<20;i++)await Promise.resolve();}
 async function advance(to){while(true){const e=[...timers].filter(x=>x[1].t<=to).sort((a,b)=>a[1].t-b[1].t||a[0]-b[0])[0];if(!e)break;timers.delete(e[0]);now=e[1].t;e[1].f();await flush();}now=to;await flush();}
 async function warm(t){t.loading=true;image._setTileLoaded(t,new Blob([new Uint8Array([1,2,3])]),null,'rasterBlob');await flush();assert.ok(t.loaded);}
 if(warmCoarse)await warm(tiles.get('6/0/0'));
 for(const t of [...tiles.values()].filter(t=>t.level===8).slice(0,warmFine))await warm(t);
 let lastFrameLevel = null;
 function frame(){image._updateLevelsForViewport();if(lastFrameLevel !== level){loader.clear();lastFrameLevel = level;}const draw=image.getTilesToDraw();let covered=0,sharp=0;for(let y=0;y<4;y++)for(let x=0;x<4;x++){const px=(x+.5)/4,py=(y+.5)/4;const covering=draw.filter(i=>{const b=i.tile.bounds;return i.tile.loaded&&i.tile.opacity===1&&px>=b.x&&px<b.x+b.width&&py>=b.y&&py<b.y+b.height;});if(covering.length)covered++;if(covering.some(i=>i.level===level))sharp++;}return {coverage:covered/16,sharp:sharp/16,drawLevels:[...new Set(draw.map(i=>i.level))]};}
 frame();for(let t=11;t<=101;t+=10){await advance(t);frame();}level=7;const switchFrame=frame(),abortedAtSwitch=aborted;
 if(reverse){await advance(151);level=8;}
 const start=now,first=frame();let fullVisible=first.coverage===1?0:null,fullSharp=first.sharp===1?0:null,blankFrames=first.coverage===0?1:0;
 for(let t=start+10;t<=start+3000&&(fullVisible===null||fullSharp===null);t+=10){await advance(t);const d=frame();if(d.coverage===0)blankFrames++;if(fullVisible===null&&d.coverage===1)fullVisible=t-start;if(fullSharp===null&&d.sharp===1)fullSharp=t-start;}
 assert.equal(failed,0);return {warmCoarse,warmFine,reverse,initialCoverage:first.coverage,initialSharp:first.sharp,initialLevels:first.drawLevels,fullVisible,fullSharp,blankFrames,abortedAtSwitch,started,completed,aborted,switchFrame};
}
(async()=>{const out=[];for(const warmCoarse of [true,false])for(const warmFine of [0,8,16])for(const reverse of [false,true])out.push(await run(warmCoarse,warmFine,reverse));console.log(JSON.stringify(out,null,2));})().catch(e=>{console.error(e);process.exitCode=1});
