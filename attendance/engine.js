const RULES={policy:"PP-01.02 (Pharmacy Attendance Policy)",windowMonths:12,tardyHalfCount:2,
 types:{scheduled:{label:"Scheduled/approved absence",pts:0},unscheduled:{label:"Unscheduled absence",pts:1},
  early:{label:"Early unscheduled departure",pts:1,approvedPts:0},tardy:{label:"Tardy",pts:"series"},
  ncns:{label:"No Call/No Show",pts:6},abandon:{label:"Job abandonment",pts:0}},
 outTypes:["scheduled","unscheduled","early","ncns","abandon"],
 leaveTags:{medical:"Documented medical emergency",family:"Documented family emergency"},leaveCite:"PP-01.02.08",
 docNoteTags:["medical","family"],
 bands:[{min:8,name:"Termination Review",cls:"b4"},{min:6,name:"Final Written Warning",cls:"b3"},{min:4,name:"Written Warning",cls:"b2"},{min:3,name:"Verbal Warning",cls:"b1"}],
 roles:["Pharmacist","Technician","Intern","Other"],
 alerts:{approachPts:1,crossedDays:14,dropDays:30},coverageFlag:{roles:["Pharmacist","Technician"],count:2},docNoteRunDays:3,
 patterns:{monFriAbsences:3,tardies:3,tardyDays:60,recentEvents:2,recentDays:30}};
const addMonths=(d,m)=>{const[y,mo,da]=d.split("-").map(Number),t=new Date(Date.UTC(y,mo-1+m,1)),last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();t.setUTCDate(Math.min(da,last));return t.toISOString().slice(0,10)};
const addDays=(d,n)=>new Date(Date.parse(d+"T00:00:00Z")+n*864e5).toISOString().slice(0,10);
const expires=e=>addMonths(e.date,RULES.windowMonths);
const isActive=(e,asOf)=>!e.deleted&&e.date<=asOf&&asOf<expires(e);
function scoreEvents(evs,asOf){
 const act=evs.filter(e=>isActive(e,asOf)).sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||"").localeCompare(b.createdAt||""));
 let tardies=0,ncns=0;const flags=[];
 const rows=act.map(e=>{let p=0,why="";const t=RULES.types[e.type];
  if(!t)why="unknown type";
  else if(e.leaveTag||e.excused)why=RULES.leaveTags[e.leaveTag]||"excused";
  else if(e.type==="tardy"){tardies++;p=tardies<=RULES.tardyHalfCount?.5:1;why="tardy #"+tardies}   // v5.7: no minutes; a logged tardy is a tardy (any stored minutesLate is ignored)
  else if(e.type==="early"){p=e.approvedEarly?t.approvedPts:t.pts;if(e.approvedEarly)why="manager-approved"}
  else{p=t.pts;if(e.type==="ncns"){ncns++;flags.push(ncns===1?"Final Written Warning (NCNS)":"2nd NCNS: further action up to termination")}
   if(e.type==="abandon")flags.push("Job abandonment: process as voluntary resignation")}
  return{e,pts:p,why}});
 return{points:rows.reduce((s,r)=>s+r.pts,0),rows,flags}}
const bandOf=p=>RULES.bands.find(b=>Math.floor(p)>=b.min)||null;
const bandRank=p=>{const b=bandOf(p);return b?RULES.bands.length-RULES.bands.indexOf(b):0};
const levelRank=name=>{const i=RULES.bands.findIndex(b=>b.name===name);return i<0?0:RULES.bands.length-i};
const nextBand=p=>[...RULES.bands].reverse().find(b=>Math.floor(p)<b.min)||null;
function nextDrop(evs,asOf){return scoreEvents(evs,asOf).rows.filter(x=>x.pts>0).map(x=>expires(x.e)).sort()[0]||null}
function alertsFor(evs,asOf){const A=RULES.alerts,p=scoreEvents(evs,asOf).points,out=[],nb=nextBand(p);
 if(nb&&nb.min-p<=A.approachPts)out.push({kind:"approach",text:`Within ${A.approachPts} pt of ${nb.name} (${p} of ${nb.min})`});
 const before=scoreEvents(evs,addDays(asOf,-A.crossedDays)).points;
 if(bandRank(p)>bandRank(before))out.push({kind:"crossed",text:`Crossed into ${bandOf(p).name} in the last ${A.crossedDays} days`});
 const d=nextDrop(evs,asOf);if(d&&d<=addDays(asOf,A.dropDays))out.push({kind:"drop",text:`Points drop on ${d} → ${scoreEvents(evs,d).points}`});
 return out}
function warningStatus(warnings,evs,asOf){const p=scoreEvents(evs,asOf).points,br=bandRank(p);
 const w=warnings.filter(x=>!x.deleted&&x.date<=asOf&&x.date>addMonths(asOf,-RULES.windowMonths)).sort((a,b)=>levelRank(b.level)-levelRank(a.level)||b.date.localeCompare(a.date))[0];
 const wr=w?levelRank(w.level):0;
 return{last:w||null,mismatch:br>wr?`${bandOf(p).name} reached; highest warning on file in 12 months: ${w?w.level+" ("+w.date+")":"none"}`:null}}
function patternsFor(evs,asOf){const P=RULES.patterns,out=[],dow=d=>new Date(d+"T00:00:00Z").getUTCDay();
 const act=evs.filter(e=>isActive(e,asOf)&&!e.excused&&!e.leaveTag);
 const mf=act.filter(e=>e.type==="unscheduled"&&(dow(e.date)===1||dow(e.date)===5)).length;
 if(mf>=P.monFriAbsences)out.push(`${mf} unscheduled absences on a Monday or Friday`);
 const t=act.filter(e=>e.type==="tardy"&&e.date>addDays(asOf,-P.tardyDays)).length;
 if(t>=P.tardies)out.push(`${t} tardies in the last ${P.tardyDays} days`);
 const r=scoreEvents(evs,asOf),rec=r.rows.filter(x=>x.pts>0&&x.e.date>addDays(asOf,-P.recentDays)).length;
 if(bandOf(r.points)&&rec>=P.recentEvents)out.push(`Pattern continues: ${rec} occurrences in ${P.recentDays} days while at ${bandOf(r.points).name}`);
 return out}
// Who's out on a date: logged events plus optional schedule rows {empId?,name,role,siteId?,siteLabel,label,partial}.
function whosOut(data,date,sched=[]){const emp=id=>data.employees.find(e=>e.id===id)||{},by={},put=(k,r)=>(by[k]||=[]).push(r);
 for(const e of data.events)if(!e.deleted&&e.date===date&&RULES.outTypes.includes(e.type))put(e.siteId,{e,emp:emp(e.empId),key:e.empId,partial:e.type==="early",source:"log"});
 for(const x of sched)put(x.siteId||"sched:"+x.siteLabel,{sched:x,emp:x.empId?emp(x.empId):{name:x.name,role:x.role},key:x.empId||"n:"+x.name,partial:!!x.partial,source:"schedule"});
 return Object.entries(by).map(([siteId,rows])=>{const full=rows.filter(r=>!r.partial),cnt=role=>new Set(full.filter(r=>r.emp.role===role).map(r=>r.key)).size,C=RULES.coverageFlag;
  return{siteId,rows,pharmacists:cnt("Pharmacist"),technicians:cnt("Technician"),flags:C.roles.filter(r=>cnt(r)>=C.count).map(r=>`${cnt(r)} ${r.toLowerCase()}s out`)}})}
// .08: leave-tagged events need documentation. .04: 3+ consecutive workday absences generally need a doctor's note (weekends bridged).
// v5.2: an attached doctor's note (data.docNotes) counts as documentation: on the event itself, or an employee-level note whose date falls in the run.
const noteCovers=(data,e,from,to)=>(data.docNotes||[]).some(n=>!n.deleted&&n.empId===e.empId&&((n.eventId&&n.eventId===e.id)||(!n.eventId&&n.date&&n.date>=(from||e.date)&&n.date<=(to||e.date))));
function docReminders(data){const out=[],ev=data.events.filter(e=>!e.deleted);
 for(const e of ev)if(RULES.docNoteTags.includes(e.leaveTag)&&!e.docNoteOnFile&&!noteCovers(data,e))out.push({empId:e.empId,date:e.date,events:[e],reason:`${RULES.leaveTags[e.leaveTag]} without documentation on file (PP-01.02.08)`});
 const byEmp={};for(const e of ev)if(e.type==="unscheduled")(byEmp[e.empId]||=[]).push(e);
 for(const[id,list]of Object.entries(byEmp)){list.sort((a,b)=>a.date.localeCompare(b.date));let run=[];
  const flush=()=>{if(run.length>=RULES.docNoteRunDays&&!run.some(x=>x.docNoteOnFile||noteCovers(data,x,run[0].date,run[run.length-1].date)))out.push({empId:id,date:run[0].date,events:run,reason:`${run.length} consecutive workday absences from ${run[0].date}, no doctor's note on file (PP-01.02.04)`});run=[]};
  for(const e of list){const p=run[run.length-1],gap=p?(Date.parse(e.date)-Date.parse(p.date))/864e5:0,fri=p&&new Date(p.date+"T00:00:00Z").getUTCDay()===5;
   if(p&&!(gap===1||(fri&&gap===3)))flush();run.push(e)}flush()}
 return out}
// ---- Local time: timestamps are stored as ISO UTC; dates and display use the computer's own time zone ----
const TZ=Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";
const _ctF=new Intl.DateTimeFormat("en-US",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true});
const _ctP=d=>_ctF.formatToParts(new Date(d)).reduce((o,x)=>(o[x.type]=x.value,o),{});
function ctDate(d){const p=_ctP(d==null?Date.now():d);return`${p.year}-${p.month}-${p.day}`}
function ctTime(iso,sec){if(!iso)return"";const t=Date.parse(iso);if(isNaN(t))return String(iso);const p=_ctP(t);return`${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}${sec?":"+p.second:""} ${p.dayPeriod}`}
const COLLS=["managers","sites","employees","events","warnings","audit","decisions","commentDecisions","photos","wdIgnore","docNotes","holidays","schedIgnore","sugDismiss"];
function migrate(d){d={managers:[],sites:[],employees:[],events:[],warnings:[],audit:[],decisions:[],commentDecisions:[],photos:[],wdIgnore:[],docNotes:[],holidays:[],schedIgnore:[],sugDismiss:[],...d};
 const sid=s=>"site-"+String(s).toLowerCase().replace(/[^a-z0-9]+/g,"-");
 d.sites=d.sites.map(s=>typeof s==="string"?{id:sid(s),name:s,active:true}:s);
 d.employees=d.employees.map(e=>({role:"Other",managerId:"",status:e.active===false?"inactive":"active",primarySiteId:e.site!=null?sid(e.site):"",...e}));
 const sn=x=>{const l=schedNamesOf(x);return l.length&&!x.scheduleNames?{...x,scheduleNames:l}:x};d.employees=d.employees.map(sn);d.managers=d.managers.map(sn);
 d.events=d.events.map(e=>e.siteId?e:{...e,siteId:(d.employees.find(x=>x.id===e.empId)||{}).primarySiteId||""});
 d.version=2;return d}
function mergeData(a,b){a=migrate(a);b=migrate(b);const out={version:2,sample:!!(a.sample||b.sample)};
 for(const k of COLLS){const m=new Map();for(const x of[...a[k],...b[k]]){const o=m.get(x.id);
  if(!o){m.set(x.id,x);continue}const ts=y=>y.updatedAt||y.createdAt||y.at||"";const w=ts(x)>ts(o)?x:o;const l=w===x?o:x;m.set(x.id,{...w,deleted:(w.restoredAt&&w.restoredAt>=ts(l))?undefined:!!(o.deleted||x.deleted)||undefined})}
  out[k]=[...m.values()]}
 const st=[a.settings,b.settings].filter(Boolean).sort((x,y)=>(y.updatedAt||"").localeCompare(x.updatedAt||""))[0];if(st)out.settings=st;
 const lb=[a.lastBackup,b.lastBackup].filter(Boolean).sort((x,y)=>(y.at||"").localeCompare(x.at||""))[0];if(lb)out.lastBackup=lb;
 const ls=[a.lastSavedBy,b.lastSavedBy].filter(Boolean).sort((x,y)=>(y.at||"").localeCompare(x.at||""))[0];if(ls)out.lastSavedBy=ls;
 const sf=[a.scheduleFile,b.scheduleFile].filter(Boolean).sort((x,y)=>(y.setAt||"").localeCompare(x.setAt||""))[0];if(sf)out.scheduleFile=sf;
 return out}
function parseWinUser(href){let u=String(href||"");try{u=decodeURIComponent(u)}catch(e){}
 const m=u.replace(/\\/g,"/").match(/^file:\/{2,}(?:localhost\/)?\/?[a-z]:\/users\/([^\/?#]+)/i);return m?m[1]:null}
function resolveActor(user,managers,selfName){if(!user)return{actorUser:null,actorName:selfName||"Unknown",selfReported:true,known:false};
 const m=(managers||[]).find(x=>(x.windowsUser||"").toLowerCase()===user.toLowerCase());return{actorUser:user,actorName:m?m.name:user,selfReported:false,known:!!m,managerId:m&&m.id}}
// Status as of a date: a stored termination date wins (inactive from that date on); otherwise the stored status.
const empStatus=(x,asOf)=>x.terminatedOn?(x.terminatedOn<=asOf?"inactive":"active"):(x.status||(x.active===false?"inactive":"active"));
// ---- Schedule workbook (read-only). Cell text decides meaning; fill colors in the workbook come from conditional formatting on that text.
const SCHED={kinds:[[/^ncns$|no ?call/i,"ncns","No Call/No Show"],[/pto/i,"pto","PTO"],[/^co$/i,"callout","Call-out"],[/leave|fmla|matern|\bloa\b/i,"leave","Leave"],[/jury/i,"jury","Jury duty"],[/^off$|\boff\b/i,"off","Off (unpaid day off)"],[/^(closed|n\/a|open)$/i,"none",""],[/train|orient/i,"training","Training"]],
 outKinds:["pto","callout","leave","jury","off","ncns"],suggest:{callout:"unscheduled",ncns:"ncns",pto:"scheduled",off:"scheduled",late:"tardy",early:"early"}};
// tentative ("?") only matters for today/future; once the date has passed the entry counts as written (CO? = call-out, shift? = worked)
function classifyCode(v,date,today){const t=String(v??"").replace(/\u00a0/g," ").trim();if(!t)return null;const code=t.replace(/\?+$/,"").trim(),k=SCHED.kinds.find(([re])=>re.test(code)),q=/\?$/.test(t);
 return{code,kind:k?k[1]:"shift",label:k?k[2]:code,tentative:q&&!(date&&today&&date<today),wasTentative:q}}
// Comment rules: every matching rule adds its category; the first match is the primary. No match -> "other" (review queue).
const COMMENT_RULES=[
 {cat:"wfh",label:"Work from home",re:/work(ing)? from home|\bwfh\b|remote/i},
 {cat:"swap",label:"Shift swap",re:/\bswap|switch(ed)? (with|shift)|trade(d)? (shift|with)/i},
 {cat:"midshift",label:"Leaves and returns (mid-shift)",re:/\breturn|come back|and back\b|step away/i},
 {cat:"late",label:"Late start",re:/\b(in late|late (today|this morning)|(come|coming|arrive|be|in)( much)? (in )?(late|later)|in to work late|in (at|by|after|around) ?\d|in @|come (in |to work )?after|will come after|come in at|comes? in at|come around|in after|before work)\b|^appointment in|^in at|^in around/i},
 {cat:"early",label:"Early leave",re:/\b(out (at|early|@)|early out|leav(e|es|ing) (at|early|by|for \d|around|mid)|off (at|@|by|around) ?\d|left early|leave early|needs? to leave|\boe\b|out for appt|out \d|appointment out|asked to leave)/i},
 {cat:"halfday",label:"Half day",re:/half day|1\/2 day|\b4 hours\b/i},
 {cat:"lunch",label:"Lunch / break",re:/lunch|\bbreak\b/i},
 {cat:"cover",label:"Covering / extra help",re:/\bcover|relie?ve|\bhelp\b|extra .*(help|coverage)|chemo help|\bwatch\b|\bmix\b/i},
 {cat:"training",label:"Training / meeting",re:/train|orientation|health ?stream|\bcpr\b|specialty|meeting|award/i},
 {cat:"hours",label:"Shift hours",re:/^(until|till) (at )?\d|^\d{1,2}(:\d\d)? ?- ?\d|working \d/i},
 {cat:"assignment",label:"Station / location",re:/^(iv ?-?\d?( (and|&) ?\d)?|c\d( (and|&) c\d)?|ec\d|e?flex.*|chemo|[ecm]|pk|float day|focus on chemo side|drug order.*|workday task|hepa filters|allometrics|north site|south site|nucleus.*)$|unpack/i},
 {cat:"admin",label:"Approval / admin note",re:/^approved|requested|pre-?hire|holiday|^ask |need to ask|depending on|reschedul|ruse|can add on|^per /i}];
const COMMENT_CATS=[...COMMENT_RULES.map(r=>[r.cat,r.label]),["other","Other (needs review)"],["ignore","Ignore / no action"]];
const catLabel=c=>(COMMENT_CATS.find(x=>x[0]===c)||[c,c])[1];
// Pharmacy hours are 7:00 am-5:00 pm. Without am/pm: 7-11 = am, 12-5 = pm. Returns {time,min,valid}; valid=false when outside 7:00-17:00.
const DAY_START=7*60,DAY_END=17*60;
function parseTimeInfo(t){t=String(t);const m=t.match(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\b/i)||t.match(/(\d{1,2}):(\d{2})/)||t.match(/\b(?:at|@|by|around|after|until|till)\s*(\d{1,2})\b/i)||t.match(/\b(noon)\b/i);
 if(!m)return null;if(/noon/i.test(m[0]))return{time:"12:00 pm",min:720,valid:true};let h=+m[1];const mm=+(m[2]||0),mmS=m[2]||"00";if(mm>59)return{time:m[0],min:NaN,valid:false};
 let h24;if(m[3])h24=h%12+(m[3].toLowerCase()==="p"?12:0);else if(h>12)h24=h;else if(h>=7&&h<=11)h24=h;else if(h===12||(h>=1&&h<=5))h24=h===12?12:h+12;else return{time:m[0].replace(/^\D+/,""),min:NaN,valid:false};
 const min=h24*60+mm,h12=h24%12||12,time=`${h12}:${mmS} ${h24<12?"am":"pm"}`;return{time,min,valid:min>=DAY_START&&min<=DAY_END}}
const parseTime=t=>{const r=parseTimeInfo(t);return r?r.time:""};
function classifyComment(t){t=String(t||"").trim();if(!t)return null;let cats=COMMENT_RULES.filter(r=>r.re.test(t)).map(r=>r.cat);
 // "covering when X leaves at 12" is about covering someone else, not this person leaving
 if(/^(help )?cover/i.test(t))cats=["cover",...cats.filter(c=>c!=="cover"&&c!=="early")];
 // a "leaves and returns" comment is not an early leave unless it also says out/leaving at a later time
 const ti=parseTimeInfo(t);
 // a time outside 7:00 am-5:00 pm can't be right for pharmacy hours: send to the review queue instead of guessing
 if(ti&&!ti.valid)return{cats:["other"],primary:"other",kind:null,time:"",text:t,auto:true,invalidTime:ti.time,matched:cats};
 const primary=cats[0]||"other",kind=cats.includes("late")?"late":cats.includes("early")&&primary!=="midshift"?"early":null;
 return{cats,primary,kind,time:ti?ti.time:"",text:t,auto:true}}
const serialToIso=(n,d1904)=>new Date(Date.UTC(d1904?1904:1899,d1904?0:11,d1904?1:30)+Math.round(n)*864e5).toISOString().slice(0,10);
const colNum=c=>[...c].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
// Sheet version rank: undated current sheet ("Pharmacists") newest; "Name mm.dd.yy" by date; anything else ("(2)", "Original", "0") older, by workbook order.
function sheetVersion(name,idx){const m=name.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})\s*$/);if(m){const y=+m[3]<100?2000+ +m[3]:+m[3];const iso=`${y}-${String(m[1]).padStart(2,"0")}-${String(m[2]).padStart(2,"0")}`;return{rank:+iso.replace(/-/g,""),date:iso}}
 if(/^(pharmacists|technicians)$/i.test(name.trim()))return{rank:99999999,date:"current"};return{rank:idx,date:"undated"}}
// sheets: [{name,state,cells:{A1:{v,f}},comments:{D2:"text"}}] -> {shifts (deduped, newest version wins; v5.2: conflicts between versions are no longer tracked),all,dupes,skipped,versions}
function parseSchedule(sheets,d1904,today){const all=[],skipped=[],versions=[];today=today||ctDate();
 sheets.forEach((sh,idx)=>{const role=/^pharm/i.test(sh.name)?"Pharmacist":/^tech/i.test(sh.name)?"Technician":null;
  const cols={},rows=new Set(),cell=(c,r)=>sh.cells[c+r];
  for(const ref of Object.keys(sh.cells)){const[,c,r]=ref.match(/^([A-Z]+)(\d+)$/);rows.add(+r);const x=sh.cells[ref];if(+r===1&&colNum(c)>=4&&typeof x.v==="number"&&x.v>30000&&x.v<80000)cols[c]=serialToIso(x.v,d1904)}
  if(!role||Object.keys(cols).length<3){skipped.push(sh.name);return}
  const ver=sheetVersion(sh.name,idx),hidden=!!(sh.state&&sh.state!=="visible");let n=0;
  let site=String((cell("A",1)||{}).v||"").trim();
  for(let r=2;r<=Math.max(...rows);r++){const a=String((cell("A",r)||{}).v??"").replace(/\u00a0/g," ").trim();if(!a||/^do not edit/i.test(a))break;
   const cs=Object.keys(cols).map(c=>[c,cell(c,r)]);
   if(cs.some(([,x])=>x&&x.f)||!cs.some(([c,x])=>(x&&String(x.v??"").trim())||sh.comments[c+r])){site=a;continue}
   for(const[c,x]of cs){const k=classifyCode(x&&x.v,cols[c],today),cm=classifyComment(sh.comments[c+r]);if(!k&&!cm)continue;n++;
    all.push({sheet:sh.name,hidden,vrank:ver.rank,vdate:ver.date,role,site,name:a,date:cols[c],ref:c+r,code:k?k.code:"",kind:k?k.kind:"",label:k?k.label:"",tentative:!!(k&&k.tentative),comment:sh.comments[c+r]||"",note:cm})}}
  const ds=Object.values(cols).sort();versions.push({sheet:sh.name,hidden,role,vdate:ver.date,from:ds[0],to:ds[ds.length-1],entries:n})});
 const by=new Map();for(const x of all){const k=x.role+"|"+norm(x.name)+"|"+x.date;(by.get(k)||by.set(k,[]).get(k)).push(x)}
 let dupes=0;const shifts=[];
 for(const list of by.values()){list.sort((a,b)=>b.vrank-a.vrank);const top={...list[0],versions:list.map(v=>v.sheet)};
  if(list.length>1)dupes++;const pv=list.filter(v=>v.kind==="pto").map(v=>v.sheet);if(pv.length)top.ptoVers=pv;shifts.push(top)}
 shifts.sort((a,b)=>a.date.localeCompare(b.date));
 return{shifts,all:all.length,dupes,skipped,versions,crossCheck:crossCheck(sheets,shifts,d1904)}}
// Cross-checks against "Future Approved PTO Requests" and "... Live Off" sheets (cached values only; never changes anything)
function crossCheck(sheets,shifts,d1904){const val=x=>x?x.v:null,date=v=>typeof v==="number"?serialToIso(v,d1904):/^\d{4}-\d\d-\d\d/.test(String(v||""))?String(v).slice(0,10):null,out={};
 const off=new Set(shifts.filter(s=>["pto","off","leave","jury","callout"].includes(s.kind)).map(s=>norm(s.name).split(" ")[0]+"|"+s.date)),known=new Set(shifts.map(s=>norm(s.name).split(" ")[0]));
 const rowsOf=sh=>{const rows={};for(const[ref,x]of Object.entries(sh.cells)){const[,c,r]=ref.match(/^([A-Z]+)(\d+)$/);(rows[r]||={})[c]=x}return Object.entries(rows).filter(([r])=>+r>1).map(([,x])=>x)};
 const fp=sheets.find(s=>/future approved pto/i.test(s.name));
 if(fp){let req=0,days=0;const missing=[];for(const r of rowsOf(fp)){const n=val(r.A),s=date(val(r.C)),e=date(val(r.D))||s;if(!n||!s)continue;req++;const first=norm(n).split(" ")[0];if(!known.has(first))continue;
  for(let d=s;d<=e;d=addDays(d,1)){const w=new Date(d+"T00:00:00Z").getUTCDay();if(w===0||w===6)continue;if(!shifts.some(x=>x.date===d))continue;days++;if(!off.has(first+"|"+d))missing.push({name:String(n),date:d})}}
  out.futurePto={requests:req,daysChecked:days,missing}}
 for(const lo of sheets.filter(s=>/live off/i.test(s.name))){let rows=0,matched=0;const unmatched=[];for(const r of rowsOf(lo)){const n=val(r.A),d=date(val(r.C));if(!n||!d)continue;rows++;
  if(off.has(norm(n).split(" ")[0]+"|"+d))matched++;else if(shifts.some(x=>x.date===d))unmatched.push({name:String(n),date:d,type:String(val(r.D)||"")})}
  (out.liveOff||=[]).push({sheet:lo.name,rows,matched,unmatched})}
 return out}
// Comment decisions (manager overrides) are stored by key; the newest decision for a key wins.
const commentKey=sh=>[sh.role,norm(sh.name),sh.date,norm(sh.comment)].join("|");
function effectiveNote(sh,decisions){if(!sh.comment)return null;const d=(decisions||[]).filter(x=>!x.deleted&&x.key===commentKey(sh)).sort((a,b)=>(b.at||"").localeCompare(a.at||""))[0];
 if(!d)return sh.note;const cat=d.category;return{cats:[cat],primary:cat,kind:cat==="late"||cat==="early"?cat:null,time:d.time||"",text:sh.comment,auto:false,decision:d}}
function commentQueue(shifts,decisions){return shifts.filter(s=>s.comment&&s.note&&s.note.primary==="other"&&!(decisions||[]).some(d=>!d.deleted&&d.key===commentKey(s)))}
// Per-person comment/OFF counts in [from,to], with repeat flags (thresholds are settings; WFH is not a remote job)
function commentStats(shifts,decisions,from,to,settings){const S={wfh:{count:3,days:60},off:{count:3,days:60},...(settings||{})},by={};
 for(const s of shifts){if(s.date<from||s.date>to)continue;const k=s.role+"|"+s.name,p=(by[k]||={name:s.name,role:s.role,site:s.site,counts:{},months:{},dates:{}});
  const add=c=>{p.counts[c]=(p.counts[c]||0)+1;(p.months[s.date.slice(0,7)]||={})[c]=((p.months[s.date.slice(0,7)]||{})[c]||0)+1;(p.dates[c]||=[]).push(s.date)};
  if(s.kind==="off")add("offday");const n=effectiveNote(s,decisions);if(n)for(const c of n.cats)add(c)}
 for(const p of Object.values(by)){p.flags=[];for(const[c,key,lab]of[["wfh","wfh","work-from-home"],["offday","off","OFF days"]]){const ds=(p.dates[c]||[]).sort(),lim=S[key];
  for(let i=0;i+lim.count-1<ds.length;i++)if((Date.parse(ds[i+lim.count-1])-Date.parse(ds[i]))/864e5<lim.days){p.flags.push(`Repeat ${lab}: ${lim.count}+ in ${lim.days} days`);break}}}
 return Object.values(by).sort((a,b)=>b.flags.length-a.flags.length||a.name.localeCompare(b.name))}
// Build-setup-from-schedule: unique people with role, section and shift count
function scheduleRoster(shifts){const m=new Map();for(const s of shifts){const k=s.role+"|"+norm(s.name),p=m.get(k)||{name:s.name,role:s.role,sections:{},shifts:0,last:""};
 p.sections[s.site]=(p.sections[s.site]||0)+1;if(s.kind==="shift"||s.kind==="training")p.shifts++;if(s.date>p.last)p.last=s.date;m.set(k,p)}
 return[...m.values()].map(p=>({...p,section:Object.entries(p.sections).sort((a,b)=>b[1]-a[1])[0][0]})).sort((a,b)=>a.role.localeCompare(b.role)||a.name.localeCompare(b.name))}
// Assumptions shown in the in-app decision log until confirmed or changed by a manager
const DEFAULT_CONFIRM={status:"default",by:"Built-in default",date:""};
const ASSUMPTIONS=[
 ["co","CO = call-out (didn't show for a scheduled shift): suggests an Unscheduled absence. NCNS is only suggested when the schedule says NCNS / No Call.",DEFAULT_CONFIRM],
 ["off","OFF = scheduled day off without pay or PTO: suggests a Scheduled absence (0 points), counts as out in Who's out, and is tracked for repeat OFF patterns.",DEFAULT_CONFIRM],
 ["tentative","A trailing \"?\" is tentative. Once the date has passed it is treated as written (CO? = call-out, shift? = worked).",DEFAULT_CONFIRM],
 ["prn","PRN / Procurement rows are their own schedule section. PRN staff still get a manager; their primary site may be \"PRN\" or a real site.",DEFAULT_CONFIRM],
 ["hoursWindow","Pharmacy hours are 7:00 am-5:00 pm only (no evenings or nights). Times without am/pm: 7-11 = am, 12-5 = pm. A comment whose time falls outside 7:00 am-5:00 pm goes to the review queue instead of being guessed.",DEFAULT_CONFIRM],
 ["offat","\"Off at <time>\" is an early leave. \"Until 3:30\" and \"7:30-1:30\" describe shift hours. A comment that starts with \"cover\" is still covering, not an early leave.",DEFAULT_CONFIRM],
 ["cover","A comment that starts with \"cover\" (\"covering when someone leaves at 12\") is about covering someone else, not this person leaving.",DEFAULT_CONFIRM],
 ["wfh","Pharmacy roles are not work-from-home jobs: repeat WFH comments are flagged (default 3 in 60 days, configurable).",DEFAULT_CONFIRM],
 ["offrepeat","Repeat OFF days are flagged (default 3 in 60 days, configurable). Informational only.",DEFAULT_CONFIRM],
 ["midshift","\"Leave at 9 and return\" is a mid-shift absence, not an early leave.",DEFAULT_CONFIRM],
 ["versions","When several sheet versions cover the same person and date, the newest wins: the current sheet, then dated sheets by date, then undated copies by workbook order.",DEFAULT_CONFIRM],
 ["history","Historical schedule data is for lookback and suggestions only: no automatic points and no enforcement start date.",DEFAULT_CONFIRM],
 ["names","Schedule names are first names; employees are linked with the Schedule name field. Live Off and Future PTO rows are compared by first name.",DEFAULT_CONFIRM],
 ["untick","In Build setup from schedule, people whose last schedule entry is over 6 months old start unticked.",DEFAULT_CONFIRM]];
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
function lev(a,b){const d=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]===b[j-1]?0:1));p=t}}return d[b.length]}
// Linked = employee.scheduleName equals it (case-insensitive). Otherwise ranked suggestions (never auto-linked).
// v5.3: a person can carry several schedule names (scheduleNames[]); scheduleName stays as the first one for older code/files. Managers can be linked too.
const schedNamesOf=p=>[...new Set([...((p&&p.scheduleNames)||[]),...(p&&p.scheduleName?[p.scheduleName]:[])].map(x=>String(x).trim()).filter(Boolean))];
function matchScheduleName(name,employees,managers){const n=norm(name),has=e=>!e.deleted&&schedNamesOf(e).some(x=>norm(x)===n),linked=employees.find(has);if(linked)return{emp:linked,suggestions:[]};
 const lm=(managers||[]).find(has);if(lm)return{emp:null,mgr:lm,suggestions:[]};
 const score=e=>{const en=norm(e.name),tk=en.split(" ");if(en===n)return 100;if(en.endsWith(" "+n)||en.startsWith(n+" "))return 90;if(tk.includes(n))return 80;
  const k=n.split(" ").length,tail=tk.slice(-k).join(" "),d=Math.min(lev(en,n),lev(tail,n),...tk.map(t=>lev(t,n)));return n.length>3&&d<=2?70-d*10:0};
 return{emp:null,suggestions:employees.map(e=>({e,s:score(e)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s).slice(0,3).map(x=>x.e)}}
// v5.6: a suggestion is resolved when ANY live event exists for that employee + date (any type: the manager may log a different type
// than suggested, e.g. "scheduled" for a suggested tardy), or an event carries its key, or it was dismissed (data.sugDismiss).
const strHash=s=>{let h=5381;for(const c of String(s))h=(h*33^c.codePointAt(0))>>>0;return h.toString(36)};
const sugKey=(sh,empId,src)=>`${sh.date}|${empId}|${strHash(src)}`;
function scheduleSuggestions(shifts,events,employees,decisions,dismissed){const out=[],dis=new Set((dismissed||[]).filter(x=>!x.deleted&&x.dismissed!==false).map(x=>x.key));
 for(const sh of shifts){const m=matchScheduleName(sh.name,employees);if(!m.emp)continue;const note=effectiveNote(sh,decisions);
  for(const kind of[sh.kind,note&&note.kind]){const type=SCHED.suggest[kind];if(!type)continue;const fromCode=kind===sh.kind,key=sugKey(sh,m.emp.id,fromCode?"code:"+sh.code:"comment:"+note.text);
   if(dis.has(key))continue;if(events.some(e=>!e.deleted&&(e.sugKey===key||e.empId===m.emp.id&&e.date===sh.date)))continue;
   if(out.some(o=>o.key===key))continue;out.push({sh,emp:m.emp,type,key,text:fromCode?`Schedule says ${sh.label} (${sh.code})`:`Schedule comment: "${note.text}"`})}}
 return out}
// Events already logged for the same employee + date (duplicate guard).
function sameDayEvents(events,empId,date,exceptId){return(events||[]).filter(e=>!e.deleted&&e.empId===empId&&e.date===date&&e.id!==exceptId)}
// ---- Workday org-chart extract (organization.xlsx + images/<Unique Identifier>.png) ----
const wdIdOf=s=>{const m=String(s||"").match(/\((\d{3,})\)\s*$/);return m?m[1]:""};
const wdRole=t=>/pharmacist/i.test(t)?"Pharmacist":/technician/i.test(t)?"Technician":/\b(intern|resident|student)\b/i.test(t)?"Intern":"Other";
function wdSite(loc){let s=String(loc||"").replace(/^[A-Z]{2,8}\s*-\s*/,"").trim();const m=s.match(/^(.+?)\s*-\s*(.+)$/);if(m&&norm(m[1])===norm(m[2]))s=m[1].trim();return s}
const WD_MGR_TITLE=/\b(manager|director)\b/i;
// rows: array of arrays (row 0 = header). Returns {people,columns,top,warnings}
function parseWorkday(rows){const H=(rows[0]||[]).map(h=>norm(h)),col=(...n)=>{for(const x of n){const i=H.indexOf(norm(x));if(i>=0)return i}return-1};
 const c={uid:col("Unique Identifier"),name:col("Name","Worker","Employee"),rep:col("Reports To","Manager"),title:col("Line Detail 1","Business Title","Job Title","Position"),loc:col("Line Detail 2","Location","Work Location"),
  hire:col("Hire Date","Original Hire Date","Most Recent Hire Date"),term:col("Termination Date","Last Day of Work"),org:col("Organization Name","Supervisory Organization")};
 if(c.name<0)throw Error("This doesn't look like a Workday org chart: no Name column.");
 const cell=(r,i)=>i<0||r[i]==null?"":r[i],warnings=[];const people=[];
 for(const r of rows.slice(1)){const raw=String(cell(r,c.name)).trim();if(!raw)continue;const name=raw.replace(/\s*\(\d+\)\s*$/,"").trim(),tk=name.split(/\s+/),id=wdIdOf(raw)||wdIdOf(cell(r,c.uid));
  if(!id)warnings.push("Rows without a Workday ID (e.g. an open requisition) were skipped.");else people.push({wdId:id,key:String(cell(r,c.uid)||raw),name,first:tk[0],last:tk.slice(1).join(" "),title:String(cell(r,c.title)).trim(),location:String(cell(r,c.loc)).trim(),
   site:wdSite(cell(r,c.loc)),role:wdRole(cell(r,c.title)),reportsKey:String(cell(r,c.rep)).trim(),hire:cell(r,c.hire),term:cell(r,c.term),org:String(cell(r,c.org)).trim()})}
 const byKey=new Map(people.map(p=>[p.key,p]));
 for(const p of people){const m=p.reportsKey?byKey.get(p.reportsKey)||people.find(x=>x.wdId===wdIdOf(p.reportsKey)):null;p.managerWd=m?m.wdId:"";if(p.reportsKey&&!m)warnings.push("A Reports To value isn't in the extract.")}
 for(const p of people)p.reports=people.filter(x=>x.managerWd===p.wdId).length;
 const tops=people.filter(p=>!p.managerWd);for(const p of tops)p.director=true;
 for(const p of people)p.mgrKind=p.director?"director":p.reports>0?"manager":WD_MGR_TITLE.test(p.title)?"manager-no-reports":"";
 return{people,columns:Object.fromEntries(Object.entries(c).map(([k,i])=>[k,i>=0?rows[0][i]:null])),top:tops.map(p=>p.wdId),warnings:[...new Set(warnings)]}}
// photo file names -> Workday ID (images/<Unique Identifier>.png, or any name ending "(123456).png")
function wdPhotoMap(names,people){const out={},byKey=new Map(people.map(p=>[norm(p.key),p.wdId]));
 for(const n of names){if(!/\.(png|jpe?g|gif|webp|bmp)$/i.test(n))continue;const base=n.split("/").pop().replace(/\.[a-z]+$/i,""),id=byKey.get(norm(base))||wdIdOf(base);if(id&&people.some(p=>p.wdId===id))out[id]=n}
 return out}
// Schedule names are first names (sometimes "First L"). Score a Workday person against one roster name, with role/site hints.
function wdSchedScore(p,r,firstCount){const rn=norm(r.name),f=norm(p.first),l=norm(p.last),full=norm(p.name),rt=rn.split(" ");let s=0,how="";
 if(rn===full){s=.98;how="full name"}else if(full.endsWith(" "+rn)&&rn.includes(" ")){s=.9;how="end of full name"}
 else if(l&&rt.length===2&&rt[0]===f&&rt[1].length<=2&&l.startsWith(rt[1])){s=.92;how="first name + initial"}
 else if(rn===f){s=firstCount>1?.6:.86;how=firstCount>1?"first name (shared by "+firstCount+" people)":"first name"}
 else if(rt[0]===f){s=.7;how="first name, other suffix"}
 else{const d=lev(rt[0],f);if(f.length>3&&d<=1){s=rt.length===2&&l&&rt[1].length<=2&&l.startsWith(rt[1])?.72:.55;how="similar first name"}}
 if(!s)return null;const hint=[];
 if(r.role&&(p.role==="Pharmacist"||p.role==="Technician")){if(r.role===p.role){s+=.04;hint.push("role")}else{s-=.3;hint.push("role differs")}}
 const ps=norm(p.site),rs=norm(r.section);if(ps&&rs&&(ps.includes(rs)||rs.includes(ps)||ps.split(" ").some(w=>w.length>3&&rs.split(" ").includes(w)))){s+=.03;hint.push("site")}
 return{name:r.name,role:r.role,section:r.section,score:Math.max(0,Math.min(.99,s)),how:how+(hint.length?" · "+hint.join(", "):"")}}
const WD_HIGH=.85;
// Match people to existing tracker employees and schedule names. Greedy one-to-one assignment, best scores first.
function wdMatch(people,employees,roster){const P=people.filter(p=>!p.director),firstCount={};for(const p of P){const f=norm(p.first);firstCount[f]=(firstCount[f]||0)+1}
 const out=new Map(P.map(p=>[p.wdId,{p,emp:null,empScore:0,empHow:"",sched:null,schedAlt:[]}]));
 // employees: Workday ID exact, then full name, then similar name
 const cand=[];for(const p of P){const n=norm(p.name);for(const e of employees){if(e.wdId){if(e.wdId===p.wdId)cand.push([1,p,e,"Workday ID"]);continue}
  const en=norm(e.name);if(en===n)cand.push([.95,p,e,"full name"]);else{const d=lev(en,n);if(n.length>5&&d<=2)cand.push([d===1?.75:.6,p,e,"similar name"]);
   else if(norm(p.first)===en.split(" ")[0]&&norm(p.last)&&en.split(" ").slice(-1)[0]===norm(p.last))cand.push([.9,p,e,"first + last name"])}}}
 const usedE=new Set();for(const[s,p,e,how]of cand.sort((a,b)=>b[0]-a[0])){const o=out.get(p.wdId);if(o.emp||usedE.has(e.id))continue;o.emp=e;o.empScore=s;o.empHow=how;usedE.add(e.id)}
 // schedule: an employee already linked by Schedule name keeps it
 const linked=new Set();for(const o of out.values())if(o.emp&&o.emp.scheduleName){const r=roster.find(x=>norm(x.name)===norm(o.emp.scheduleName));o.sched={name:o.emp.scheduleName,role:r&&r.role,section:r&&r.section,score:1,how:"already linked"};linked.add(norm(o.emp.scheduleName))}
 const sc=[];for(const o of out.values()){if(o.sched)continue;for(const r of roster){if(linked.has(norm(r.name)))continue;const x=wdSchedScore(o.p,r,firstCount[norm(o.p.first)]);if(x)sc.push([o,x])}}
 const usedS=new Set();for(const[o,x]of sc.sort((a,b)=>b[1].score-a[1].score)){if(o.sched||usedS.has(norm(x.name))){if(!o.sched)o.schedAlt.push(x);continue}o.sched=x;usedS.add(norm(x.name))}
 for(const[o,x]of sc)if(o.sched&&o.sched!==x&&!o.schedAlt.includes(x)&&o.schedAlt.length<3)o.schedAlt.push(x);
 for(const o of out.values()){const sc2=[o.emp?o.empScore:null,o.sched?o.sched.score:null].filter(x=>x!=null);if(o.sched&&o.schedAlt.some(a=>a.score>=o.sched.score-.05)){o.sched.score=Math.min(o.sched.score,.7);o.sched.how+=" · close alternative"}
  o.conf=sc2.length?Math.min(...[o.emp?o.empScore:1,o.sched?o.sched.score:1]):0;o.level=!sc2.length?"unmatched":o.conf>=WD_HIGH?"high":"low"}
 return[...out.values()]}
// Compare an extract with the data file. Returns review rows (nothing is applied here).
function wdPlan(wd,data,roster,photoHashes,asOf){const ign=new Set((data.wdIgnore||[]).filter(x=>x.ignored&&!x.deleted).map(x=>x.id));const emps=data.employees.filter(e=>!e.deleted),mgrs=data.managers.filter(m=>!m.deleted),sites=data.sites.filter(s=>!s.deleted),rows=[],ph=new Map((data.photos||[]).filter(x=>!x.deleted).map(x=>[x.id,x.hash]));
 const mgrFor=p=>mgrs.find(m=>m.wdId===p.wdId)||mgrs.find(m=>!m.wdId&&norm(m.name)===norm(p.name))||null,siteFor=n=>n?sites.find(s=>norm(s.name)===norm(n))||null:null;
 const byWd=new Map(wd.people.map(p=>[p.wdId,p]));
 for(const p of wd.people.filter(p=>p.mgrKind)){const m=mgrFor(p),ch=[];if(m){if(m.name!==p.name&&m.wdId)ch.push(["name",m.name,p.name]);if(!m.wdId)ch.push(["Workday ID","",p.wdId]);if((m.title||"")!==p.title)ch.push(["title",m.title||"",p.title]);
   if(p.director&&m.kind!=="director"&&m.active!==false&&!m.wdId)ch.push(["kind",m.kind||"manager","director"])}
  const kind=m?(ch.length?"update":"same"):"new",conf=m?(m.wdId===p.wdId?1:.9):p.mgrKind==="manager"?.95:p.mgrKind==="director"?.9:.5;
  rows.push({rid:"m:"+p.wdId,type:"manager",kind,p,mgr:m,changes:ch,mgrKind:p.mgrKind,conf,level:p.mgrKind==="manager-no-reports"?"low":kind==="same"?"same":"high",
   action:kind==="same"?"skip":p.mgrKind==="manager"?"accept":p.mgrKind==="director"?(m&&m.kind!=="director"?"skip":"accept"):"ignore",asManager:p.mgrKind!=="director"||!!(m&&m.kind!=="director"&&m.active!==false),
   photo:photoHashes[p.wdId]&&photoHashes[p.wdId]!==ph.get(p.wdId)?photoHashes[p.wdId]:null})}
 const people=wd.people.filter(p=>!p.director&&(p.mgrKind!=="manager"||emps.some(e=>e.wdId===p.wdId)));
 for(const o of wdMatch(people,emps,roster)){const p=o.p,e=o.emp,ch=[],mgrWd=byWd.get(p.managerWd),mgrRec=mgrWd&&mgrFor(mgrWd);
  if(e){if(e.wdId&&e.name!==p.name)ch.push(["name",e.name,p.name]);if(!e.wdId)ch.push(["Workday ID","",p.wdId]);if((e.title||"")!==p.title)ch.push(["title",e.title||"",p.title]);
   if(e.wdManagerId!==undefined&&e.wdManagerId!==p.managerWd)ch.push(["manager",(byWd.get(e.wdManagerId)||{name:e.wdManagerId||"—"}).name,mgrWd?mgrWd.name:"—"]);else if(e.wdManagerId===undefined&&mgrRec&&e.managerId!==mgrRec.id)ch.push(["manager",(mgrs.find(m=>m.id===e.managerId)||{name:"—"}).name,mgrRec.name]);
   const s=siteFor(p.site);if(p.site&&e.wdSite!==undefined&&e.wdSite!==p.site)ch.push(["site",e.wdSite||"—",p.site]);else if(p.site&&e.wdSite===undefined&&(!s||s.id!==e.primarySiteId))ch.push(["site",(sites.find(x=>x.id===e.primarySiteId)||{name:"—"}).name,p.site]);
   if(o.sched&&o.sched.how!=="already linked"&&norm(e.scheduleName||"")!==norm(o.sched.name))ch.push(["schedule name",e.scheduleName||"",o.sched.name]);
   if(p.term&&!e.terminatedOn)ch.push(["termination",""," "+p.term])}
  const photo=photoHashes[p.wdId]&&photoHashes[p.wdId]!==ph.get(p.wdId)?photoHashes[p.wdId]:null,kind=e?(ch.length||photo?"update":"same"):"new";
  rows.push({rid:"e:"+p.wdId,type:"employee",kind,p,emp:e,empHow:o.empHow,empScore:o.empScore,sched:o.sched,schedAlt:o.schedAlt,conf:o.conf,level:kind==="same"&&o.level==="high"?"same":o.level,changes:ch,photo,
   mgrWd:p.managerWd,mgrIsDirector:!!(mgrWd&&mgrWd.director),site:p.site,action:kind==="same"?"skip":o.level==="high"?"accept":!o.sched&&!e?"ignore":"review"})}
 // leavers: active employees with a Workday ID no longer in the extract (never deleted; proposed as terminations)
 for(const e of emps)if(e.wdId&&!byWd.has(e.wdId)&&!ign.has(e.wdId)&&empStatus(e,asOf)!=="inactive")rows.push({rid:"x:"+e.id,type:"leaver",kind:"leaver",emp:e,p:{name:e.name,wdId:e.wdId,title:e.title||""},conf:1,level:"low",termDate:asOf,action:"review",changes:[["status","active","terminated"]]});
 // persistent "Ignore (not tracked)" decisions: shown only on request, never re-proposed
 for(const r of rows)if(r.p&&ign.has(r.p.wdId)&&r.type!=="leaver"){r.ignored=true;r.level="ignored";r.action="skip"}
 const ord={unmatched:0,low:1,high:2,same:3,ignored:4};rows.sort((a,b)=>ord[a.level]-ord[b.level]||(a.type==="manager"?-1:0)-(b.type==="manager"?-1:0)||a.p.name.localeCompare(b.p.name));
 const count=k=>rows.filter(r=>r.type==="employee"&&r.level===k).length;
 return{rows,stats:{people:wd.people.length,managers:rows.filter(r=>r.type==="manager").length,high:count("high"),low:count("low"),unmatched:count("unmatched"),same:count("same"),leavers:rows.filter(r=>r.type==="leaver").length,newHires:rows.filter(r=>r.type==="employee"&&r.kind==="new").length,photos:rows.filter(r=>r.photo&&!r.ignored).length,ignored:rows.filter(r=>r.ignored).length,proposedIgnore:rows.filter(r=>r.action==="ignore").length,tracked:rows.filter(r=>r.type==="employee"&&!r.ignored&&r.action!=="ignore").length}}}
// ---- Staffing & leave analytics: computed live from the parsed schedule (newest version per person+date) and tracker events ----
const AN_OUT=["pto","callout","ncns","off","leave","jury"],AN_EXPECT=["shift","training","callout","ncns"],AN_SCHED=["shift","training","pto","callout","ncns","off","leave","jury"];
const dowOf=d=>new Date(d+"T00:00:00Z").getUTCDay(),daysBetween=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
// filter schedule rows; f = {from,to,site,role,mgr,emp}; employee/manager filters use linked Schedule names
function anFilter(shifts,employees,f){const cache=new Map(),empOf=n=>{if(!cache.has(n))cache.set(n,matchScheduleName(n,employees).emp);return cache.get(n)};
 return shifts.filter(s=>s.date>=f.from&&s.date<=f.to&&(!f.role||s.role===f.role)&&(!f.site||s.site===f.site)).map(s=>({...s,emp:empOf(s.name)}))
  .filter(s=>(!f.mgr||(s.emp&&s.emp.managerId===f.mgr))&&(!f.emp||(s.emp&&s.emp.id===f.emp)))}
// leave episodes: consecutive Leave entries for one person (gaps of up to 4 calendar days, e.g. a weekend, join)
function leaveEpisodes(rows,asOf){const by={};for(const r of rows)if(r.kind==="leave")(by[r.role+"|"+r.name]||=[]).push(r);const eps=[];
 for(const[k,l]of Object.entries(by)){l.sort((a,b)=>a.date.localeCompare(b.date));let cur=null;for(const r of l){if(cur&&daysBetween(cur.end,r.date)<=4){cur.end=r.date;cur.days++}else{cur={key:k,name:r.name,role:r.role,site:r.site,emp:r.emp,start:r.date,end:r.date,days:1};eps.push(cur)}}}
 for(const e of eps)e.active=e.start<=asOf&&daysBetween(e.end,asOf)<=4&&e.end>=addDays(asOf,-4);return eps}
// Bradford factor B = S² × D: S = spells (runs of consecutive unplanned absence days), D = unplanned absence days. Informational only.
function bradford(rows,events,employees){const by={};for(const r of rows)(by[r.role+"|"+r.name]||=[]).push(r);const out=[];
 for(const l of Object.values(by)){l.sort((a,b)=>a.date.localeCompare(b.date));let S=0,D=0,prev=false;const e=l[0].emp,seen=new Set();
  for(const r of l){const u=r.kind==="callout"||r.kind==="ncns";if(u){D++;seen.add(r.date);if(!prev)S++}if(r.kind!=="none")prev=u}
  if(e)for(const ev of events.filter(x=>!x.deleted&&x.empId===e.id&&(x.type==="unscheduled"||x.type==="ncns")&&x.date>=l[0].date&&x.date<=l[l.length-1].date&&!seen.has(x.date))){D++;S++}
  out.push({name:l[0].name,role:l[0].role,site:l[0].site,emp:e,spells:S,days:D,score:S*S*D})}
 return out.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name))}
// PRN pool per role. PRN employees = active employees whose primary site is a PRN site; each has prnSites (eligible site ids; empty = not yet set = any site).
// Fallback when no PRN employees exist: the Setup headcount (settings.prn), eligible for every site.
function prnPool(data,shifts,settings){const prnSites=new Set(data.sites.filter(s=>/\bprn\b/i.test(s.name)).map(s=>s.id)),sn=id=>(data.sites.find(s=>s.id===id)||{}).name||"",pool={Pharmacist:[],Technician:[]};
 for(const e of data.employees)if(!e.deleted&&prnSites.has(e.primarySiteId)&&empStatus(e,ctDate())!=="inactive"&&pool[e.role])pool[e.role].push({id:e.id,name:e.name,schedName:e.scheduleName||"",sites:(e.prnSites||[]).length?new Set(e.prnSites.map(sn).map(norm)):null});
 if(pool.Pharmacist.length||pool.Technician.length)return{...pool,source:"PRN employees in Setup"};
 const o=(settings||{}).prn||{};for(const r of["Pharmacist","Technician"])for(let i=0;i<(+o[r]||0);i++)pool[r].push({id:"hc-"+r+i,name:`PRN ${r==="Pharmacist"?"RPh":"tech"} ${i+1}`,schedName:"",sites:null,anon:true});
 return{...pool,source:o.Pharmacist!=null||o.Technician!=null?"Setup headcount (all sites)":"none set"}}
const prnCounts=(data,shifts,settings)=>{const p=prnPool(data,shifts,settings);return{Pharmacist:p.Pharmacist.length,Technician:p.Technician.length,source:p.source}};
// eligibility: a PRN person can cover a site when no eligible sites are set or the site (schedule section) matches one by name (either contains the other)
const prnEligible=(p,site)=>{if(!p.sites)return true;const n=norm(site);for(const x of p.sites)if(x&&(x===n||n.includes(x)||x.includes(n)))return true;return false};
// Maximum bipartite matching (augmenting paths): PRN people <-> open slots (one slot per PRN needed at a site), each person covers at most one site per day.
function prnMatch(slots,people){const own=new Array(slots.length).fill(-1),pTo=new Array(people.length).fill(-1);
 const tryP=(pi,seen)=>{for(let si=0;si<slots.length;si++){if(seen[si]||!prnEligible(people[pi],slots[si].site))continue;seen[si]=true;if(own[si]<0||tryP(own[si],seen)){own[si]=pi;pTo[pi]=si;return true}}return false};
 people.forEach((_,pi)=>tryP(pi,[]));return own}
// PRN coverage per day: a site/role needs PRN when out > what the site absorbs (default 1 per site, editable per site).
function prnCoverage(shifts,pool,opt){const o={absorb:1,absorbBySite:{},inclLeave:true,skipSites:/^managers?$/i,...opt},cell={},outNames={};
 const isPrnSec=s=>/\bprn\b/i.test(s.site);
 for(const s of shifts){if(!AN_OUT.includes(s.kind))continue;(outNames[s.date]||=new Set()).add(norm(s.name));if(!o.inclLeave&&s.kind==="leave")continue;if(!/^(Pharmacist|Technician)$/.test(s.role)||isPrnSec(s)||(o.skipSites&&o.skipSites.test(s.site)))continue;
  const k=s.date+"|"+s.site+"|"+s.role;(cell[k]||={date:s.date,site:s.site,role:s.role,out:0,names:[]}).out++;cell[k].names.push(s.name)}
 const prnOutAnon={};for(const s of shifts)if(AN_OUT.includes(s.kind)&&isPrnSec(s)){const k=s.date+"|"+s.role;(prnOutAnon[k]||=new Set()).add(norm(s.name))}
 const days={};for(const c of Object.values(cell)){const ab=o.absorbBySite[c.site]!=null?+o.absorbBySite[c.site]:o.absorb;c.absorb=ab;c.need=Math.max(0,c.out-ab);if(c.out<2&&!c.need)continue;if(!c.need&&c.out<2)continue;
  const d=(days[c.date]||={date:c.date,sites:[],need:{Pharmacist:0,Technician:0}});d.sites.push(c);d.need[c.role]+=c.need}
 for(const d of Object.values(days)){d.avail={};d.short={};d.assign=[];for(const r of["Pharmacist","Technician"]){const outs=outNames[d.date]||new Set(),anonOut=(prnOutAnon[d.date+"|"+r]||new Set()).size;
   let ppl=(pool[r]||[]).filter(p=>!(p.schedName&&outs.has(norm(p.schedName)))&&!outs.has(norm(p.name)));if(ppl.length&&ppl.every(p=>p.anon))ppl=ppl.slice(0,Math.max(0,ppl.length-anonOut));
   const slots=[];for(const c of d.sites.filter(c=>c.role===r))for(let i=0;i<c.need;i++)slots.push(c);const own=prnMatch(slots,ppl);
   slots.forEach((c,si)=>{c.covered=(c.covered||0)+(own[si]>=0?1:0);if(own[si]>=0){(c.prn||=[]).push(ppl[own[si]].name);d.assign.push({site:c.site,role:r,prn:ppl[own[si]].name})}});
   d.avail[r]=ppl.length;d.short[r]=slots.filter((_,si)=>own[si]<0).length}
  for(const c of d.sites)c.short=c.need-(c.covered||0);d.managerPickup=d.short.Pharmacist+d.short.Technician>0}
 return Object.values(days).filter(d=>d.sites.some(c=>c.out>=2||c.need>0)).sort((a,b)=>a.date.localeCompare(b.date))}
// PTO lead time (lower bound): days between the earliest dated schedule version that already shows the PTO and the PTO date
function ptoLead(r){if(r.kind!=="pto")return null;const vs=(r.ptoVers||r.versions||[r.sheet]).map(n=>sheetVersion(n,0).date).filter(d=>/^\d{4}-/.test(d)).sort();
 if(!vs.length)return null;const l=daysBetween(vs[0],r.date);return l>=0?l:null}
function analytics(shifts,data,f,asOf,settings){const rows=anFilter(shifts,data.employees,f),cnt={};for(const r of rows)cnt[r.kind]=(cnt[r.kind]||0)+1;const n=k=>cnt[k]||0;
 const sched=AN_SCHED.reduce((a,k)=>a+n(k),0),expect=AN_EXPECT.reduce((a,k)=>a+n(k),0),unpl=n("callout")+n("ncns"),people=new Set(rows.filter(r=>AN_SCHED.includes(r.kind)).map(r=>r.role+"|"+r.name)).size;
 const months={};for(const r of rows){const m=r.date.slice(0,7),x=(months[m]||={m,pto:0,unpl:0,off:0,leave:0,expect:0,sched:0});if(r.kind==="pto")x.pto++;if(r.kind==="callout"||r.kind==="ncns")x.unpl++;if(r.kind==="off")x.off++;if(r.kind==="leave")x.leave++;if(AN_EXPECT.includes(r.kind))x.expect++;if(AN_SCHED.includes(r.kind))x.sched++}
 const heat={};for(const r of rows)if(AN_OUT.includes(r.kind))heat[r.date]=(heat[r.date]||0)+1;
 const leads=rows.map(ptoLead).filter(x=>x!=null),evLeads=data.events.filter(e=>!e.deleted&&e.type==="scheduled"&&e.createdAt&&e.date>=f.from&&e.date<=f.to).map(e=>daysBetween(ctDate(e.createdAt),e.date)).filter(x=>x>=0);
 const dow=[0,0,0,0,0,0,0];for(const r of rows)if(r.kind==="callout"||r.kind==="ncns")dow[dowOf(r.date)]++;
 const per={};for(const r of rows){const k=r.role+"|"+r.name,p=(per[k]||={name:r.name,role:r.role,site:r.site,emp:r.emp,callout:0,off:0,pto:0,expect:0,adjPto:0});if(r.kind==="callout"||r.kind==="ncns")p.callout++;if(r.kind==="off")p.off++;if(r.kind==="pto")p.pto++;if(AN_EXPECT.includes(r.kind))p.expect++}
 // call-outs next to PTO/OFF or a weekend (Mon/Fri) for the same person: informational pattern
 const byP={};for(const r of rows)(byP[r.role+"|"+r.name]||={})[r.date]=r.kind;let adjWeekend=0,adjPto=0;
 for(const r of rows)if(r.kind==="callout"||r.kind==="ncns"){const d=dowOf(r.date);if(d===1||d===5)adjWeekend++;const m=byP[r.role+"|"+r.name],nb=[addDays(r.date,-1),addDays(r.date,1),addDays(r.date,d===1?-3:d===5?3:0)].map(x=>m[x]);if(nb.some(k=>k==="pto"||k==="off")){adjPto++;per[r.role+"|"+r.name].adjPto++}}
 const eps=leaveEpisodes(rows,asOf),outByDay={};for(const r of rows)if(AN_OUT.includes(r.kind)){const k=r.date+"|"+r.site+"|"+r.role;(outByDay[k]||=[]).push(r)}
 let overlap=0;for(const r of rows)if(r.kind==="leave"&&(outByDay[r.date+"|"+r.site+"|"+r.role]||[]).some(x=>x.name!==r.name))overlap++;
 const years=Math.max(1/365,(daysBetween(f.from,f.to)+1)/365);
 const pool=prnPool(data,shifts,settings),prn={Pharmacist:pool.Pharmacist.length,Technician:pool.Technician.length,source:pool.source,pool},fullCov=anFilter(shifts,data.employees,{...f,mgr:"",emp:""}),cov=prnCoverage(fullCov,pool,{absorb:thGet(settings,"prn.absorb"),absorbBySite:(settings&&settings.absorbBySite)||{},inclLeave:f.inclLeave!==false});
 return{rows:rows.length,people,counts:cnt,sched,expect,unpl,
  rates:{absence:sched?(unpl+n("pto")+n("off")+n("leave")+n("jury"))/sched:0,unplanned:expect?unpl/expect:0,off:sched?n("off")/sched:0,ptoPerPersonYear:people?n("pto")/people/years:0},
  months:Object.values(months).sort((a,b)=>a.m.localeCompare(b.m)),heat,lead:{n:leads.length,median:median(leads),mean:leads.length?leads.reduce((a,b)=>a+b,0)/leads.length:0,under14:leads.filter(x=>x<((settings&&settings.th&&settings.th["pto.shortNotice"])||14)).length,events:{n:evLeads.length,median:median(evLeads)}},
  dow,patterns:{adjWeekend,adjPto},perPerson:Object.values(per).filter(p=>p.expect||p.pto||p.off).sort((a,b)=>b.callout-a.callout||a.name.localeCompare(b.name)),
  leave:{episodes:eps.length,active:eps.filter(e=>e.active).length,days:n("leave"),meanDays:eps.length?n("leave")/eps.length:0,medianDays:median(eps.map(e=>e.days)),longest:eps.reduce((a,e)=>Math.max(a,e.days),0),overlapDays:overlap,list:eps},
  bradford:bradford(rows,data.events,data.employees),prn,coverage:cov,lookahead:cov.filter(d=>d.date>=asOf)}}
if(typeof module!=="undefined")module.exports={prnPool,prnMatch,prnEligible,analytics,anFilter,leaveEpisodes,bradford,prnCounts,prnCoverage,ptoLead,TZ,ctDate,ctTime,parseWorkday,wdPhotoMap,wdMatch,wdPlan,wdSchedScore,wdSite,wdRole,wdIdOf,WD_HIGH,SCHED,COMMENT_RULES,COMMENT_CATS,ASSUMPTIONS,classifyCode,classifyComment,parseSchedule,sheetVersion,crossCheck,commentKey,effectiveNote,commentQueue,commentStats,scheduleRoster,parseTime,parseTimeInfo,matchScheduleName,scheduleSuggestions,serialToIso,empStatus,RULES,addMonths,addDays,expires,scoreEvents,bandOf,bandRank,nextBand,nextDrop,alertsFor,warningStatus,patternsFor,whosOut,docReminders,migrate,mergeData,parseWinUser,resolveActor};

// ---- v5.2: configurable thresholds. data.settings.th = {key:value}; anything missing uses the default. ----
const TH_DEFAULTS=[
 ["patterns.monFriAbsences","Pattern flags","Mon/Fri flag: unscheduled absences on a Monday or Friday (12-month window)",3],
 ["patterns.tardies","Pattern flags","Frequent tardies flag: counted tardies",3],["patterns.tardyDays","Pattern flags","… within this many days",60],
 ["patterns.recentEvents","Pattern flags","Pattern continues: occurrences while at a warning level",2],["patterns.recentDays","Pattern flags","… within this many days",30],
 ["wfh.count","Pattern flags","Repeat WFH flag: count",3],["wfh.days","Pattern flags","… within this many days",60],
 ["off.count","Pattern flags","Repeat OFF flag: count",3],["off.days","Pattern flags","… within this many days",60],
 ["alerts.approachPts","Alerts","Approaching: within this many points of the next level",1],["alerts.crossedDays","Alerts","Crossed: level went up within this many days",14],["alerts.dropDays","Alerts","Drops soon: a point expires within this many days",30],
 ["coverage.count","Coverage","Coverage flag: this many pharmacists or technicians out at one site",2],["prn.absorb","Coverage","PRN: outs each site absorbs by default (per-site overrides on Analytics → PRN coverage)",1],
 ["doc.runDays","Doctor's notes","Doctor's note reminder: consecutive workday unscheduled absences",3],
 ["bradford.watch","Bradford factor","Bradford 'Watch' band from this score",50],["bradford.high","Bradford factor","Bradford 'High' band from this score",200],
 ["pto.shortNotice","PTO","PTO short notice: under this many days' lead time",14],
 ["backup.days","Backups","Automatic backup when the last backup is older than this many days",7]];
function thGet(settings,key){const s=settings||{},th=s.th||{},d=TH_DEFAULTS.find(x=>x[0]===key);if(th[key]!=null&&th[key]!=="")return+th[key];
 const legacy={"wfh.count":s.wfh&&s.wfh.count,"wfh.days":s.wfh&&s.wfh.days,"off.count":s.off&&s.off.count,"off.days":s.off&&s.off.days,"prn.absorb":s.prnAbsorb}[key];return legacy!=null?+legacy:d?d[3]:undefined}
function applyThresholds(settings){const g=k=>thGet(settings,k);
 Object.assign(RULES.patterns,{monFriAbsences:g("patterns.monFriAbsences"),tardies:g("patterns.tardies"),tardyDays:g("patterns.tardyDays"),recentEvents:g("patterns.recentEvents"),recentDays:g("patterns.recentDays")});
 Object.assign(RULES.alerts,{approachPts:g("alerts.approachPts"),crossedDays:g("alerts.crossedDays"),dropDays:g("alerts.dropDays")});RULES.coverageFlag.count=g("coverage.count");RULES.docNoteRunDays=g("doc.runDays");return RULES}
const bradfordBand=(score,settings)=>score>=thGet(settings,"bradford.high")?"High":score>=thGet(settings,"bradford.watch")?"Watch":"Low";
// ---- v5.2: latest corrective action on file (any date) ----
function latestWarning(data,empId){return(data.warnings||[]).filter(w=>!w.deleted&&w.empId===empId).sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||"").localeCompare(a.createdAt||""))[0]||null}
// ---- v5.2: setup readiness (three required items) and backup due ----
function setupReadiness(o){const wd=!!((o.data.audit||[]).some(a=>/^Workday import/.test(a.reason||"")));
 return[{key:"file",label:"JSON data file",done:!!o.hasFile},{key:"sched",label:"Schedule link",done:!!o.hasSched},{key:"workday",label:"Workday import (at least once)",done:wd}]}
function backupDue(last,nowIso,days){if(!last||!last.at)return true;return(Date.parse(nowIso)-Date.parse(last.at))/864e5>(days==null?7:days)}
const backupName=iso=>"attendance-backup-"+ctDate(iso)+"T"+ctTime(iso).replace(/^.* (\d+):(\d+) (AM|PM)$/,(m,h,mi,ap)=>String((+h%12)+(ap==="PM"?12:0)).padStart(2,"0")+mi)+".json";
const NOTE_TYPES=/\.(pdf|jpe?g|png|webp|gif|heic|heif)$/i,noteKind=n=>/\.pdf$/i.test(n)?"pdf":/\.(heic|heif)$/i.test(n)?"heic":"image";
// ---- v5.2: glossary (id, term, definition, policy reference, worked example, auto-link pattern) ----
const GLOSSARY=[
 ["point","Point / occurrence","One unit of the attendance score. The tracker shows points as occurrences; fractional totals round down for the warning level.","PP-01.02.05–.07, .11","Two tardies (0.5 + 0.5) and one unscheduled absence (1) = 2 occurrences.",/\b(points?|occurrences?)\b/i],
 ["occurrence","Occurrence","An attendance event that counts toward corrective action: unscheduled absence 1, early unscheduled departure 1, No Call/No Show 6, tardies per the series rule.","PP-01.02.06, .07","An unscheduled absence on 2026-03-02 is 1 occurrence until it expires on 2027-03-02.",null],
 ["tardy","Tardy","A late arrival the manager logs as tardy (logging it means it was past the policy's lateness threshold; minutes are not recorded). The 1st and 2nd tardies in the window are 0.5 each; the 3rd and later are 1 each.","PP-01.02 Definitions: Tardy, .05","Three tardies in the window = 0.5 + 0.5 + 1 = 2 occurrences.",/\btard(y|ies)\b/i],
 ["unscheduled","Unscheduled absence","An absence that is not prearranged or approved as defined in the PTO policy: 1 occurrence (0 with a documented medical or family emergency).","PP-01.02 Definitions: Unscheduled Absence, .06, .08","Calling in sick the morning of the shift = unscheduled absence = 1, even if PTO pays the hours (.17).",/\bunscheduled absences?\b/i],
 ["scheduled","Scheduled absence","A previously scheduled and approved absence (approved PTO): 0 occurrences.","PP-01.02.06, .14–.15","PTO requested two weeks ahead and approved by the site manager = 0.",/\bscheduled(\/approved)? absences?\b/i],
 ["early","Early departure","Leaving before the scheduled end of work without prior approval: 1 occurrence; 0 when the manager approves it.","PP-01.02 Definitions: Early Unscheduled Departure from Work, .06","Leaves at 2 pm without asking = 1; manager approved = 0.",/\bearly (unscheduled )?departures?\b/i],
 ["ncns","NCNS (No Call/No Show)","An unscheduled absence without notifying the direct supervisor/manager: 6 occurrences and a Final Written Warning; a second leads to further action up to termination.","PP-01.02 Definitions: No Call/No Show, .07","One NCNS on an otherwise clean record = 6 occurrences (Final Written Warning).",/\b(NCNS|No Call\/No Show)\b/],
 ["abandon","Job abandonment","Three consecutive workdays without notice, or leaving with evident intent not to return: processed as a voluntary resignation.","PP-01.02.09","Absent Mon, Tue, Wed with no contact = job abandonment.",/\bjob abandonment\b/i],
 ["expiry","Expiry (12-month window)","Each event counts for 12 months from its own date, then drops off.","PP-01.02.10","An event on 2026-10-23 counts through 2027-10-22 and drops off on 2027-10-23.",/\b(expiry|expires|12-month expiry)\b/i],
 ["levels","Warning levels","3 = Verbal Warning, 4–5 = Written Warning, 6–7 = Final Written Warning, 8+ = Termination Review. Totals round down (3.5 = Verbal).","PP-01.02.11, .12","5.5 occurrences = Written Warning; 6 = Final Written Warning.",/\b(warning levels?|Verbal Warning|Written Warning|Final Written Warning|Termination Review)\b/i],
 ["approaching","Approaching","Alert: the next warning level is within the set number of points (default 1).","Tracker alert (informs only)","At 2.5 points, Verbal Warning (3) is 0.5 away: Approaching.",/\bapproaching\b/i],
 ["crossed","Crossed","Alert: the level today is higher than it was the set number of days ago (default 14).","Tracker alert (informs only)","2.5 points ten days ago, 3.5 today: Crossed into Verbal Warning.",/\bcrossed\b/i],
 ["dropping","Dropping (drops soon)","Alert: a point-bearing event expires within the set number of days (default 30). Shows the date and new total.","PP-01.02.10","A 1-point absence from 2025-11-10 drops on 2026-11-10: total 4 → 3.",/\b(drops? soon|dropping|next drop)\b/i],
 ["mismatch","Mismatch","The current level is higher than the highest corrective action recorded in the last 12 months.","PP-01.02.11–.13","4.5 points (Written) with only a Verbal on file = mismatch until the Written Warning is recorded.",/\bmismatch(es)?\b/i],
 ["corrective","Corrective action","A warning actually given and recorded on the Corrective actions page (Verbal, Written, Final Written, Termination Review).","PP-01.02.11–.12","Record a Written Warning dated 2026-10-20; the warning-level table shows 'Written Warning · 2026-10-20'.",/\bcorrective actions?\b/i],
 ["coverage","Coverage","Who's out flag when the set number (default 2) of pharmacists or technicians are out at one site on one day, including scheduled PTO.","PP-01.02.02","Two technicians on PTO at the same site on Monday = coverage flag.",/\bcoverage\b/i],
 ["prn","PRN","As-needed staff who fill gaps. PRN employees have primary site PRN and a list of eligible sites; each covers at most one site per day.","Department practice (not in PP-01.02)","3 techs out at a site that absorbs 1 = 2 PRN slots; with one eligible PRN tech free, 1 is a manager pickup.",/\bPRN\b/],
 ["pickup","Manager pickup","A PRN slot that no eligible, available PRN person could fill, so a manager must cover.","Department practice","See PRN.",/\bmanager pickups?\b/i],
 ["bradford","Bradford factor","B = S² × D, S = spells of unplanned absence, D = days. Informational only, never points. Bands: Low, Watch (default 50+), High (default 200+).","Not in PP-01.02 (informational)","5 one-day call-outs: 5² × 5 = 125 (Watch). One 5-day absence: 1² × 5 = 5 (Low).",/\bBradford( factor)?\b/i],
 ["absrate","Absence rate","(PTO + Leave + OFF + jury + call-outs + NCNS) ÷ scheduled person-days. Includes planned time.","Analytics (informational)","20 days away out of 200 scheduled person-days = 10%.",/\babsence rate\b/i],
 ["callrate","Call-out rate","(call-outs + NCNS) ÷ expected shifts.","Analytics (informational)","3 call-outs in 150 expected shifts = 2.0%.",/\bcall-out rate\b/i],
 ["lead","Lead time","PTO date minus the date of the earliest dated schedule version that already shows it (a lower bound). Short notice = under the set number of days (default 14).","PP-01.02.14 (request as far in advance as possible)","PTO on 2026-11-20 first seen on the 'Pharmacists 11.10.26' sheet = 10 days (short notice).",/\blead time\b/i],
 ["off","OFF","A schedule OFF day: not scheduled to work. Not an attendance event; counted in OFF-day analytics and the repeat-OFF flag.","Schedule code (not in PP-01.02)","OFF on three Fridays within 60 days = repeat OFF flag (defaults).",/\bOFF\b/],
 ["co","CO (call-out)","Schedule code for a call-out: an unplanned absence. 'CO?' is tentative. Shown as a suggestion to log an unscheduled absence; never scored automatically.","PP-01.02.04, .06","CO on Tuesday with nothing logged → Schedule suggestion 'Unscheduled absence'.",/\b(CO|call-outs?)\b/],
 ["leave","Leave","Extended, family or medical leave on the schedule. Never scored; shown only as aggregates on the dashboard. (Leave tags on events = documented emergencies, 0 points.)","PP-01.02.08; HR leave policies","A two-week Leave episode = 0 points and one extended-leave episode.",/\b(extended leave|leave tags?)\b/i],
 ["tentative","Tentative","A schedule entry ending in '?' (e.g. 'CO?', 'PTO?'): not yet confirmed. Shown with a ? and '(tentative)'.","Schedule convention","'PTO?' next Friday = tentative PTO; it still counts in the PRN lookahead.",/\btentative\b/i],
 ["patterns","Pattern flags","Informational flags: Mon/Fri absences, frequent tardies, pattern continuing at a warning level, repeat WFH, repeat OFF. Thresholds are set under Assumptions → Thresholds.","PP-01.02.12","3 unscheduled absences on Mondays/Fridays in the window = Mon/Fri flag.",/\bpattern flags?\b/i],
 ["wfh","WFH","A schedule comment saying the person worked from home. Pharmacy roles are not work-from-home jobs, so repeats are flagged (informational).","PP-01.02.03","WFH 3 times in 60 days = repeat WFH flag (defaults).",/\bWFH\b/],
 ["docnote","Doctor's note","Documentation for sick days; generally required after 3+ consecutive workday absences due to illness, and for leave-tagged events. Attaching a note clears the reminder.","PP-01.02.04, .08","Unscheduled Mon, Tue, Wed with no note = reminder; attach the note to Monday's event and it clears.",/\bdoctor's notes?\b/i],
 ["measurement","Measurement period","A rolling 12 months; the tracker counts each event for 12 months from its own date.","PP-01.02 Definitions: Measurement Period, .10","See Expiry.",/\bmeasurement period\b/i],
 ["holiday","Holiday","A US federal holiday (calculated by rule; observed Friday/Monday when it falls on a weekend) or a company holiday added under Setup → Company holidays. Shown with ★ on the heat calendar, Who's out, the schedule, reports and comment cards. Holidays never change points.","5 U.S.C. 6103 (federal); company calendar","July 4, 2026 is a Saturday, so Independence Day is observed Friday July 3, 2026 (★ on that day).",/\bholidays?\b/i],
 ["pto","PTO","Paid Time Off: accrued leave for vacation, personal time or illness, subject to manager approval. Whether it scores depends on scheduled vs unscheduled, not on pay.","PP-01.02 Definitions: Paid Time Off (PTO), .14–.17","Approved in advance = 0; sick call-in coded as PTO = unscheduled (1).",/\bPTO\b/]];
if(typeof module!=="undefined")Object.assign(module.exports,{TH_DEFAULTS,thGet,applyThresholds,bradfordBand,latestWarning,setupReadiness,backupDue,backupName,GLOSSARY,noteCovers,NOTE_TYPES,noteKind});

// ---- v5.3: schedule-name links (employees and managers), audit search and undo ----
// Link one schedule name to a person (kind "emp"|"mgr"), or unlink (target null). A name belongs to one person: linking moves it.
// Returns [{coll,id,before,after}] for the caller to audit-log; mutates data.
function setSchedLink(data,name,target,now){const n=norm(name),ch=[],touch=(coll,o,fn)=>{const b={...o,scheduleNames:schedNamesOf(o)};fn(o);o.scheduleName=o.scheduleNames[0]||"";o.updatedAt=now;ch.push({coll,id:o.id,before:b,after:{...o}})};
 for(const coll of["employees","managers"])for(const o of data[coll])if(!o.deleted&&schedNamesOf(o).some(x=>norm(x)===n)&&!(target&&target.coll===coll&&target.id===o.id))touch(coll,o,x=>x.scheduleNames=schedNamesOf(x).filter(y=>norm(y)!==n));
 if(target){const o=data[target.coll].find(x=>x.id===target.id);if(o&&!schedNamesOf(o).some(x=>norm(x)===n))touch(target.coll,o,x=>x.scheduleNames=[...schedNamesOf(x),String(name).trim()])}
 return ch}
function schedLinks(data){const out=[];for(const coll of["employees","managers"])for(const o of data[coll])if(!o.deleted)for(const nm of schedNamesOf(o))out.push({name:nm,coll,kind:coll==="managers"?"Manager":"Employee",id:o.id,person:o.name});return out.sort((a,b)=>a.name.localeCompare(b.name))}
const auditText=a=>[a.actorName,a.actorUser,a.action,a.entity,a.entityId,a.reason,a.reasonCode,a.reasonLabel,a.reasonText,a.appVersion,JSON.stringify(a.before||""),JSON.stringify(a.after||""),a.at].join(" ").toLowerCase();
const auditMatch=(a,q)=>!q||String(q).toLowerCase().split(/\s+/).filter(Boolean).every(t=>auditText(a).includes(t));
const AUDIT_COLL={event:"events",warning:"warnings",employee:"employees",manager:"managers",site:"sites",docnote:"docNotes",workday:"wdIgnore",holiday:"holidays",schedignore:"schedIgnore",sugdismiss:"sugDismiss"};
const NO_UNDO={photo:"Photo changes can't be undone here: upload or remove the photo again in the Photo queue.",comment:"Comment decisions keep their history: make a new decision on the Comments page instead.",decision:"Assumption decisions keep their history: confirm or change the assumption again.",backup:"Backups are files; nothing to undo.",data:"Imports and restores can't be undone here: restore a backup instead."};
const NOOP=/^(view|download)$/;
function undoInfo(data,a){if(a.action==="undo"&&!a.before&&!a.after)return{ok:false,why:"Nothing to undo."};
 if((data.audit||[]).some(x=>x.undoOf===a.id))return{ok:false,why:"Already undone.",done:true};
 if(NOOP.test(a.action))return{ok:false,why:"Viewing or downloading changes nothing."};if(NO_UNDO[a.entity])return{ok:false,why:NO_UNDO[a.entity]};
 const later=(data.audit||[]).filter(x=>x.id!==a.id&&x.entity===a.entity&&x.entityId===a.entityId&&x.at>a.at&&!NOOP.test(x.action));
 if(later.length){const l=later.sort((x,y)=>y.at.localeCompare(x.at))[0];return{ok:false,why:`A later change to the same record (${l.action}, ${ctTime(l.at)}) would be overwritten. Undo that one first.`}}
 if(a.entity==="settings"){if(/^th:/.test(a.entityId)&&a.before)return{ok:true};if(["prn","thresholds","autoSkip"].includes(a.entityId))return{ok:true};if(a.entityId==="scheduleFile")return{ok:false,why:"Select the schedule file again instead."};return{ok:false,why:"Not reversible."}}
 const coll=AUDIT_COLL[a.entity];if(!coll)return{ok:false,why:"This kind of entry isn't reversible."};
 if(!(data[coll]||[]).some(x=>x.id===a.entityId))return{ok:false,why:"The record no longer exists in this data file."};
 if(!a.before&&a.action!=="add"&&a.entity!=="workday"&&a.entity!=="docnote"&&a.entity!=="schedignore"&&a.entity!=="sugdismiss")return{ok:false,why:"No 'before' value was recorded."};return{ok:true}}
// Revert one audit entry. Returns {entity,entityId,before,after} for the undo log entry, or throws.
function applyUndo(data,a,now){const u=undoInfo(data,a);if(!u.ok)throw Error(u.why);
 if(a.entity==="settings"){const b=data.settings?JSON.parse(JSON.stringify(data.settings)):null;
  if(/^th:/.test(a.entityId)){const k=a.entityId.slice(3);data.settings={...(data.settings||{}),th:{...((data.settings||{}).th||{})}};if(a.before[k]==null)delete data.settings.th[k];else data.settings.th[k]=a.before[k];if(k==="prn.absorb")data.settings.prnAbsorb=a.before[k]}
  else data.settings={...(a.before||{})};data.settings.updatedAt=now;return{entity:"settings",entityId:a.entityId,before:b,after:data.settings}}
 const coll=AUDIT_COLL[a.entity],o=data[coll].find(x=>x.id===a.entityId),b={...o};
 if(a.entity==="workday"){o.ignored=a.before?!!a.before.ignored:false;o.updatedAt=now}
 else if(!a.before){o.deleted=true;o.updatedAt=now;o.undoneAdd=true}
 else{for(const k of Object.keys(o))if(!(k in a.before)&&!["id","b64","src"].includes(k))delete o[k];for(const[k,v]of Object.entries(a.before))if(v!==undefined)o[k]=v;
  if(b.deleted&&!a.before.deleted){delete o.deleted;o.restoredAt=now}if(a.entity==="employee"&&o.terminatedOn===undefined)o.terminatedOn="";o.updatedAt=now}
 return{entity:a.entity,entityId:a.entityId,before:b,after:{...o}}}
if(typeof module!=="undefined")Object.assign(module.exports,{schedNamesOf,setSchedLink,schedLinks,auditMatch,undoInfo,applyUndo,AUDIT_COLL});

// ---- v5.3: holidays. US federal holidays computed by rule (5 U.S.C. 6103), observed Fri/Mon when on a weekend; plus company holidays in data.holidays. ----
const _ymd=(y,m,d)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
const nthDow=(y,m,dow,n)=>{const f=new Date(Date.UTC(y,m-1,1)).getUTCDay();return _ymd(y,m,1+((dow-f+7)%7)+(n-1)*7)};
const lastDow=(y,m,dow)=>{const last=new Date(Date.UTC(y,m,0)),d=last.getUTCDate()-((last.getUTCDay()-dow+7)%7);return _ymd(y,m,d)};
const FED_HOLIDAYS=[["newyear","New Year's Day",y=>_ymd(y,1,1)],["mlk","Martin Luther King Jr. Day",y=>nthDow(y,1,1,3)],["presidents","Washington's Birthday (Presidents Day)",y=>nthDow(y,2,1,3)],["memorial","Memorial Day",y=>lastDow(y,5,1)],
 ["juneteenth","Juneteenth",y=>_ymd(y,6,19)],["independence","Independence Day",y=>_ymd(y,7,4)],["labor","Labor Day",y=>nthDow(y,9,1,1)],["columbus","Columbus Day",y=>nthDow(y,10,1,2)],["veterans","Veterans Day",y=>_ymd(y,11,11)],["thanksgiving","Thanksgiving Day",y=>nthDow(y,11,4,4)],["christmas","Christmas Day",y=>_ymd(y,12,25)]];
function observed(d){const w=new Date(d+"T00:00:00Z").getUTCDay();return w===6?addDays(d,-1):w===0?addDays(d,1):d}
function federalHolidays(y){return FED_HOLIDAYS.filter(([k])=>k!=="juneteenth"||y>=2021).map(([key,name,f])=>{const actual=f(y),date=observed(actual);return{id:`fed:${key}:${y}`,key,year:y,name:name+(date!==actual?" (observed)":""),date,actual,kind:"federal"}})}
// All holidays in [from,to]; federal ones switched off (data.holidays {id:"fed:key:year",off:true}) are excluded unless incl. siteId filters company holidays tied to one site.
function holidaysIn(data,from,to,opt){opt=opt||{};const H=(data.holidays||[]).filter(h=>!h.deleted),off=new Set(H.filter(h=>h.kind==="federal-off"&&h.off).map(h=>h.fedId)),out=[];
 for(let y=+from.slice(0,4)-1;y<=+to.slice(0,4)+1;y++)for(const h of federalHolidays(y))if(h.date>=from&&h.date<=to&&(opt.inclOff||!off.has(h.id)))out.push({...h,off:off.has(h.id)});
 for(const h of H)if(h.kind==="custom"&&h.date>=from&&h.date<=to&&(!opt.siteId||!h.siteId||h.siteId===opt.siteId))out.push({id:h.id,name:h.name,date:h.date,siteId:h.siteId||"",kind:"company"});
 return out.sort((a,b)=>a.date.localeCompare(b.date))}
function holidayMap(data,from,to,opt){const m={};for(const h of holidaysIn(data,from,to,opt))(m[h.date]||=[]).push(h);return m}
// Heat calendar model: weeks (Mon-Sun) with per-day {date,dom,count,people:[{name,label}],blank,holidays}. Blank = after today with nobody out, or no scheduled person-days that day.
function heatCalendar(rows,from,to,asOf,hol){const out={},sch={};for(const r of rows){if(AN_SCHED.includes(r.kind))sch[r.date]=1;if(AN_OUT.includes(r.kind))(out[r.date]||=[]).push({name:r.emp?r.emp.name:r.name,label:r.label||r.code||r.kind})}
 const months=[];for(let m=from.slice(0,7);m<=to.slice(0,7)&&months.length<15;m=addMonths(m+"-01",1).slice(0,7)){const first=m+"-01",dim=new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).getUTCDate(),weeks=[];let wk=null;
  for(let d=1;d<=dim;d++){const ds=_ymd(+m.slice(0,4),+m.slice(5,7),d),dw=(dowOf(ds)+6)%7;if(!wk||dw===0){wk={weekOf:addDays(ds,-dw),days:Array(7).fill(null)};weeks.push(wk)}
   const people=out[ds]||[],count=people.length;wk.days[dw]={date:ds,dom:d,count,people,holidays:(hol&&hol[ds])||[],blank:!count&&(ds>asOf||!sch[ds])}}
  months.push({month:m,weeks})}
 return months}
if(typeof module!=="undefined")Object.assign(module.exports,{federalHolidays,holidaysIn,holidayMap,observed,heatCalendar});

// ---- v5.5: ignoring schedule names that aren't people (section headers, "???" cells). data.schedIgnore: {id:"si:"+key,name,ignored:bool}; ignored:false overrides an auto-skip. ----
const SKIP_WORDS=["prn","manager","managers","mgr","pharmacist","pharmacists","pharmacy","technician","technicians","tech","techs","rph","cpht","staff","floater","floaters","float","total","totals","location","site","sites","schedule","open","closed","tbd","n/a","na","coverage"];
const siKey=n=>String(n||"").normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
// Why a name is auto-skipped, or "" if it looks like a person. Deliberately narrow: real names are never matched (see tests).
function autoSkipReason(name){const raw=String(name||"").normalize("NFKC").trim(),letters=raw.replace(/[^\p{L}]/gu,"");if(!letters)return"no letters (only emoji, punctuation or digits)";
 const k=raw.toLowerCase().replace(/[^\p{L}\p{N}\/ ]/gu," ").replace(/\s+/g," ").trim();if(SKIP_WORDS.includes(k))return"section word";
 if(/\smanagers?$/i.test(raw))return"ends in \u201cManager\u201d";if(/^(pharmacists?|technicians?)\b/i.test(raw)&&/[\d()]/.test(raw))return"section header";
 if(raw.includes("/")&&k.split(/[\/ ]+/).some(w=>SKIP_WORDS.includes(w)))return"contains \u201c/\u201d and a section word";return""}
// {ignored, auto, reason, rec}
function schedIgnoreOf(data,name){const rec=(data.schedIgnore||[]).find(x=>!x.deleted&&x.id==="si:"+siKey(name));if(rec)return{ignored:!!rec.ignored,auto:false,reason:rec.ignored?"ignored by hand":"",rec};
 const on=!data.settings||data.settings.autoSkip!==false,r=on?autoSkipReason(name):"";return{ignored:!!r,auto:!!r,reason:r,rec:null}}
// Set ignore state; returns {before,after,id}
function setSchedIgnore(data,name,ignored,now){data.schedIgnore=data.schedIgnore||[];const id="si:"+siKey(name);let o=data.schedIgnore.find(x=>x.id===id);const before=o&&!o.deleted?{...o}:null;
 if(!o){o={id,name:String(name)};data.schedIgnore.push(o)}delete o.deleted;o.name=String(name);o.ignored=!!ignored;o.updatedAt=now;return{id,before,after:{...o}}}
// All ignored names among `names` (+ stored ones), for the Setup list.
function ignoredNames(data,names){const seen=new Map();for(const n of[...(names||[]),...(data.schedIgnore||[]).filter(x=>!x.deleted).map(x=>x.name)]){const k=siKey(n);if(seen.has(k))continue;const s=schedIgnoreOf(data,n);if(s.ignored)seen.set(k,{name:n,...s})}return[...seen.values()]}
if(typeof module!=="undefined")Object.assign(module.exports,{SKIP_WORDS,autoSkipReason,schedIgnoreOf,setSchedIgnore,ignoredNames,siKey});
if(typeof module!=="undefined")Object.assign(module.exports,{sugKey,strHash,sameDayEvents});

// ---- v5.6: shared reason picker presets. Groups by action kind; "general" is offered for every action. ----
const REASON_PRESETS={
 general:["Entered in error","Duplicate entry","Initial setup / data migration","Correction after review","Wrong employee","Wrong date","Wrong event type","Wrong site","Policy clarification","Manager discretion","Employee provided documentation","Doctor's note received","FMLA/leave approved","PTO approved in advance","Schedule changed","Shift swap / coverage arranged","Holiday","Test entry","Cleanup","Per director request","HR guidance"],
 ignore:["Schedule header/section title","Not an employee","Not on infusion team","Former employee","Manager (not tracked)"],
 unignore:["Is an employee after all","Auto-skip was wrong","Ignored by mistake"],
 link:["Nickname","Name spelling variant","Linked to wrong person","New schedule name"],
 dismiss:["Already handled","Not an attendance event","Comment is informational only"],
 undo:["Undo mistaken change","Reverting test"],
 bulk:["Reviewed against schedule","Catch-up logging"],
 delete:["Entered in error","Duplicate entry","Test entry"],
 termination:["Resigned","Terminated","Transferred","Retired","Contract ended"],
 threshold:["Policy update","Per director request","Tuning after review"],
 edit:["Correction after review","Wrong date","Wrong event type"]};
const REASON_LABELS={general:"General",ignore:"Ignoring schedule names",unignore:"Un-ignoring",link:"Schedule-name links",dismiss:"Dismissing suggestions",undo:"Undo",bulk:"Bulk logging",delete:"Deleting",termination:"Termination",threshold:"Thresholds",edit:"Editing"};
const reasonCode=l=>String(l).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
// Action kind from the prompt title.
function reasonKind(title){const t=String(title||"").toLowerCase();return/\bbulk|log \d+ event/.test(t)?"bulk":/undo/.test(t)?"undo":/un-ignor/.test(t)?"unignore":/ignor/.test(t)?"ignore":/dismiss/.test(t)?"dismiss":/link/.test(t)?"link":/terminat|tracking .* again|leav/.test(t)?"termination":/threshold|setting/.test(t)?"threshold":/delet|remov/.test(t)?"delete":/edit/.test(t)?"edit":"general"}
// [{kind,label,items:[{code,label}]}], action-specific group first, then General (deduped), then Other.
function reasonGroups(kind){const g=[],seen=new Set();for(const k of[kind,"general"]){if(!REASON_PRESETS[k])continue;const items=REASON_PRESETS[k].filter(l=>!seen.has(l)).map(l=>(seen.add(l),{code:reasonCode(l),label:l}));if(items.length)g.push({kind:k,label:REASON_LABELS[k],items})}
 g.push({kind:"other",label:"Other",items:[{code:"other",label:"Other (describe)"}]});return g}
// Validate picker input -> {ok, code, label, text, reason} ; text required for Other or when no preset picked.
function reasonValue(code,label,text){text=String(text||"").trim();if(!code||code==="other"){if(!text)return{ok:false,why:"Pick a reason or describe it."};return{ok:true,code:"other",label:"Other",text,reason:text}}
 return{ok:true,code,label,text,reason:text?`${label}: ${text}`:label}}
if(typeof module!=="undefined")Object.assign(module.exports,{REASON_PRESETS,reasonKind,reasonGroups,reasonValue,reasonCode});

// ---- v5.8: policy references. POLICIES (verbatim text) comes from policies.js (generated); everything here is lazy so engine.js also loads alone. ----
// Context shown before a section in its popup (the section depends on it to be understood).
const POLICY_CTX={"PP-01.02.02":["PP-01.02.01"],"PP-01.02.05":["PP-def-tardy"],"PP-01.02.06":["PP-def-unscheduled-absence","PP-def-early-unscheduled-departure-from-work"],"PP-01.02.07":["PP-def-no-call-no-show"],
 "PP-01.02.08":["PP-01.02.06"],"PP-01.02.09":["PP-def-job-abandonment"],"PP-01.02.10":["PP-def-measurement-period"],"PP-01.02.11":["ORG-ca"],"PP-01.02.12":["PP-01.02.11"],"PP-01.02.14":["PP-def-paid-time-off-pto"],
 "PP-01.02.15":["PP-01.02.14"],"PP-01.02.16":["PP-def-paid-time-off-pto"],"PP-01.02.17":["PP-def-paid-time-off-pto"],"ORG-occ":["ORG-def-measurement-period"]};
// Decisions made for this tracker that change or interpret a policy section. a = ASSUMPTIONS key (live status comes from data.decisions).
const POLICY_DECISIONS=[
 {id:"pharmwins",text:"The pharmacy policy (PP-01.02) wins over the organization-wide policy where they differ (tardy threshold, the over-one-hour tardy rule).",by:"Policy text (PP-01.02.01)",refs:["PP-01.02.01","PP-01.02.05","ORG-def-tardy","ORG-occ"]},
 {id:"tardymin",text:"v5.7: tardy minutes are not recorded. A logged tardy is by definition past the threshold, so every logged tardy counts in the tardy series (0.5, 0.5, then 1 each). The >1 hour extended-tardy tier is not applied.",by:"Built-in default",refs:["PP-def-tardy","PP-01.02.05","ORG-def-tardy","ORG-occ"]},
 {id:"expiry",text:"Each event counts for 12 months from its own date, then drops off (not one series from the first occurrence).",by:"Tracker rule",refs:["PP-def-measurement-period","PP-01.02.10","ORG-def-measurement-period","ORG-occ"]},
 {id:"rounddown",text:"Warning levels use the total rounded down (3.5 occurrences = Verbal Warning).",by:"Tracker rule",refs:["PP-01.02.11","ORG-ca"]},
 {id:"earlyappr",text:"An early departure the manager approved scores 0; unapproved scores 1.",by:"Policy text",refs:["PP-def-early-unscheduled-departure-from-work","PP-01.02.06"]},
 {id:"leavetag",text:"Documented medical or family emergencies are logged with a leave tag: 0 points, and a doctor's note reminder until a note is on file.",by:"Tracker rule",refs:["PP-01.02.08","ORG-notice"]},
 {id:"ncnsfww",text:"A No Call/No Show scores 6 and flags a Final Written Warning; a second one in the window flags termination review.",by:"Policy text",refs:["PP-def-no-call-no-show","PP-01.02.07","ORG-def-no-call-no-show"]},
 {id:"abandon",text:"Job abandonment is flagged for HR as a voluntary resignation; it is not scored.",by:"Tracker rule",refs:["PP-def-job-abandonment","PP-01.02.09","ORG-def-job-abandonment"]},
 {id:"coverage",text:"Who's out flags a site when 2 or more pharmacists or 2 or more technicians are out the same day (default 2, configurable), including approved PTO.",by:"Tracker rule",refs:["PP-01.02.01","PP-01.02.02"]},
 {id:"docnote3",text:"Doctor's note reminder after 3 or more consecutive workday absences (configurable).",by:"Tracker rule",refs:["ORG-notice","PP-01.02.04","PP-01.02.08"]},
 {id:"mismatch",text:"Mismatch flag: the level from points is higher than the highest corrective action recorded in the last 12 months.",by:"Tracker rule",refs:["PP-01.02.11","PP-01.02.12","PP-01.02.13"]},
 {id:"ptolead",text:"PTO lead time is measured from the earliest dated schedule version that already shows the PTO (a lower bound).",by:"Tracker rule",refs:["PP-01.02.14","PP-01.02.15"]},
 {id:"suggest",text:"The schedule never creates events: suggestions only. A suggestion is resolved by any event for that employee and date, or dismissed with a reason.",by:"Built-in default",refs:["PP-01.02.06","PP-01.02.13"]},
 {a:"co",refs:["PP-def-unscheduled-absence","PP-def-no-call-no-show","PP-01.02.06","PP-01.02.07"]},{a:"off",refs:["PP-01.02.06","PP-01.02.01"]},{a:"tentative",refs:["PP-01.02.06"]},
 {a:"offat",refs:["PP-def-early-unscheduled-departure-from-work","PP-01.02.06"]},{a:"midshift",refs:["PP-def-early-unscheduled-departure-from-work","PP-01.02.06"]},{a:"cover",refs:["PP-def-early-unscheduled-departure-from-work"]},
 {a:"hoursWindow",refs:["PP-01.02.03","PP-01.02.05"]},{a:"wfh",refs:["PP-01.02.03"]},{a:"offrepeat",refs:["PP-01.02.12"]},{a:"versions",refs:["PP-01.02.06"]},{a:"history",refs:["PP-01.02.10"]},{a:"prn",refs:["PP-01.02.01"]}];
const polAll=()=>typeof POLICIES==="undefined"?[]:POLICIES.flatMap(p=>p.sections.map(s=>({...s,policy:p.id,policyTitle:p.title})));
const polById=id=>polAll().find(s=>s.id===id)||null;
// Section ids for a citation string: "PP-01.02.05", "PP-01.02.11–.13", "PP-01.02.06, .14–.15", "PP-01.02 Definitions", "PP-01.02 Definitions, .05", "PP-01.02", or an id (ORG-..., PP-def-...).
function polRefIds(ref){ref=String(ref||"").trim();if(/^(ORG-|PP-def-|PP-purpose)/.test(ref))return polById(ref)?[ref]:[];const out=[],num=n=>"PP-01.02."+String(n).padStart(2,"0");
 const m=ref.match(/^PP-01\.02(.*)$/);if(!m)return[];let rest=m[1];
 const def=rest.match(/^\s*Definitions(?::\s*([^,]+))?/i);if(def){const all=polAll().filter(s=>s.group==="Definitions"&&s.policy==="PP");const term=def[1]&&def[1].trim().toLowerCase();
  out.push(...(term?all.filter(s=>s.ref.toLowerCase().endsWith(term)):all).map(s=>s.id));rest=rest.slice(def[0].length)}
 for(const r of rest.matchAll(/\.(\d\d)(?:\s*[–-]\s*\.?(\d\d))?/g)){const a=+r[1],b=r[2]?+r[2]:a;for(let n=a;n<=b;n++)out.push(num(n))}
 if(!out.length&&!rest.trim())return polAll().filter(s=>s.policy==="PP"&&s.group!=="Definitions").map(s=>s.id);return[...new Set(out)].filter(polById)}
// Context ids for a set of section ids (not already included).
const polCtx=ids=>[...new Set(ids.flatMap(i=>POLICY_CTX[i]||[]))].filter(i=>!ids.includes(i));
// Decisions affecting these sections: [{id,text,by,a?}] (assumption texts filled from ASSUMPTIONS).
function polDecisions(ids){return POLICY_DECISIONS.filter(d=>d.refs.some(r=>ids.includes(r))).map(d=>{if(!d.a)return d;const A=ASSUMPTIONS.find(x=>x[0]===d.a);return A?{id:"a:"+d.a,a:d.a,text:A[1],by:A[2]?`${A[2].by}, ${A[2].date}`:"",refs:d.refs}:null}).filter(Boolean)}
if(typeof module!=="undefined")Object.assign(module.exports,{POLICY_CTX,POLICY_DECISIONS,polAll,polById,polRefIds,polCtx,polDecisions});
// v5.8: policy citation per event type and per threshold group (shown in the form, thresholds table and popups).
const TYPE_CITE={scheduled:"PP-01.02.06, .14–.15",unscheduled:"PP-01.02 Definitions: Unscheduled Absence, .06, .08",tardy:"PP-01.02 Definitions: Tardy, .05",early:"PP-01.02 Definitions: Early Unscheduled Departure from Work, .06",ncns:"PP-01.02 Definitions: No Call/No Show, .07",abandon:"PP-01.02 Definitions: Job Abandonment, .09"};
const TH_CITE={"Pattern flags":"PP-01.02.12","Alerts":"PP-01.02.10–.11","Coverage":"PP-01.02.01–.02","Doctor's notes":"PP-01.02.04, .08","PTO":"PP-01.02.14","Bradford factor":"","Backups":""};
if(typeof module!=="undefined")Object.assign(module.exports,{TYPE_CITE,TH_CITE});
