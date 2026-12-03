/* MAZE ESCAPE v2 — browser game engine
   Algorithms: randomized DFS maze generation, loop creation, Dijkstra weighted pathfinding.
*/
"use strict";
const $ = id => document.getElementById(id);
const screens = ["home","levels","game","pause","result","info","auth"];
const levels = [
 {name:"Explorer",size:15,coins:4,traps:1,enemy:false},
 {name:"Locked Labyrinth",size:19,coins:6,traps:2,enemy:false},
 {name:"Trap Zone",size:23,coins:8,traps:4,enemy:false},
 {name:"The Hunter",size:25,coins:10,traps:4,enemy:true},
 {name:"Nightmare",size:29,coins:12,traps:7,enemy:true}
];
const canvas=$("mazeCanvas"), ctx=canvas.getContext("2d");
let maze=[], player={r:1,c:1}, exitCell={}, coins=[], traps=[], enemy=null;
let moves=0,lives=3,collected=0,elapsed=0,started=0,lastFrame=0;
let playerRoute=[];
let drawWeightedHintPath=[];
let levelIndex=0,seed=0,mode="single",players=[],turn=0,turnResults=[],activePlayer=0;
let paused=false,finished=false,hintPenalty=0,actualCost=0,terrain={};
let token=localStorage.getItem("mazeToken")||"", account=JSON.parse(localStorage.getItem("mazePlayer")||"null");
let sharedLayout=null;

let audioOn=false;
let audioCtx=null, musicBus=null, musicNodes=[], audioMaster=null, musicTimer=null;
let wallSoundAt=0;

function ensureAudio(){
 if(!audioCtx){
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass)return null;
  audioCtx=new AudioContextClass();
  audioMaster=audioCtx.createGain();audioMaster.gain.value=.55;audioMaster.connect(audioCtx.destination);
  musicBus=audioCtx.createGain();musicBus.gain.value=0;musicBus.connect(audioMaster);
 }
 if(audioCtx.state==="suspended")audioCtx.resume();
 return audioCtx;
}
function startAmbient(){
 const ac=ensureAudio();if(!ac||musicNodes.length)return;
 // Warm, slow ambient chord progression. Low-volume pad tones gently change every few seconds.
 const progression=[
  [146.83,220.00,293.66,369.99], // D major
  [110.00,164.81,220.00,277.18], // A major
  [123.47,185.00,246.94,293.66], // B minor
  [98.00,146.83,196.00,246.94]   // G major
 ];
 progression[0].forEach((freq,i)=>{
  const osc=ac.createOscillator(),gain=ac.createGain(),filter=ac.createBiquadFilter();
  osc.type=i===0?"triangle":"sine";
  osc.frequency.setValueAtTime(freq,ac.currentTime);
  osc.detune.value=(i-1.5)*1.5;
  filter.type="lowpass";filter.frequency.value=380;filter.Q.value=.35;
  gain.gain.value=i===0?.035:.018;
  osc.connect(filter);filter.connect(gain);gain.connect(musicBus);osc.start();
  musicNodes.push({osc,gain,filter});
 });
 musicBus.gain.cancelScheduledValues(ac.currentTime);
 musicBus.gain.setTargetAtTime(.12,ac.currentTime,.9);
 let chordIndex=0;
 musicTimer=setInterval(()=>{
  if(!audioOn||!musicNodes.length)return;
  chordIndex=(chordIndex+1)%progression.length;
  const chord=progression[chordIndex],now=ac.currentTime;
  musicNodes.forEach((node,i)=>{
   node.osc.frequency.cancelScheduledValues(now);
   node.osc.frequency.setTargetAtTime(chord[i],now,.9);
  });
 },6500);
}
function stopAmbient(){
 if(musicTimer){clearInterval(musicTimer);musicTimer=null;}
 if(!audioCtx||!musicBus)return;
 musicBus.gain.cancelScheduledValues(audioCtx.currentTime);
 musicBus.gain.setTargetAtTime(0,audioCtx.currentTime,.35);
 musicNodes.forEach(n=>{try{n.osc.stop(audioCtx.currentTime+1);}catch(e){}});
 musicNodes=[];
}
function playTone(freq,duration=.12,wave="sine",volume=.12,slide=0){
 if(!audioOn)return;
 const ac=ensureAudio();if(!ac)return;
 const osc=ac.createOscillator(),gain=ac.createGain();
 osc.type=wave;osc.frequency.setValueAtTime(freq,ac.currentTime);
 if(slide)osc.frequency.exponentialRampToValueAtTime(Math.max(30,freq+slide),ac.currentTime+duration);
 gain.gain.setValueAtTime(.0001,ac.currentTime);
 gain.gain.exponentialRampToValueAtTime(volume,ac.currentTime+.012);
 gain.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+duration);
 osc.connect(gain);gain.connect(audioMaster);osc.start();osc.stop(ac.currentTime+duration+.03);
}
function playSfx(name){
 if(!audioOn)return;
 if(name==="coin"){playTone(880,.09,"sine",.09,260);setTimeout(()=>playTone(1175,.12,"sine",.07,100),65);}
 else if(name==="wall"){if(Date.now()-wallSoundAt<180)return;wallSoundAt=Date.now();playTone(145,.07,"triangle",.045,-45);}
 else if(name==="hint"){playTone(520,.18,"sine",.065,220);}
 else if(name==="trap"){playTone(190,.28,"triangle",.12,-110);setTimeout(()=>playTone(95,.22,"sine",.08,-30),80);}
 else if(name==="win"){[523,659,784].forEach((f,i)=>setTimeout(()=>playTone(f,.24,"sine",.10,30),i*120));}
 else if(name==="lose"){playTone(260,.35,"triangle",.11,-170);setTimeout(()=>playTone(130,.3,"sine",.07,-70),130);}
}
function setSoundButton(){
 const b=$("musicBtn");if(!b)return;
 b.textContent=audioOn?"♫ Sound: On":"♫ Sound: Off";
 b.setAttribute("aria-pressed",String(audioOn));
}

function show(id){screens.forEach(s=>$(s).classList.add("hidden"));$(id).classList.remove("hidden");}
function key(p){return `${p.r},${p.c}`;}
function same(a,b){return a.r===b.r&&a.c===b.c;}
function inBounds(r,c){return r>=0&&c>=0&&r<maze.length&&c<maze.length;}
function open(r,c){return inBounds(r,c)&&maze[r][c]===0;}
let randomState=1;
function seedRandom(seedValue){randomState=seedValue>>>0;}
function random(){randomState=(randomState*1664525+1013904223)>>>0;return randomState/4294967296;}
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function makeMaze(n,sd){
  // Randomized DFS creates a connected maze with many natural dead ends.
  const g=Array.from({length:n},()=>Array(n).fill(1));
  seedRandom(sd);
  const stack=[{r:1,c:1}];g[1][1]=0;
  while(stack.length){
    const p=stack[stack.length-1],dirs=shuffle([[0,2],[0,-2],[2,0],[-2,0]]);
    let next=null;
    for(const [dr,dc] of dirs){
      const r=p.r+dr,c=p.c+dc;
      if(r>0&&c>0&&r<n-1&&c<n-1&&g[r][c]===1){next={r,c,dr,dc};break;}
    }
    if(next){
      g[p.r+next.dr/2][p.c+next.dc/2]=0;
      g[next.r][next.c]=0;stack.push({r:next.r,c:next.c});
    }else stack.pop();
  }
  g[1][1]=0;g[n-2][n-2]=0;

  // Find the natural DFS-maze route to the exit before adding any shortcuts.
  const start={r:1,c:1},goal={r:n-2,c:n-2},queue=[start],prev=new Map();
  prev.set(`${start.r},${start.c}`,null);
  for(let qi=0;qi<queue.length;qi++){
    const p=queue[qi];
    if(p.r===goal.r&&p.c===goal.c)break;
    for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const r=p.r+dr,c=p.c+dc,k=`${r},${c}`;
      if(g[r]?.[c]===0&&!prev.has(k)){prev.set(k,`${p.r},${p.c}`);queue.push({r,c});}
    }
  }
  const route=[];let k=`${goal.r},${goal.c}`;
  while(k){const [r,c]=k.split(",").map(Number);route.push({r,c});k=prev.get(k);}
  route.reverse();
  const onRoute=new Set(route.map(p=>`${p.r},${p.c}`));

  // Create a useful alternate route by opening one wall that joins two cells
  // on the original start-to-exit route. This adds a loop, not a straight highway.
  const routeShortcutWalls=[];
  for(let r=1;r<n-1;r++)for(let c=1;c<n-1;c++){
    if(g[r][c]!==1)continue;
    const vertical=g[r-1]?.[c]===0&&g[r+1]?.[c]===0&&
      onRoute.has(`${r-1},${c}`)&&onRoute.has(`${r+1},${c}`);
    const horizontal=g[r][c-1]===0&&g[r][c+1]===0&&
      onRoute.has(`${r},${c-1}`)&&onRoute.has(`${r},${c+1}`);
    if(vertical||horizontal)routeShortcutWalls.push({r,c});
  }
  shuffle(routeShortcutWalls);
  if(routeShortcutWalls.length){
    const wall=routeShortcutWalls[0];g[wall.r][wall.c]=0;
  }

  // Add a small number of additional loops throughout the maze.
  // Loops create choices, while most DFS branches remain dead ends.
  const candidates=[];
  for(let r=1;r<n-1;r++)for(let c=1;c<n-1;c++){
    if(g[r][c]!==1)continue;
    const vertical=g[r-1]?.[c]===0&&g[r+1]?.[c]===0;
    const horizontal=g[r][c-1]===0&&g[r][c+1]===0;
    if(vertical||horizontal)candidates.push({r,c});
  }
  shuffle(candidates);
  const loopCount=Math.max(2,Math.floor(n*n*0.018));
  for(const wall of candidates.slice(0,loopCount))g[wall.r][wall.c]=0;

  // Keep the border closed: no direct outside-edge highway to the exit.
  for(let i=0;i<n;i++){g[0][i]=1;g[n-1][i]=1;g[i][0]=1;g[i][n-1]=1;}
  return g;
}
function dijkstraOn(grid,start,target,costs){
  const n=grid.length,dist=Array.from({length:n},()=>Array(n).fill(Infinity)),prev=new Map(),done=new Set();
  dist[start.r][start.c]=0;
  while(true){
    let cur=null,best=Infinity;
    for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(!done.has(`${r},${c}`)&&dist[r][c]<best){best=dist[r][c];cur={r,c};}
    if(!cur||!Number.isFinite(best))break;
    if(same(cur,target))break;
    done.add(key(cur));
    for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const r=cur.r+dr,c=cur.c+dc;if(!grid[r]||grid[r][c]!==0)continue;
      const k=`${r},${c}`,w=costs[k]||1,nd=best+w;
      if(nd<dist[r][c]){dist[r][c]=nd;prev.set(k,key(cur));}
    }
  }
  if(!Number.isFinite(dist[target.r][target.c]))return {path:[],cost:0};
  const path=[];let k=key(target);path.push({...target});
  while(k!==key(start)){k=prev.get(k);if(!k)return {path:[],cost:0};let [r,c]=k.split(",").map(Number);path.push({r,c});}
  path.reverse();return {path,cost:dist[target.r][target.c]};
}
function weightedPath(a,b){return dijkstraOn(maze,a,b,terrain);}
function randomCell(exclude){
  const cells=[];for(let r=1;r<maze.length-1;r++)for(let c=1;c<maze.length-1;c++)if(open(r,c)&&!exclude.has(`${r},${c}`))cells.push({r,c});
  return cells[Math.floor(random()*cells.length)]||null;
}
function newGame(index=levelIndex,gameMode="single",keepMaze=false){
  levelIndex=index;mode=gameMode;const lv=levels[index];
  if(!keepMaze || !sharedLayout){
    seed=Math.floor(Math.random()*0xffffffff)>>>0;
    maze=makeMaze(lv.size,seed);player={r:1,c:1};exitCell={r:lv.size-2,c:lv.size-2};
    const excluded=new Set([key(player),key(exitCell)]);
    terrain={};coins=[];traps=[];enemy=null;
    // Terrain: muddy cells cost 3 instead of 1; Dijkstra chooses minimum total cost.
    for(let i=0;i<Math.floor(lv.size*.75);i++){let p=randomCell(excluded);if(p){terrain[key(p)]=3;excluded.add(key(p));}}
    for(let i=0;i<lv.coins;i++){let p=randomCell(excluded);if(p){coins.push(p);excluded.add(key(p));}}
    for(let i=0;i<lv.traps;i++){let p=randomCell(excluded);if(p){traps.push(p);excluded.add(key(p));}}
    if(lv.enemy)enemy=randomCell(excluded);
    sharedLayout={maze:maze.map(row=>row.slice()),terrain:{...terrain},coins:coins.map(p=>({...p})),traps:traps.map(p=>({...p})),enemy:enemy?{...enemy}:null,seed};
  }else{
    seed=sharedLayout.seed;maze=sharedLayout.maze.map(row=>row.slice());terrain={...sharedLayout.terrain};
    coins=sharedLayout.coins.map(p=>({...p}));
    traps=sharedLayout.traps.map(p=>({...p}));enemy=sharedLayout.enemy?{...sharedLayout.enemy}:null;
    player={r:1,c:1};exitCell={r:lv.size-2,c:lv.size-2};
  }
  moves=0;lives=3;collected=0;elapsed=0;hintPenalty=0;actualCost=0;paused=false;finished=false;
  playerRoute=[[{...player}]];drawWeightedHintPath=[];started=performance.now();lastFrame=started;
  $("levelTitle").textContent=`Level ${String(index+1).padStart(2,"0")} / ${lv.name}`;
  $("mazeSize").textContent=`${lv.size} × ${lv.size}`;
  $("hintMessage").textContent="The full maze is visible. Choose any route to the exit; your route and efficiency will be compared at the end.";
  $("turnLabel").textContent=mode==="local"?`${players[activePlayer]?.name||`Player ${activePlayer+1}`} — shared maze turn`:"Single-player expedition";
  show("game");resizeCanvas();updateHUD();draw();
}
function resizeCanvas(){if($("game").classList.contains("hidden"))return;let w=canvas.getBoundingClientRect().width;if(!w)return;let dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(w*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);draw();}
function updateHUD(){$("timer").textContent=fmt(elapsed);$("moves").textContent=moves;$("coins").textContent=collected;$("lives").textContent="♥ ".repeat(lives)+"♡ ".repeat(3-lives);}
function fmt(s){s=Math.floor(s);return `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;}
function draw(){
 if(!maze.length||$("game").classList.contains("hidden"))return;
 const w=canvas.getBoundingClientRect().width,n=maze.length,t=w/n;ctx.clearRect(0,0,w,w);ctx.fillStyle="#080d1c";ctx.fillRect(0,0,w,w);
 for(let r=0;r<n;r++)for(let c=0;c<n;c++){
   let x=c*t,y=r*t,k=`${r},${c}`;
   if(maze[r][c]===1){ctx.fillStyle="#243653";ctx.fillRect(x+1,y+1,t-2,t-2);}
   else{ctx.fillStyle="#111c2d";ctx.fillRect(x,y,t,t);}
   if(terrain[k]){ctx.fillStyle="#775d32";ctx.globalAlpha=.65;ctx.fillRect(x+t*.25,y+t*.25,t*.5,t*.5);ctx.globalAlpha=1;}
 }
 coins.forEach(p=>{ctx.fillStyle="#ffcf5c";ctx.beginPath();ctx.arc((p.c+.5)*t,(p.r+.5)*t,t*.18,0,Math.PI*2);ctx.fill();});
 traps.forEach(p=>{ctx.fillStyle="#ff477e";ctx.fillRect((p.c+.3)*t,(p.r+.3)*t,t*.4,t*.4);});
 ctx.fillStyle="#a66cff";ctx.fillRect((exitCell.c+.22)*t,(exitCell.r+.22)*t,t*.56,t*.56);
 if(enemy){ctx.fillStyle="#ff477e";ctx.beginPath();ctx.arc((enemy.c+.5)*t,(enemy.r+.5)*t,t*.3,0,Math.PI*2);ctx.fill();}
 // Draw the shortest weighted hint route.
  if(drawWeightedHintPath.length>1){
    ctx.beginPath();ctx.moveTo((drawWeightedHintPath[0].c+.5)*t,(drawWeightedHintPath[0].r+.5)*t);
    for(let i=1;i<drawWeightedHintPath.length;i++)ctx.lineTo((drawWeightedHintPath[i].c+.5)*t,(drawWeightedHintPath[i].r+.5)*t);
    ctx.strokeStyle="rgba(166,108,255,.8)";ctx.lineWidth=Math.max(1,t*.28);ctx.lineCap="round";ctx.lineJoin="round";ctx.stroke();
  }
  // Draw the route actually taken by the player.
  for(const segment of playerRoute){
    if(segment.length>1){
      ctx.beginPath();ctx.moveTo((segment[0].c+.5)*t,(segment[0].r+.5)*t);
      for(let i=1;i<segment.length;i++)ctx.lineTo((segment[i].c+.5)*t,(segment[i].r+.5)*t);
      ctx.strokeStyle="rgba(0,245,255,.48)";ctx.lineWidth=Math.max(1,t*.22);ctx.lineCap="round";ctx.lineJoin="round";ctx.stroke();
    }
  }
  ctx.fillStyle="#c6f36b";ctx.beginPath();ctx.arc((player.c+.5)*t,(player.r+.5)*t,t*.31,0,Math.PI*2);ctx.fill();
}
function move(dr,dc){
 if(paused||finished)return;let nr=player.r+dr,nc=player.c+dc;if(!open(nr,nc)){playSfx("wall");return;}
 const next={r:nr,c:nc};moves++;actualCost+=terrain[key(next)]||1;player=next;playerRoute[playerRoute.length-1].push({...player});
 let ci=coins.findIndex(p=>same(p,player));if(ci>=0){coins.splice(ci,1);collected++;playSfx("coin");}
 let ti=traps.findIndex(p=>same(p,player));if(ti>=0){traps.splice(ti,1);lives--;playSfx("trap");if(lives<=0){finish(false);return;}}
 if(enemy&&same(enemy,player)){lives--;if(lives<=0){finish(false);return;}player={r:1,c:1};playerRoute.push([{...player}]);}
 updateHUD();draw();
 if(same(player,exitCell))finish(true);
}
function hint(){
 if(paused||finished)return;let result=weightedPath(player,exitCell);hintPenalty+=100;playSfx("hint");
 $("hintMessage").textContent=result.path.length?`Dijkstra estimate: ${result.cost} weighted cost. Hint penalty: 100 points.`:"No route found.";
 // Briefly display the complete shortest weighted route.
 drawWeightedHintPath=result.path;draw();setTimeout(()=>{drawWeightedHintPath=[];if(!finished)draw();},1800);
}
function enemyMove(){
 if(!enemy||paused||finished)return;let p=weightedPath(enemy,player).path;if(p.length>1){enemy=p[1];if(same(enemy,player)){lives--;player={r:1,c:1};playerRoute.push([{...player}]);if(lives<=0){finish(false);return;}}draw();updateHUD();}
}
function shortestPathBFS(start,target){
  const queue=[{...start}],seen=new Set([key(start)]),distance=new Map([[key(start),0]]);
  for(let head=0;head<queue.length;head++){
    const cur=queue[head],curKey=key(cur);
    if(same(cur,target))return distance.get(curKey);
    for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const next={r:cur.r+dr,c:cur.c+dc},nextKey=key(next);
      if(open(next.r,next.c)&&!seen.has(nextKey)){
        seen.add(nextKey);distance.set(nextKey,distance.get(curKey)+1);queue.push(next);
      }
    }
  }
  return 0;
}
function scoreCalc(won,optCost){
 const efficiency=won&&actualCost>0?Math.min(100,optCost/actualCost*100):0;
 const score=won?Math.max(0,500+collected*75+lives*100+Math.round(efficiency*5)-Math.floor(elapsed)*2-moves*2-hintPenalty):collected*25;
 return {score,efficiency};
}
async function saveScore(result){
 if(!token||!account)return {unlocked:[]};
 try{const r=await api("/api/scores",{method:"POST",body:JSON.stringify({level:levelIndex+1,seed,mode,score:result.score,won:result.won,moves,optimalCost:result.optCost,actualCost,efficiency:result.efficiency,elapsed,coins:collected,lives})});return r;}
 catch(e){$("achievementNotice").textContent="Result could not be saved: "+e.message;return {unlocked:[]};}
}
async function finish(won){
 finished=true;playSfx(won?"win":"lose");
 const startCell={r:1,c:1};
 const optimal=weightedPath(startCell,exitCell).cost;
 const shortestSteps=shortestPathBFS(startCell,exitCell);
 const result=scoreCalc(won,optimal);
 const extraMoves=Math.max(0,moves-shortestSteps);
 const routeStatus=moves===shortestSteps
   ?"You used a shortest route by number of moves."
   :`Your route used ${extraMoves} extra move${extraMoves===1?"":"s"} compared with the shortest move-count route.`;
 const costStatus=actualCost===optimal
   ?"You also achieved the lowest weighted cost!"
   :`Lowest weighted cost: ${optimal}. Your route cost: ${actualCost}.`;
 $("resultMark").textContent=won?"✓":"×";$("resultEyebrow").textContent=won?"MISSION COMPLETE":"MISSION FAILED";
 $("resultTitle").innerHTML=won?'You found your <span class="accent">way out.</span>':'The maze <span class="accent">wins this round.</span>';
 $("resultDescription").textContent=won?`${routeStatus} ${costStatus} Route efficiency: ${result.efficiency.toFixed(1)}%.`:"Try another route and compare your moves and weighted cost.";
 $("finalTime").textContent=fmt(elapsed);$("finalMoves").textContent=moves;$("finalCost").textContent=actualCost;$("finalEfficiency").textContent=result.efficiency.toFixed(1)+"%";$("finalScore").textContent=result.score;
 $("nextBtn").classList.toggle("hidden",!won||levelIndex===levels.length-1);
 $("replayBtn").textContent=mode==="local"?"↻ Rematch":"↻ Play again";
 if(mode==="local"&&players.length===2){
   turnResults.push({name:players[activePlayer].name,score:result.score,won,efficiency:result.efficiency});
   if(turn===0){$("resultDescription").textContent+=` ${players[activePlayer].name} finished. ${players[1].name} will now play the same maze.`;$("nextBtn").classList.add("hidden");$("replayBtn").textContent=`Start ${players[1].name}'s turn`;}
   else{
     const a=turnResults[0],b=turnResults[1],winner=a.score===b.score?"It's a tie":(a.score>b.score?a.name:b.name)+" wins";
     $("resultDescription").textContent=`${a.name}: ${a.score} points · ${b.name}: ${b.score} points. ${winner}!`;
     $("replayBtn").textContent="New local match";
   }
 }
 const saved=await saveScore({...result,won,optCost:optimal});
 $("achievementNotice").textContent=saved.unlocked?.length?"Unlocked: "+saved.unlocked.join(", "):(!token?"Sign in to save scores and unlock achievements.":"");
 show("result");
}
function startLocal(){
 const one=prompt("Enter Player 1 name","Player 1");if(!one)return;
 const two=prompt("Enter Player 2 name","Player 2");if(!two)return;
 players=[{name:one.trim()||"Player 1"},{name:two.trim()||"Player 2"}];activePlayer=0;turn=0;turnResults=[];
 newGame(levelIndex,"local");
}
function api(url,options={}){
 return fetch(url,{...options,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(options.headers||{})}}).then(async r=>{let d=await r.json();if(!r.ok)throw new Error(d.error||"Request failed");return d;});
}
function renderTable(rows,cols){
 if(!rows.length)return "<p class='muted'>No records yet. Play a game to add results.</p>";
 return `<table><thead><tr>${cols.map(c=>`<th>${c.label}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${cols.map(c=>`<td>${String(row[c.key]??"—")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
async function showInfo(type){
 show("info");$("infoContent").innerHTML="<p>Loading player data…</p>";
 try{
  let data,title,cols;
  if(type==="leader"){data=await api("/api/leaderboard");title="Leaderboard";cols=[{key:"username",label:"PLAYER"},{key:"best_score",label:"BEST SCORE"},{key:"games_played",label:"GAMES"},{key:"best_efficiency",label:"BEST EFFICIENCY"}];}
  else{
   if(!token)throw new Error("Sign in to view your personal records.");
   if(type==="analytics"){data=[await api("/api/analytics")];title="Your Analytics";cols=Object.keys(data[0]).map(k=>({key:k,label:k.replaceAll("_"," ").toUpperCase()}));}
   else{data=await api("/api/achievements");title="Achievements";cols=[{key:"title",label:"ACHIEVEMENT"},{key:"description",label:"DESCRIPTION"},{key:"unlocked",label:"STATUS"}];data=data.map(x=>({...x,unlocked:x.unlocked?"UNLOCKED":"LOCKED"}));}
  }
  $("infoEyebrow").textContent="PLAYER DATA";$("infoTitle").textContent=title;$("infoContent").innerHTML=renderTable(data,cols);
 }catch(e){$("infoTitle").textContent=type==="leader"?"Leaderboard":type==="analytics"?"Your Analytics":"Achievements";$("infoContent").textContent=e.message;}
}
function bindForms(){
 $("loginForm").addEventListener("submit",async e=>{e.preventDefault();await authRequest("/api/login",{email:$("loginEmail").value,password:$("loginPassword").value});});
 $("registerForm").addEventListener("submit",async e=>{e.preventDefault();await authRequest("/api/register",{username:$("regUsername").value,email:$("regEmail").value,password:$("regPassword").value});});
}
async function authRequest(url,data){try{let d=await api(url,{method:"POST",body:JSON.stringify(data)});token=d.token;account=d.player;localStorage.setItem("mazeToken",token);localStorage.setItem("mazePlayer",JSON.stringify(account));$("userTag").textContent=account.username.toUpperCase();$("authMessage").textContent="Account ready. Your results can now be saved."; }catch(e){$("authMessage").textContent=e.message;}}
function init(){
 $("userTag").textContent=account?account.username.toUpperCase():"GUEST MODE";
 const soundButton=$("musicBtn");
 if(soundButton){
  setSoundButton();
  soundButton.addEventListener("click",()=>{
   audioOn=!audioOn;
   if(audioOn){ensureAudio();startAmbient();}
   else stopAmbient();
   setSoundButton();
  });
 }
 $("playBtn").onclick=()=>newGame(0,"single");
 $("localBtn").onclick=startLocal;
 $("levelsBtn").onclick=()=>show("levels");
 $("authBtn").onclick=()=>show("auth");
 $("leaderBtn").onclick=()=>showInfo("leader");
 $("analyticsBtn").onclick=()=>showInfo("analytics");
 $("achievementsBtn").onclick=()=>showInfo("achievements");
 $("hintBtn").onclick=hint;$("restartBtn").onclick=()=>newGame(levelIndex,mode);
 $("pauseBtn").onclick=()=>{paused=true;show("pause");};
 $("resumeBtn").onclick=()=>{paused=false;lastFrame=performance.now();show("game");};
 $("pauseRestartBtn").onclick=()=>newGame(levelIndex,mode);
 $("resultHomeBtn").onclick=()=>show("home");
 $("replayBtn").onclick=()=>{
  if(mode==="local"&&players.length===2){
   if(turn===0){turn=1;activePlayer=1;newGame(levelIndex,"local",true);}
   else{turn=0;activePlayer=0;turnResults=[];startLocal();}
  }else newGame(levelIndex,mode);
 };
 $("nextBtn").onclick=()=>newGame(Math.min(levelIndex+1,levels.length-1),mode);
 document.querySelectorAll(".backHome").forEach(b=>b.onclick=()=>show("home"));
 document.addEventListener("keydown",e=>{
  let k=e.key.toLowerCase();if(k==="escape"&&!$("game").classList.contains("hidden")){paused=true;show("pause");return;}
  if($("game").classList.contains("hidden")||paused||finished)return;
  if(k==="h"){hint();return;}
  if(k==="w"||k==="arrowup")move(-1,0);if(k==="s"||k==="arrowdown")move(1,0);
  if(k==="a"||k==="arrowleft")move(0,-1);if(k==="d"||k==="arrowright")move(0,1);
 });
 levels.forEach((lv,i)=>{let b=document.createElement("button");b.className="level-card";b.innerHTML=`<span class="level-number">LEVEL ${String(i+1).padStart(2,"0")}</span><h3>${lv.name}</h3><p>${lv.size} × ${lv.size} maze · ${lv.coins} coins · ${lv.enemy?"Hunter active":"Explore the routes"}</p>`;b.onclick=()=>newGame(i,"single");$("levelGrid").appendChild(b);});
 for(let i=0;i<169;i++){let d=document.createElement("div");d.className="decor-cell"+(Math.random()>.53?" wall":"")+(i===0||i===65||i===130?" highlight":"");$("decorGrid").appendChild(d);}
 bindForms();show("home");
}
function frame(now){
 const dt=Math.min((now-lastFrame)/1000,.1);lastFrame=now;
 if(!$("game").classList.contains("hidden")&&!paused&&!finished){
  elapsed=(now-started)/1000;updateHUD();
  if(enemy){enemyAccumulator=(enemyAccumulator||0)+dt;if(enemyAccumulator>.8){enemyAccumulator=0;enemyMove();}}
 }
 requestAnimationFrame(frame);
}
let enemyAccumulator=0;
window.addEventListener("resize",resizeCanvas);
init();requestAnimationFrame(frame);
