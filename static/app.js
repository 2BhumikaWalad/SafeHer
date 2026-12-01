const $ = id => document.getElementById(id);
const API = "";
const CENTER = [12.9718,77.5955];
const styles = {
 well_lit:{color:"#e5ad32",weight:7},
 poorly_lit:{color:"#596170",weight:7,dashArray:"6 4"},
 unknown:{color:"#8797ad",weight:6,dashArray:"2 6"}
};
let maps={}, roadLayer=null, trackWatch=null, trackMarker=null, trackLine=null;
let currentPosition=null, points=[], lastMoved=null, lastMovedAt=null, stopWarned=false;
let sessionId=localStorage.getItem("safeher-session") || crypto.randomUUID();
localStorage.setItem("safeher-session",sessionId);
const QUEUE_KEY="safeher-pending-points";

function escapeHTML(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function api(path,opts={}){const r=await fetch(API+path,{headers:{"Content-Type":"application/json",...(opts.headers||{})},...opts});if(!r.ok){let m="Request failed";try{m=(await r.json()).detail||m}catch{}throw new Error(m)}return r.status===204?null:r.json();}
function show(id,msg){if($(id))$(id).textContent=msg;}
function online(){const s=navigator.onLine?"Online":"Offline";show("network",s);show("networkState",s);}
window.addEventListener("online",()=>{online();syncPending();});window.addEventListener("offline",online);online();

function initMap(id,zoom=14){
 if(!$(id)||maps[id])return maps[id];
 if(!window.L){show("trackMessage","Map library unavailable. Check internet connection.");return null;}
 const m=L.map(id).setView(CENTER,zoom);
 L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(m);
 maps[id]=m;return m;
}
function addRoads(map,data){
 if(!map||!data||!window.L)return;
 L.geoJSON(data,{style:f=>styles[f.properties.lighting]||styles.unknown,
 onEachFeature:(f,l)=>l.bindPopup(`<b>${escapeHTML(f.properties.label)}</b><br>${escapeHTML(f.properties.lighting)}<br>${escapeHTML(f.properties.source)}`)}).addTo(map);
}
async function loadMapData(){
 try{
  const data=await api("/api/roads");
  const counts={well_lit:0,poorly_lit:0,unknown:0};
  data.features.forEach(f=>{if(counts[f.properties.lighting]!==undefined)counts[f.properties.lighting]++;});
  show("lit",counts.well_lit);show("dark",counts.poorly_lit);show("unknown",counts.unknown);
  ["mainMap","miniMap"].forEach(id=>{const m=initMap(id,id==="miniMap"?13:15);if(m)addRoads(m,data);});
  if(maps.mainMap){L.polyline([[12.974,77.590],[12.973,77.592],[12.972,77.593]],{color:"#e56b8a",weight:5,dashArray:"7 7"}).addTo(maps.mainMap).bindPopup("Illustrative segment — not a calculated route");}
 }catch(e){console.error(e);show("reportMessage","Map data unavailable: "+e.message);}
}
function showPage(name){
 document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===name));
 document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x.dataset.page===name));
 if(["map","overview","tracking"].includes(name))setTimeout(()=>Object.values(maps).forEach(m=>m.invalidateSize()),120);
 if(name==="history")loadHistory();
 if(name==="reports")loadReports();
}
document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.go)));
loadMapData();

function distance(a,b){const rad=x=>x*Math.PI/180,R=6371000,d1=rad(b.lat-a.lat),d2=rad(b.lng-a.lng);const x=Math.sin(d1/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(d2/2)**2;return 2*R*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));}
function getQueue(){try{return JSON.parse(localStorage.getItem(QUEUE_KEY)||"[]")}catch{return[]}}
function setQueue(q){localStorage.setItem(QUEUE_KEY,JSON.stringify(q));}
async function savePoint(p){
 try{await api("/api/history",{method:"POST",body:JSON.stringify(p)});}
 catch(e){const q=getQueue();q.push(p);setQueue(q);show("historyMessage","Offline: point queued in this browser.");}
}
async function syncPending(){
 if(!navigator.onLine)return;
 const q=getQueue();if(!q.length)return;
 const remaining=[];
 for(const p of q){try{await api("/api/history",{method:"POST",body:JSON.stringify(p)});}catch{remaining.push(p);}}
 setQueue(remaining);show("historyMessage",remaining.length?`${remaining.length} points still waiting to sync.`:"Offline points synced.");
}
function drawTrackPoint(p){
 Object.values(maps).filter(Boolean).forEach(m=>{
  if(!trackLine){trackLine=L.polyline([],{color:"#2878df",weight:5}).addTo(m);}
  trackLine.addLatLng([p.lat,p.lng]);
 });
 if(maps.trackMap){
  if(trackMarker)trackMarker.setLatLng([p.lat,p.lng]);
  else trackMarker=L.circleMarker([p.lat,p.lng],{radius:7,color:"#fff",fillColor:"#2878df",fillOpacity:1}).addTo(maps.trackMap);
  maps.trackMap.setView([p.lat,p.lng],16);
 }
}
function setLocation(p){
 currentPosition=p;show("locationState","Available");show("lat",p.lat.toFixed(5));show("lng",p.lng.toFixed(5));show("accuracy",`${Math.round(p.accuracy)} m`);
 if($("reportLat"))$("reportLat").value=p.lat.toFixed(6);
 if($("reportLng"))$("reportLng").value=p.lng.toFixed(6);
 if(maps.mainMap)L.circleMarker([p.lat,p.lng],{radius:8,color:"#fff",fillColor:"#2878df",fillOpacity:1}).addTo(maps.mainMap);
}
function onPosition(pos){
 const c=pos.coords,p={lat:c.latitude,lng:c.longitude,accuracy:c.accuracy||0,speed:c.speed,recorded_at:new Date().toISOString(),session_id:sessionId};
 setLocation(p);points.push(p);show("pointCount",points.length);drawTrackPoint(p);savePoint(p);checkStop(p);renderLocalHistory();
}
function onGeoError(e){show("trackMessage",`Location error: ${e.message}`);}
function startTracking(){
 if(!navigator.geolocation){show("trackMessage","This browser does not support GPS location.");return;}
 if(trackWatch!==null)return;
 if(!maps.trackMap){initMap("trackMap");setTimeout(()=>maps.trackMap?.invalidateSize(),100);}
 trackWatch=navigator.geolocation.watchPosition(onPosition,onGeoError,{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
 show("trackingState","On");show("trackMessage","Tracking active while this page is open.");$("start").disabled=true;$("stop").disabled=false;
}
function stopTracking(){if(trackWatch!==null)navigator.geolocation.clearWatch(trackWatch);trackWatch=null;show("trackingState","Off");show("trackMessage","Tracking stopped.");$("start").disabled=false;$("stop").disabled=true;}
$("start").addEventListener("click",startTracking);$("stop").addEventListener("click",stopTracking);
$("locate").addEventListener("click",()=>navigator.geolocation?.getCurrentPosition(p=>{const x={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy};setLocation(x);if(maps.mainMap)maps.mainMap.setView([x.lat,x.lng],16);},onGeoError,{enableHighAccuracy:true}));
$("refresh").addEventListener("click",loadMapData);

function checkStop(p){
 const now=Date.now();
 if(!lastMoved){lastMoved=p;lastMovedAt=now;show("stopState","Monitoring movement.");return;}
 if(distance(lastMoved,p)>25){lastMoved=p;lastMovedAt=now;stopWarned=false;show("stopState","Movement detected. Monitoring.");}
 updateStopTimer();
}
function updateStopTimer(){
 if(!lastMovedAt)return;
 const mins=(Date.now()-lastMovedAt)/60000,threshold=Math.max(1,Math.min(60,Number($("stopMinutes")?.value)||5));
 show("stopElapsed",`Stationary duration: ${mins.toFixed(1)} min`);
 if(mins>=threshold&&!stopWarned){stopWarned=true;show("stopState","⚠ Possible prolonged stop. Please check that you are safe.");recordAlert("prolonged_stop","Possible prolonged stop detected.");}
}
setInterval(updateStopTimer,5000);
$("resetRisk").addEventListener("click",()=>{lastMoved=null;lastMovedAt=null;stopWarned=false;show("stopElapsed","Stationary duration: 0 min");show("stopState","Timer reset.");});
async function recordAlert(type,message){
 const p=currentPosition||{};
 try{const r=await api("/api/alerts",{method:"POST",body:JSON.stringify({alert_type:type,message,lat:p.lat??null,lng:p.lng??null,session_id:sessionId})});return r;}
 catch(e){show("riskAlert","Could not save alert: "+e.message);}
}
async function sos(){
 const ok=confirm("Record an SOS alert in this prototype? This will NOT contact emergency services or send an SMS.");
 if(!ok)return;
 const r=await recordAlert("manual_sos","Manual SOS pressed by user.");
 show("riskAlert",r?.message||"SOS alert saved locally.");
 show("sosMessage",r?.message||"Alert recorded locally only.");
}
$("sosOverview").addEventListener("click",sos);$("sosRisk").addEventListener("click",sos);
$("checkin").addEventListener("click",async()=>{const r=await recordAlert("check_in","User confirmed they are okay.");show("riskAlert",r?.message||"Check-in recorded.");});

function renderLocalHistory(){
 const body=$("historyRows");if(!body)return;
 body.innerHTML=points.slice(-100).reverse().map(p=>`<tr><td>${escapeHTML(new Date(p.recorded_at).toLocaleString())}</td><td>${p.lat.toFixed(5)}</td><td>${p.lng.toFixed(5)}</td><td>${Math.round(p.accuracy)} m</td></tr>`).join("")||'<tr><td colspan="4">No points recorded this session.</td></tr>';
}
async function loadHistory(){
 try{const rows=await api(`/api/history?session_id=${encodeURIComponent(sessionId)}&limit=2000`);points=rows;renderLocalHistory();show("historyMessage",`${rows.length} saved points loaded.`);}
 catch(e){show("historyMessage","Could not load history: "+e.message);}
}
$("syncHistory").addEventListener("click",syncPending);
$("clearHistory").addEventListener("click",async()=>{if(!confirm("Delete all movement history stored on this server?"))return;try{await api("/api/history",{method:"DELETE"});points=[];renderLocalHistory();show("historyMessage","Server history cleared.");}catch(e){show("historyMessage",e.message);}});
$("fillLocation").addEventListener("click",()=>{if(currentPosition){$("reportLat").value=currentPosition.lat;$("reportLng").value=currentPosition.lng;}else navigator.geolocation?.getCurrentPosition(p=>{$("reportLat").value=p.coords.latitude;$("reportLng").value=p.coords.longitude;},onGeoError);});

$("submitReport").addEventListener("click",async()=>{
 const payload={lighting:$("reportType").value,note:$("reportNote").value,lat:Number($("reportLat").value),lng:Number($("reportLng").value)};
 if(!Number.isFinite(payload.lat)||!Number.isFinite(payload.lng)){show("reportMessage","Enter valid coordinates or use current location.");return;}
 try{const r=await api("/api/reports",{method:"POST",body:JSON.stringify(payload)});show("reportMessage",r.message);$("reportNote").value="";loadReports();}
 catch(e){show("reportMessage",e.message);}
});
async function loadReports(){
 try{const list=await api("/api/reports");$("reportList").innerHTML=list.slice().reverse().map(r=>`<article><b>${escapeHTML(r.lighting)}</b><p>${escapeHTML(r.note)}</p><small>${Number(r.lat).toFixed(5)}, ${Number(r.lng).toFixed(5)} · ${escapeHTML(r.status)} · ${escapeHTML(new Date(r.created_at).toLocaleString())}</small></article>`).join("")||"No reports yet.";}
 catch(e){$("reportList").textContent="Unable to load reports: "+e.message;}
}
$("saveGuardian").addEventListener("click",async()=>{
 const payload={name:$("guardianName").value.trim(),phone:$("guardianPhone").value.trim(),consent:$("guardianConsent").checked};
 if(!payload.name||!payload.phone||!payload.consent){show("guardianMessage","Enter name, phone and confirm consent.");return;}
 try{const r=await api("/api/guardian",{method:"POST",body:JSON.stringify(payload)});show("guardianMessage","Guardian saved. "+r.guardian.phone+". No notifications are sent by this prototype.");}
 catch(e){show("guardianMessage",e.message);}
});
$("deleteGuardian").addEventListener("click",async()=>{try{await api("/api/guardian",{method:"DELETE"});$("guardianName").value="";$("guardianPhone").value="";$("guardianConsent").checked=false;show("guardianMessage","Guardian contact deleted.");}catch(e){show("guardianMessage",e.message);}});

if("getBattery" in navigator){navigator.getBattery().then(b=>{const update=()=>{show("batteryState",`${Math.round(b.level*100)}%${b.charging?" · charging":""}`);if(b.level<=0.15&&!b.charging&& !sessionStorage.getItem("battery-warning")){sessionStorage.setItem("battery-warning","1");recordAlert("low_battery","Device battery is at or below 15%.");}};update();b.addEventListener("levelchange",update);b.addEventListener("chargingchange",update);}).catch(()=>show("batteryState","Unavailable"));}

async function init(){
 await syncPending();
 await loadReports();
 try{const g=await api("/api/guardian");if(g.length){$("guardianName").value=g[0].name||"";$("guardianPhone").value=g[0].phone||"";$("guardianConsent").checked=true;}}
 catch{}
 if("serviceWorker" in navigator){try{await navigator.serviceWorker.register("/static/sw.js");}catch(e){console.warn("Offline cache registration failed",e);}}
}
init();
