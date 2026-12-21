// Self-contained HTML for the Jira dashboard. "__DATA__" is replaced with the JSON payload.
export const JIRA_DASHBOARD_TEMPLATE = String.raw`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Jira assigned work – all spaces</title>
<style>
*{box-sizing:border-box}body{margin:0;font:14px/1.4 system-ui,sans-serif;background:#fafafa;color:#18181b}
header{padding:16px 24px;background:#fff;border-bottom:1px solid #e4e4e7}h1{margin:0;font-size:18px}.sub{color:#71717a;font-size:12px;margin-top:4px}
main{padding:16px 24px;max-width:1300px;margin:auto}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.tabs button{border:1px solid #d4d4d8;background:#fff;border-radius:999px;padding:4px 12px;cursor:pointer;font-size:12px}
.tabs button.on{background:#4f46e5;color:#fff;border-color:#4f46e5}
.err{background:#fffbeb;border:1px solid #fde68a;color:#92400e;padding:8px 12px;border-radius:8px;margin-bottom:12px;font-size:13px}
.card{background:#fff;border:1px solid #e4e4e7;border-radius:10px;padding:14px;margin-bottom:16px}h2{font-size:14px;margin:0 0 10px}
.row{display:flex;align-items:center;gap:10px;margin:5px 0}.name{width:220px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.bar{display:flex;flex:1;height:24px;border-radius:4px;overflow:hidden;background:#f4f4f5}.seg{display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:600;min-width:0;cursor:default;border-right:1px solid #fff}
.tot{width:40px;text-align:right;font-weight:600;font-size:13px}
.legend{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;font-size:12px;color:#52525b}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px}
table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:#71717a;font-weight:500;padding:6px 8px;border-bottom:1px solid #e4e4e7}td{padding:6px 8px;border-bottom:1px solid #f4f4f5;vertical-align:top}
a{color:#4f46e5;text-decoration:none}a:hover{text-decoration:underline}.muted{color:#a1a1aa}
#tip{position:fixed;display:none;max-width:420px;background:#18181b;color:#fff;padding:8px 10px;border-radius:6px;font-size:12px;pointer-events:none;z-index:9}#tip div{margin-top:2px}
input{padding:5px 10px;border:1px solid #d4d4d8;border-radius:6px;margin-bottom:10px;width:260px}
</style></head><body>
<header><h1>Jira assigned work — all accessible spaces</h1><div class="sub" id="meta"></div></header>
<main><div id="errs"></div><div class="tabs" id="tabs"></div>
<div class="card"><h2 id="ctitle"></h2><div id="chart"></div><div class="legend" id="legend"></div></div>
<div class="card"><h2>Tasks</h2><input id="q" placeholder="Filter by key, summary, person…"><table><thead><tr><th>Key</th><th>Summary</th><th>Assignee</th><th>Status</th><th>Comments</th><th>Latest comment</th></tr></thead><tbody id="rows"></tbody></table></div></main>
<div id="tip"></div>
<script>
const DATA=__DATA__;
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const PAL=["#6366f1","#0ea5e9","#14b8a6","#f59e0b","#ef4444","#a855f7","#84cc16","#ec4899","#64748b","#f97316","#06b6d4","#22c55e"];
const statuses=[...new Set(DATA.issues.map(i=>i.status))].sort();
const colour=s=>PAL[statuses.indexOf(s)%PAL.length];
const base=DATA.site.replace(/\/+$/,"");
const link=k=>base+"/browse/"+encodeURIComponent(k);
let cur="ALL";
$("meta").textContent=DATA.scope+" · "+DATA.projectsAccessible+" projects accessible · "+DATA.assignedTotal+" assigned issues in Jira ("+DATA.openAssignedTotal+" open) · generated "+DATA.generatedAt;
$("errs").innerHTML=DATA.errors.map(e=>'<div class="err">'+esc(e)+'</div>').join("");
const counts={};DATA.issues.forEach(i=>counts[i.project]=(counts[i.project]||0)+1);
const tabs=[{key:"ALL",name:"All spaces",n:DATA.issues.length}].concat(DATA.projects.filter(p=>counts[p.key]).map(p=>({key:p.key,name:p.key+" · "+p.name,n:counts[p.key]})));
$("tabs").innerHTML=tabs.map(t=>'<button data-k="'+esc(t.key)+'">'+esc(t.name)+' ('+t.n+')</button>').join("");
$("tabs").onclick=e=>{const k=e.target.dataset&&e.target.dataset.k;if(k){cur=k;render()}};
$("q").oninput=render;
const tip=$("tip");
function show(e,html){tip.innerHTML=html;tip.style.display="block";tip.style.left=Math.min(e.clientX+12,innerWidth-440)+"px";tip.style.top=(e.clientY+12)+"px"}
document.addEventListener("mouseout",e=>{if(e.target.closest&&e.target.closest(".seg"))tip.style.display="none"});
document.addEventListener("mousemove",e=>{const s=e.target.closest&&e.target.closest(".seg");if(s)show(e,s._tip)});
function render(){
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.k===cur));
  const list=DATA.issues.filter(i=>cur==="ALL"||i.project===cur);
  $("ctitle").textContent="Tasks per person by status — "+(cur==="ALL"?"all spaces":cur)+" ("+list.length+")";
  const by={};list.forEach(i=>{((by[i.assignee]=by[i.assignee]||{})[i.status]=by[i.assignee][i.status]||[]).push(i)});
  const people=Object.keys(by).sort((a,b)=>tot(by[b])-tot(by[a]));
  function tot(m){return Object.values(m).reduce((n,a)=>n+a.length,0)}
  const max=Math.max(1,...people.map(p=>tot(by[p])));
  $("chart").innerHTML=people.map(p=>{
    const segs=Object.keys(by[p]).sort().map(s=>{const a=by[p][s];
      const t='<b>'+esc(p)+' — '+esc(s)+' ('+a.length+')</b>'+a.slice(0,15).map(i=>'<div>'+esc(i.key)+': '+esc(i.summary)+'</div>').join("")+(a.length>15?'<div>… +'+(a.length-15)+' more</div>':"");
      return '<div class="seg" data-t="'+esc(t)+'" style="flex:'+a.length+';background:'+colour(s)+'">'+a.length+'</div>'}).join("");
    return '<div class="row"><div class="name" title="'+esc(p)+'">'+esc(p)+'</div><div class="bar" style="flex:0 0 '+(tot(by[p])/max*70)+'%">'+segs+'</div><div class="tot">'+tot(by[p])+'</div></div>'}).join("")||'<span class="muted">No assigned tasks.</span>';
  document.querySelectorAll(".seg").forEach(el=>{el._tip=el.dataset.t});
  const used=[...new Set(list.map(i=>i.status))].sort();
  $("legend").innerHTML=used.map(s=>'<span><i style="background:'+colour(s)+'"></i>'+esc(s)+'</span>').join("");
  const q=$("q").value.toLowerCase();
  $("rows").innerHTML=list.filter(i=>!q||(i.key+i.summary+i.assignee+i.status).toLowerCase().includes(q)).map(i=>
    '<tr><td><a href="'+esc(link(i.key))+'" target="_blank" rel="noopener">'+esc(i.key)+'</a></td><td>'+esc(i.summary)+'</td><td>'+esc(i.assignee)+'</td><td>'+esc(i.status)+'</td><td>'+i.comments+'</td><td>'+
    (i.latest?esc(i.latest.author)+' <span class="muted">('+esc(i.latest.created)+')</span>: '+esc(i.latest.text):'<span class="muted">No comments</span>')+'</td></tr>').join("");
}
render();
</script></body></html>`;

export function renderJiraDashboard(data: unknown): string {
  // "<" is escaped so the JSON can never close the script tag.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return JIRA_DASHBOARD_TEMPLATE.replace("__DATA__", () => json);
}
