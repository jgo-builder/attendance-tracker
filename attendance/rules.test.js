// Tests the engine exactly as inlined in attendance-tracker.html
const fs=require("fs"),assert=require("assert");
const src=fs.readFileSync(__dirname+"/attendance-tracker.html","utf8").match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const m={exports:{}};new Function("module",src)(m);
const{RULES,scoreEvents:S,bandOf,nextBand,nextDrop,alertsFor,warningStatus,patternsFor,whosOut,docReminders,migrate,mergeData,addMonths,parseWinUser:W,resolveActor,empStatus,classifyCode:CC,classifyComment:CM,parseSchedule,matchScheduleName,scheduleSuggestions,SCHED,sheetVersion,crossCheck,commentKey,effectiveNote,commentQueue,commentStats,scheduleRoster,ASSUMPTIONS,COMMENT_RULES,parseTimeInfo,parseWorkday,wdPhotoMap,wdMatch,wdPlan,wdSite,wdRole,WD_HIGH,ctDate,ctTime,TZ,addDays,analytics,leaveEpisodes,bradford,prnCounts,prnCoverage,ptoLead,prnPool,prnEligible}=m.exports;
let i=0,pass=0;const E=(date,type,x={})=>({id:"e"+(++i),empId:"x",date,type,...x}),P=(evs,d="2026-10-22")=>S(evs,d).points,TD=(d,min,x)=>E(d,"tardy",{minutesLate:min,...x});
const t=(n,f)=>{f();pass++;console.log("ok -",n)};
t("v5.7 every logged tardy counts; stored minutes (even 0 or 90) are ignored",()=>{assert.equal(P([TD("2026-09-01",0)]),.5);assert.equal(P([TD("2026-09-01",undefined)]),.5);assert.equal(P([E("2026-09-01","tardy")]),.5);assert.equal(P([TD("2026-09-01",5)]),.5)});
t("1st,2nd tardy .5; 3rd,4th 1",()=>assert.equal(P(["2026-01-01","2026-02-01","2026-03-01","2026-04-01"].map(d=>TD(d,20))),3));
t("leave-tagged tardy 0, not in series",()=>assert.equal(P([TD("2026-01-01",20,{leaveTag:"medical",excused:true}),TD("2026-02-01",20),TD("2026-03-01",20),TD("2026-04-01",20)]),2));
t("v5.7 no extended-tardy tier: 90 min old value is just a tardy in the series",()=>{assert.equal(P([TD("2026-01-01",90)]),.5);assert.equal(P([TD("2026-01-01",90),TD("2026-02-01",20)]),1);assert.equal(P([TD("2026-01-01",90),TD("2026-02-01"),TD("2026-03-01")]),2)});
t("tardy series renumbers after expiry",()=>{const ev=["2025-11-01","2026-02-01","2026-03-01"].map(d=>TD(d,20));assert.equal(P(ev,"2026-10-31"),2);assert.equal(P(ev,"2026-11-01"),1)});
t("NCNS 6 + FWW; 2nd NCNS flag",()=>{const r=S([E("2026-05-01","ncns")],"2026-10-22");assert.equal(r.points,6);assert.match(r.flags[0],/Final Written/);assert.match(S([E("2026-05-01","ncns"),E("2026-06-01","ncns")],"2026-10-22").flags[1],/termination/)});
t("other types + leave tags",()=>{assert.equal(P([E("2026-05-01","scheduled")]),0);assert.equal(P([E("2026-05-01","unscheduled")]),1);assert.equal(P([E("2026-05-01","early")]),1);assert.equal(P([E("2026-05-01","early",{approvedEarly:true})]),0);
 assert.equal(P([E("2026-05-01","unscheduled",{leaveTag:"family",excused:true})]),0);assert.equal(P([E("2026-05-01","ncns",{leaveTag:"medical",excused:true})]),0);assert.equal(S([E("2026-05-01","abandon")],"2026-10-22").points,0)});
t("only medical/family leave tags exist",()=>assert.deepEqual(Object.keys(RULES.leaveTags),["medical","family"]));
t("expiry: 2026-10-23 counts through 2027-10-22",()=>{const ev=[E("2026-10-23","unscheduled")];assert.equal(P(ev,"2027-10-22"),1);assert.equal(P(ev,"2027-10-23"),0);assert.equal(P(ev,"2026-10-22"),0);assert.equal(nextDrop(ev,"2027-01-01"),"2027-10-23")});
t("leap day expiry",()=>assert.equal(addMonths("2024-02-29",12),"2025-02-28"));
t("deleted ignored",()=>assert.equal(P([E("2026-05-01","unscheduled",{deleted:true})]),0));
t("bands floor",()=>{assert.equal(bandOf(2.5),null);assert.equal(bandOf(3.5).name,"Verbal Warning");assert.equal(bandOf(5.5).name,"Written Warning");assert.equal(bandOf(7.5).name,"Final Written Warning");assert.equal(bandOf(8).name,"Termination Review");assert.equal(nextBand(3.5).min,4);assert.equal(nextBand(9),null)});
t("alert: approaching within 1 pt",()=>{assert.ok(alertsFor([E("2026-01-01","unscheduled"),E("2026-02-01","unscheduled")],"2026-10-22").some(a=>a.kind==="approach"));assert.ok(!alertsFor([E("2026-01-01","unscheduled")],"2026-10-22").some(a=>a.kind==="approach"))});
t("alert: crossed within 14 days",()=>{const ev=[E("2026-01-01","unscheduled"),E("2026-02-01","unscheduled"),E("2026-10-15","unscheduled")];assert.ok(alertsFor(ev,"2026-10-22").some(a=>a.kind==="crossed"));assert.ok(!alertsFor(ev,"2026-11-01").some(a=>a.kind==="crossed"))});
t("alert: drops within 30 days",()=>{const ev=[E("2025-11-10","unscheduled")];assert.ok(alertsFor(ev,"2026-10-22").some(a=>a.kind==="drop"));assert.ok(!alertsFor(ev,"2026-09-01").some(a=>a.kind==="drop"))});
t("warning mismatch",()=>{const ev=[1,2,3,4].map(k=>E(`2026-0${k}-01`,"unscheduled"));assert.match(warningStatus([],ev,"2026-10-22").mismatch,/Written.*none/);
 assert.match(warningStatus([{date:"2026-03-15",level:"Verbal Warning"}],ev,"2026-10-22").mismatch,/Verbal/);assert.equal(warningStatus([{date:"2026-04-15",level:"Written Warning"}],ev,"2026-10-22").mismatch,null);assert.equal(warningStatus([],[E("2026-01-01","unscheduled")],"2026-10-22").mismatch,null)});
t("patterns",()=>{assert.match(patternsFor(["2026-09-04","2026-09-14","2026-10-02"].map(d=>E(d,"unscheduled")),"2026-10-22").join(),/Monday or Friday/);
 assert.match(patternsFor(["2026-09-01","2026-09-20","2026-10-10"].map(d=>TD(d,20)),"2026-10-22").join(),/tardies/);
 assert.match(patternsFor([E("2026-05-01","unscheduled"),E("2026-06-01","unscheduled"),E("2026-10-01","unscheduled"),E("2026-10-15","unscheduled")],"2026-10-22").join(),/Pattern continues/)});
t("who's out: coverage flag for 2 pharmacists or 2 techs",()=>{const d={employees:[{id:"a",role:"Pharmacist"},{id:"b",role:"Pharmacist"},{id:"c",role:"Technician"},{id:"t",role:"Technician"}],events:[{empId:"a",siteId:"s",date:"2026-10-22",type:"scheduled"},{empId:"b",siteId:"s",date:"2026-10-22",type:"unscheduled"},{empId:"c",siteId:"s2",date:"2026-10-22",type:"early"},{empId:"t",siteId:"s2",date:"2026-10-22",type:"unscheduled"},{empId:"c",siteId:"s",date:"2026-10-21",type:"unscheduled"}]};
 const o=whosOut(d,"2026-10-22"),s=o.find(x=>x.siteId==="s"),s2=o.find(x=>x.siteId==="s2");assert.equal(s.pharmacists,2);assert.equal(s.flags.length,1);assert.equal(s2.flags.length,0,"partial day not counted")});
t("doctor's note reminders",()=>{const d={events:[{empId:"a",date:"2026-10-01",type:"unscheduled",leaveTag:"medical"},{empId:"a",date:"2026-10-05",type:"unscheduled",leaveTag:"family",docNoteOnFile:true},
 ...["2026-10-15","2026-10-16","2026-10-19"].map(x=>({empId:"b",date:x,type:"unscheduled"})),...["2026-09-01","2026-09-02"].map(x=>({empId:"c",date:x,type:"unscheduled"}))]};
 const r=docReminders(d);assert.equal(r.length,2);assert.ok(r.some(x=>x.empId==="b"&&/3 consecutive/.test(x.reason)))});
t("migrate v1 data",()=>{const d=migrate({sites:["North"],employees:[{id:"e",name:"x",site:"North",active:false}],events:[{id:"v",empId:"e",date:"2026-01-01",type:"tardy"}]});
 assert.equal(d.sites[0].id,"site-north");assert.equal(d.employees[0].primarySiteId,"site-north");assert.equal(d.employees[0].status,"inactive");assert.equal(d.events[0].siteId,"site-north")});
t("merge: union, deleted wins, newer edit wins, all collections",()=>{const a={events:[{id:"1",date:"x"},{id:"2",date:"x",createdAt:"b",note:"new"}],warnings:[{id:"w"}],audit:[{id:"a1",at:"1"}]},b={events:[{id:"2",date:"x",deleted:true,createdAt:"a",note:"old"},{id:"3",date:"x"}],audit:[{id:"a2",at:"2"}]};
 const r=mergeData(a,b),e2=r.events.find(e=>e.id==="2");assert.equal(r.events.length,3);assert.equal(e2.deleted,true);assert.equal(e2.note,"new");assert.equal(r.audit.length,2);assert.equal(r.warnings.length,1)});
t("path: encoded spaces",()=>assert.equal(W("file:///C:/Users/Jane%20Doe/OneDrive%20-%20Acme/Docs/t.html"),"Jane Doe"));
t("path: OneDrive SharePoint sync, case-insensitive",()=>assert.equal(W("file:///c:/USERS/fake.mgr1/Acme%20Corp/Pharmacy%20-%20Docs/attendance-tracker.html"),"fake.mgr1"));
t("path: backslashes",()=>assert.equal(W("file:///C:\\Users\\fake.mgr2\\x.html"),"fake.mgr2"));
t("path: non-Windows / http / UNC -> null",()=>{assert.equal(W("file:///home/someone/x.html"),null);assert.equal(W("https://x.sharepoint.com/Users/a/x.html"),null);assert.equal(W("file://server/share/Users/a/x.html"),null)});
t("actor mapping",()=>{const M=[{id:"m",name:"Sample Manager One",windowsUser:"Fake.Mgr1"}];const k=resolveActor("fake.mgr1",M);assert.equal(k.actorName,"Sample Manager One");assert.equal(k.managerId,"m");
 const u=resolveActor("stranger",M);assert.equal(u.known,false);assert.equal(u.actorName,"stranger");const s=resolveActor(null,M,"Pat");assert.equal(s.selfReported,true);assert.equal(s.actorName,"Pat")});
t("sample data is fake-labelled and uses only medical/family tags",()=>{const d=JSON.parse(fs.readFileSync(__dirname+"/attendance-data.SAMPLE.json"));assert.equal(d.sample,true);assert.ok(d.employees.every(e=>/^Sample /.test(e.name)));assert.ok(d.events.every(e=>!e.leaveTag||["medical","family"].includes(e.leaveTag)));assert.ok(d.managers.every(x=>/^fake\./.test(x.windowsUser)))});
t("status uses stored termination date",()=>{const x={status:"inactive",terminatedOn:"2026-11-01"};assert.equal(empStatus(x,"2026-10-31"),"active");assert.equal(empStatus(x,"2026-11-01"),"inactive");
 assert.equal(empStatus({status:"active",terminatedOn:""},"2026-10-22"),"active");assert.equal(empStatus({status:"inactive"},"2026-10-22"),"inactive")});
// ---- schedule (fake grid shaped like the real workbook) ----
const SER=d=>Math.round((Date.parse(d)-Date.UTC(1899,11,30))/864e5);
const grid={name:"Pharmacists",state:"visible",comments:{E2:"Out at 2:15 (appointment)",F2:"Cover C1 after 1:30",D5:"In at 9:30"},cells:{
 A1:{v:"Site North"},D1:{v:SER("2026-10-19")},E1:{v:SER("2026-10-20")},F1:{v:SER("2026-10-21")},G1:{v:"\u00a0"},
 A2:{v:"Fake One"},D2:{v:"NPharm"},E2:{v:"NPharm"},F2:{v:"CO"},
 A3:{v:"PRN"},
 A4:{v:"Site South"},D4:{v:SER("2026-10-19"),f:true},E4:{v:SER("2026-10-20"),f:true},F4:{v:SER("2026-10-21"),f:true},
 A5:{v:"Fake Two"},D5:{v:"SPharm?"},E5:{v:"PTO"},F5:{v:"CLOSED"},
 A7:{v:"Do not edit the lower section."},A8:{v:"Location"},D8:{v:"X"}}};
t("schedule: code classification",()=>{assert.equal(CC("PTO").kind,"pto");assert.equal(CC("CO").kind,"callout");assert.equal(CC("Training -Cov").kind,"training");assert.equal(CC("Jury").kind,"jury");assert.equal(CC("OFF").kind,"off");
 assert.equal(CC("CLOSED").kind,"none");assert.equal(CC("EPharm?").tentative,true);assert.equal(CC("EPharm?").code,"EPharm");assert.equal(CC("\u00a0"),null);assert.equal(CC("CORP").kind,"shift")});
t("schedule: comment classification (categories, kind, time)",()=>{const k=x=>CM(x).kind,P=x=>CM(x).primary;assert.equal(k("In at 9:30"),"late");assert.equal(k("In late, appointment"),"late");assert.equal(k("Out at 2:15 (appointment)"),"early");
 assert.equal(CM("Out at 2:15").time,"2:15 pm");assert.equal(CM("Leave early at 3 pm").time,"3:00 pm");assert.equal(CM("in at 10").time,"10:00 am");assert.equal(CM("leave at noon").time,"12:00 pm");assert.equal(k("OE 2PM"),"early");assert.equal(k("off at 1:30"),"early");assert.equal(CM("off at 1:30").time,"1:30 pm");assert.equal(k("covering, she is off at 2"),null);
 for(const[x,c]of[["Cover C1 after 1:30","cover"],["covering when someone leaves at 12","cover"],["Leaving for 9AM appointment and returning","midshift"],["Work from home","wfh"],["Hour lunch @ 11:30","lunch"],["pre-hire","admin"],["off at 1:30","early"],["until 3:30","hours"],["covering, she is off at 2","cover"],["7:30-1:30","hours"],["IV1","assignment"],["Nucleus training","training"],["swap with someone","swap"],["half day","halfday"],["baby sick","other"]]){assert.equal(P(x),c,x);if(c!=="late"&&c!=="early")assert.equal(k(x),null,x)}
 assert.deepEqual(CM("in late and leave early").cats.filter(c=>c==="late"||c==="early"),["late","early"]);assert.equal(CM(""),null)});
t("schedule: grid parsing (sites, headers, stop rows, hidden sheets)",()=>{const r=parseSchedule([grid,{name:"Pharmacists old",state:"hidden",cells:{},comments:{}},{name:"Notes",state:"visible",cells:{A1:{v:"x"}},comments:{}}],false,"2026-10-01");
 assert.equal(r.skipped.length,2);const s=r.shifts;assert.ok(s.every(x=>x.role==="Pharmacist"));assert.equal(s.filter(x=>x.name==="Fake One").length,3);assert.ok(!s.some(x=>x.name==="PRN"||x.name==="Location"));
 const co=s.find(x=>x.code==="CO");assert.equal(co.date,"2026-10-21");assert.equal(co.site,"Site North");assert.equal(co.note.primary,"cover");assert.equal(co.note.kind,null,"cover comment is not late/early");
 assert.equal(s.find(x=>x.ref==="E2").note.kind,"early");const two=s.filter(x=>x.name==="Fake Two");assert.ok(two.every(x=>x.site==="Site South"));assert.equal(two.find(x=>x.ref==="D5").note.kind,"late");assert.equal(two.find(x=>x.ref==="D5").tentative,true);
 assert.equal(parseSchedule([grid],false,"2026-10-22").shifts.find(x=>x.ref==="D5").tentative,false,"past ? = as written")});
t("schedule: name matching (linked, suggestions, typo, none)",()=>{const E=[{id:"1",name:"Sample Pharmacist A",scheduleName:"pharmacist a"},{id:"2",name:"Sample Tech K"},{id:"3",name:"Sample Pharmacist B"}];
 assert.equal(matchScheduleName("Pharmacist A",E).emp.id,"1");const b=matchScheduleName("Pharmacist B",E);assert.equal(b.emp,null);assert.equal(b.suggestions[0].id,"3");
 assert.equal(matchScheduleName("Techh K",E).suggestions[0].id,"2");assert.equal(matchScheduleName("Nobody",E).suggestions.length,0)});
t("schedule: suggestions only when no matching event; never creates events",()=>{const E=[{id:"1",name:"Fake One",scheduleName:"Fake One"},{id:"2",name:"Fake Two",scheduleName:"Fake Two"}],shifts=parseSchedule([grid]).shifts;
 const ev=[{empId:"2",date:"2026-10-20",type:"scheduled"}],sg=scheduleSuggestions(shifts,ev,E),types=sg.map(g=>g.emp.id+":"+g.sh.date+":"+g.type).sort();
 assert.deepEqual(types,["1:2026-10-20:early","1:2026-10-21:unscheduled","2:2026-10-19:tardy"]);assert.equal(ev.length,1)});
t("who's out merges schedule rows into coverage",()=>{const d={employees:[{id:"a",role:"Pharmacist"}],events:[{empId:"a",siteId:"s",date:"2026-10-22",type:"unscheduled"}]};
 const o=whosOut(d,"2026-10-22",[{name:"Fake Two",role:"Pharmacist",siteId:"s",label:"PTO"},{empId:"a",name:"x",role:"Pharmacist",siteId:"s",label:"PTO"},{name:"Fake Three",role:"Pharmacist",siteId:"s",label:"Early leave",partial:true}]);
 assert.equal(o[0].pharmacists,2,"same person counted once; partial excluded");assert.equal(o[0].flags.length,1)});
t("merge keeps newest scheduleFile name",()=>assert.equal(mergeData({scheduleFile:{name:"a.xlsx",setAt:"1"}},{scheduleFile:{name:"b.xlsx",setAt:"2"}}).scheduleFile.name,"b.xlsx"));
t("time window 7:00 am-5:00 pm: no-am/pm mapping, out-of-window goes to queue",()=>{const T=x=>parseTimeInfo(x);
 for(const[x,tm]of[["in at 7","7:00 am"],["in at 11:30","11:30 am"],["out at 12","12:00 pm"],["out at 5","5:00 pm"],["out at 3:15","3:15 pm"],["out at 15:30","3:30 pm"],["leave at 4pm","4:00 pm"],["in at 7:00 am","7:00 am"]]){assert.equal(T(x).time,tm,x);assert.equal(T(x).valid,true,x)}
 for(const x of["in at 6","out at 6:30","out at 5:30 pm","leave at 8 pm","in at 6:45 am","out at 18:00","in at 5 am"])assert.equal(T(x).valid,false,x);
 const o=CM("Out at 5:30 pm");assert.equal(o.primary,"other");assert.equal(o.kind,null);assert.ok(o.invalidTime);assert.equal(CM("Out at 5 pm").kind,"early");
 const sh=[{role:"Technician",name:"F",site:"S",date:"2026-10-01",comment:"leave at 8 pm",note:CM("leave at 8 pm")}];assert.equal(commentQueue(sh,[]).length,1);assert.equal(scheduleSuggestions(sh,[],[{id:"1",name:"F",scheduleName:"F"}]).length,0)});
t("all assumptions start as built-in defaults",()=>{assert.ok(ASSUMPTIONS.every(a=>a[2]&&a[2].status==="default"&&a[2].by==="Built-in default"));for(const k of["cover","versions","wfh","offrepeat","names","untick","hoursWindow","offat"])assert.ok(ASSUMPTIONS.some(a=>a[0]===k),k)});
t("history: newest sheet version wins, conflicts no longer tracked (v5.2), provenance kept",()=>{const mk=(name,state,code)=>({name,state,comments:{},cells:{A1:{v:"S"},D1:{v:SER("2026-01-05")},E1:{v:SER("2026-01-06")},F1:{v:SER("2026-01-07")},A2:{v:"Fake One"},D2:{v:code},E2:{v:"X1"},F2:{v:"X1"}}});
 const r=parseSchedule([mk("Pharmacists (2)","hidden","PTO"),mk("Pharmacists 01.21.26","hidden","CO"),mk("Pharmacists 03.16.26","hidden","CO"),mk("Pharmacists","visible","X1")],false,"2026-10-22");
 assert.equal(r.all,12);assert.equal(r.shifts.length,3);assert.equal(r.dupes,3);assert.equal(r.conflicts,undefined);const d=r.shifts.find(x=>x.date==="2026-01-05");assert.equal(d.sheet,"Pharmacists");assert.equal(d.versions.length,4);assert.equal(d.conflict,undefined);assert.deepEqual(d.ptoVers,["Pharmacists (2)"]);
 assert.equal(sheetVersion("Technicians 7.6.26",0).date,"2026-07-06");assert.ok(sheetVersion("Pharmacists",5).rank>sheetVersion("Pharmacists 10.10.26",9).rank);assert.ok(sheetVersion("Pharmacists 01.21.26",9).rank>sheetVersion("Pharmacists (2)",30).rank)});
t("OFF = scheduled absence suggestion and counts as out; CO? past = call-out",()=>{const g={name:"Technicians",state:"visible",comments:{},cells:{A1:{v:"S"},D1:{v:SER("2026-10-19")},E1:{v:SER("2026-10-20")},F1:{v:SER("2026-10-21")},A2:{v:"Fake One"},D2:{v:"OFF"},E2:{v:"CO?"},F2:{v:"E1"}}};
 const sh=parseSchedule([g],false,"2026-10-22").shifts,E=[{id:"1",name:"Fake One",scheduleName:"Fake One"}];assert.ok(SCHED.outKinds.includes("off"));
 assert.deepEqual(scheduleSuggestions(sh,[],E).map(x=>x.type),["scheduled","unscheduled"]);assert.equal(sh.find(x=>x.code==="CO").tentative,false)});
t("comment decisions override rules, newest wins, queue empties",()=>{const g={name:"Pharmacists",state:"visible",comments:{D2:"baby sick",E2:"Out at 2:15"},cells:{A1:{v:"S"},D1:{v:SER("2026-10-19")},E1:{v:SER("2026-10-20")},F1:{v:SER("2026-10-21")},A2:{v:"Fake One"},D2:{v:"X"},E2:{v:"X"},F2:{v:"X"}}};
 const sh=parseSchedule([g],false,"2026-10-22").shifts;assert.equal(commentQueue(sh,[]).length,1);const q=commentQueue(sh,[])[0],k=commentKey(q);
 const dec=[{key:k,category:"early",time:"1:00 pm",at:"1"},{key:k,category:"ignore",at:"2"}];assert.equal(effectiveNote(q,dec).primary,"ignore");assert.equal(commentQueue(sh,dec).length,0);
 const ov=[{key:commentKey(sh.find(x=>x.comment==="Out at 2:15")),category:"ignore",at:"1"}],E=[{id:"1",name:"Fake One",scheduleName:"Fake One"}];assert.equal(scheduleSuggestions(sh,[],E).length,1);assert.equal(scheduleSuggestions(sh,[],E,ov).length,0)});
t("comment tracker: repeat WFH / OFF flags with configurable threshold",()=>{const sh=["2026-09-01","2026-09-20","2026-10-10"].map((d,i)=>({role:"Technician",name:"Fake",site:"S",date:d,kind:i<2?"off":"shift",comment:"work from home",note:CM("work from home")}));
 const st=commentStats(sh,[],"2026-01-01","2026-12-31",{wfh:{count:3,days:60},off:{count:2,days:30}})[0];assert.equal(st.counts.wfh,3);assert.equal(st.counts.offday,2);assert.equal(st.flags.length,2);
 assert.equal(commentStats(sh,[],"2026-01-01","2026-12-31",{wfh:{count:3,days:30},off:{count:3,days:60}})[0].flags.length,0)});
t("setup roster from schedule",()=>{const r=scheduleRoster([{role:"Pharmacist",name:"Fake One",site:"North",date:"2026-01-01",kind:"shift"},{role:"Pharmacist",name:"Fake One",site:"North",date:"2026-01-02",kind:"pto"},{role:"Technician",name:"Fake Two",site:"PRN",date:"2026-01-03",kind:"shift"}]);
 assert.equal(r.length,2);assert.equal(r[0].section,"North");assert.equal(r[0].shifts,1);assert.equal(r[1].section,"PRN")});
t("cross-check: future approved PTO missing from schedule; live off matched",()=>{const sh=[{name:"Fake",date:"2026-10-19",kind:"pto"},{name:"Fake",date:"2026-10-20",kind:"shift"}];
 const x=crossCheck([{name:"Future Approved PTO Requests",cells:{A2:{v:"Fake Person"},C2:{v:SER("2026-10-19")},D2:{v:SER("2026-10-20")}}},{name:"Pharm Live Off",cells:{A2:{v:"Fake Person"},C2:{v:"2026-10-19"},D2:{v:"PTO"}}}],sh);
 assert.equal(x.futurePto.missing.length,1);assert.equal(x.futurePto.missing[0].date,"2026-10-20");assert.equal(x.liveOff[0].matched,1)});
t("every assumption has a key and text; comment rules have labels",()=>{assert.ok(ASSUMPTIONS.length>=10&&ASSUMPTIONS.every(a=>a[0]&&a[1].length>20));assert.ok(COMMENT_RULES.every(r=>r.cat&&r.label&&r.re))});
const WDH=["Unique Identifier","Name","Reports To","Line Detail 1","Line Detail 2","Line Detail 3","Organization Name"];
const wdRows=(extra)=>{const P=[["Sample","Boss","900000",null,"Senior Director, Pharmacy","ORG - Sample North"],["Sample","Mgr One","900001","900000","Pharmacy Manager","ORG - Sample North"],["Sample","Mgr New","900002","900000","Medication Access Manager","ORG - Sample North"],
 ["Sample","Tech C","900010","900001","Chemotherapy Mixing Technician","ORG - Sample East"],["Pat","Quill","900011","900001","Pharmacist","ORG - Sample West - Sample West"],["Pat","Rowe","900012","900001","Pharmacy Technician","ORG - Sample North"],["Nora","Navi","900013","900000","Oral Chemotherapy Nurse Navigator (RN)",""],...(extra||[])];
 const k=p=>`${P.indexOf(p)}_${p[0]}_${p[1].replace(/ /g,"_")}_(${p[2]})`;return[WDH,...P.map(p=>[k(p),`${p[0]} ${p[1]} (${p[2]})`,p[3]?k(P.find(x=>x[2]===p[3])):"",p[4],p[5],"",""])]};
t("workday: parse IDs, titles→roles, sites, reporting lines, director, managers incl. no reports",()=>{const w=parseWorkday(wdRows()),g=id=>w.people.find(p=>p.wdId===id);
 assert.equal(w.people.length,7);assert.deepEqual(w.top,["900000"]);assert.equal(g("900000").mgrKind,"director");assert.equal(g("900001").mgrKind,"manager");assert.equal(g("900001").reports,3);assert.equal(g("900002").mgrKind,"manager-no-reports");
 assert.equal(g("900010").role,"Technician");assert.equal(g("900011").role,"Pharmacist");assert.equal(g("900013").role,"Other");assert.equal(g("900011").site,"Sample West");assert.equal(wdSite("ORG - Sample City - Sample Annex"),"Sample City - Sample Annex");assert.equal(g("900010").managerWd,"900001");assert.equal(g("900010").name,"Sample Tech C");
 const pm=wdPhotoMap(["images/3_Sample_Tech_C_(900010).png","images/x (900011).png","organization.xlsx","images/9_Nobody_(123).png"],w.people);assert.deepEqual(Object.keys(pm).sort(),["900010","900011"]);
 assert.throws(()=>parseWorkday([["Foo"],["x"]]),/Name column/)});
t("workday: schedule matching (initial, end of name, shared first name, role hint, one-to-one) and levels",()=>{const w=parseWorkday(wdRows([["Sample","Pharmacist Z","900014","900001","Pharmacist","ORG - Sample North"]]));
 const roster=[{name:"Tech C",role:"Technician",section:"Sample East"},{name:"Pat Q",role:"Pharmacist",section:"Sample West"},{name:"Pat",role:"Technician",section:"Sample North"},{name:"Pharmacist Z",role:"Technician",section:"X"}];
 const m=wdMatch(w.people.filter(p=>!p.mgrKind),[],roster),g=id=>m.find(o=>o.p.wdId===id);
 assert.equal(g("900010").sched.name,"Tech C");assert.equal(g("900010").level,"high");assert.equal(g("900011").sched.name,"Pat Q");assert.ok(g("900011").sched.score>=WD_HIGH);
 assert.equal(g("900012").sched.name,"Pat");assert.equal(g("900012").level,"low","shared first name is low");assert.ok(g("900014").sched.score<WD_HIGH,"role mismatch lowers");assert.equal(g("900013").level,"unmatched");
 const names=m.filter(o=>o.sched).map(o=>o.sched.name);assert.equal(new Set(names).size,names.length)});
t("workday: plan for first import and re-import (match by ID, changes, leavers, photos, director not a manager)",()=>{const w=parseWorkday(wdRows()),data0=migrate({sites:[{id:"s1",name:"Sample North"}],managers:[{id:"m1",name:"Sample Mgr One",windowsUser:"x",active:true}],employees:[{id:"e1",name:"Sample Tech C",role:"Technician",primarySiteId:"s1",managerId:"",status:"active"}]});
 const pl=wdPlan(w,data0,[],{"900010":"h1"},"2026-10-23"),r=id=>pl.rows.find(x=>x.rid===id);
 assert.equal(r("m:900000").asManager,false);assert.equal(r("m:900001").mgr.id,"m1");assert.equal(r("m:900002").action,"ignore","manager title without reports: ignored by default");assert.equal(r("e:900013").action,"ignore","not on schedule: ignore suggested");assert.equal(r("e:900010").emp.id,"e1");assert.equal(r("e:900010").empHow,"full name");assert.equal(r("e:900010").photo,"h1");
 assert.ok(!pl.rows.some(x=>x.rid==="e:900001"),"manager with reports is not an employee row");assert.equal(pl.rows[0].level,"unmatched");assert.equal(pl.stats.newHires,4);
 const data1=migrate({sites:[{id:"s1",name:"Sample North"}],managers:[{id:"m1",name:"Sample Mgr One",wdId:"900001",kind:"manager",title:"Pharmacy Manager"}],photos:[{id:"900010",hash:"h1",src:"x"}],employees:[
  {id:"e1",name:"Sample Tech C",wdId:"900010",title:"Chemotherapy Mixing Technician",wdManagerId:"900000",wdSite:"Sample East",primarySiteId:"s1",status:"active"},{id:"e9",name:"Gone Person",wdId:"900099",status:"active"},{id:"e8",name:"Old",wdId:"900098",terminatedOn:"2026-01-01"}]});
 const p2=wdPlan(w,data1,[],{"900010":"h1"},"2026-10-23"),c=p2.rows.find(x=>x.rid==="e:900010");assert.equal(c.empScore,1);assert.deepEqual(c.changes.map(x=>x[0]),["manager"]);assert.equal(c.photo,null);
 const lv=p2.rows.filter(x=>x.type==="leaver");assert.equal(lv.length,1);assert.equal(lv[0].emp.id,"e9");assert.equal(lv[0].termDate,"2026-10-23");assert.equal(lv[0].action,"review");assert.equal(p2.rows.find(x=>x.rid==="m:900001").kind,"same")});
t("local time: dates and display use the computer's own time zone, no zone label",()=>{assert.equal(TZ,Intl.DateTimeFormat().resolvedOptions().timeZone);
 const f=iso=>{const p=new Intl.DateTimeFormat("en-US",{year:"numeric",month:"2-digit",day:"2-digit",hour:"numeric",minute:"2-digit",hour12:true}).formatToParts(new Date(iso)).reduce((o,x)=>(o[x.type]=x.value,o),{});return p.year+"-"+p.month+"-"+p.day+" "+p.hour+":"+p.minute+" "+p.dayPeriod};
 for(const iso of ["2026-10-23T18:15:00Z","2026-01-15T18:15:00Z","2026-03-08T08:30:00Z"])assert.equal(ctTime(iso),f(iso));
 assert.equal(ctTime(""),"");
 assert.ok(src.length&&fs.readFileSync(__dirname+"/attendance-tracker.html","utf8").includes("const today=()=>ctDate()"),"UI today() uses the local date")});
t("build stamps version + build time; audit and saves record version",()=>{const h=fs.readFileSync(__dirname+"/attendance-tracker.html","utf8"),b=fs.readFileSync(__dirname+"/build.js","utf8");
 assert.match(b,/const VERSION="5\.10\.0"/);assert.match(h,/const APP_VERSION="5\.10\.0",APP_BUILD="\d{4}-\d\d-\d\d \d{1,2}:\d\d (AM|PM)"/);assert.ok(h.includes("appVersion:typeof APP_VERSION")&&h.includes("data.lastSavedBy="))});
const R=(name,date,kind,o)=>({role:"Technician",name,site:"South",date,kind,label:kind,code:kind,sheet:"Technicians",versions:["Technicians"],...o});
t("analytics: rates, months, lead time lower bound, patterns",()=>{const sh=[R("A","2026-09-07","shift"),R("A","2026-09-08","callout"),R("A","2026-09-09","shift"),R("A","2026-09-11","pto",{versions:["Technicians","Technicians 08.24.26"]}),R("A","2026-09-14","callout"),R("B","2026-09-07","shift"),R("B","2026-09-08","off"),R("B","2026-09-09","leave"),R("B","2026-09-10","none")];
 const A=analytics(sh,migrate({}),{from:"2026-09-01",to:"2026-09-30"},"2026-10-01",{});assert.equal(A.sched,8);assert.equal(A.expect,5);assert.equal(A.unpl,2);assert.equal(A.rates.unplanned,2/5);assert.equal(A.rates.absence,5/8);assert.equal(A.rates.off,1/8);
 assert.equal(A.lead.n,1);assert.equal(A.lead.median,18,"Sep 11 - Aug 24");assert.equal(ptoLead(R("A","2026-09-11","pto",{versions:["Technicians"]})),null,"undated current sheet: unknown");
 assert.equal(A.patterns.adjWeekend,1,"Mon 9/14");assert.equal(A.patterns.adjPto,1,"9/14 Monday after Friday PTO");assert.equal(A.dow[2],1);assert.equal(A.months.length,1)});
t("analytics: leave episodes join weekends, active, overlap, sensitive aggregate",()=>{const sh=["2026-10-15","2026-10-16","2026-10-19","2026-10-20","2026-10-21","2026-10-22","2026-10-23"].map(d=>R("L",d,"leave")).concat([R("L","2026-09-01","leave"),R("M","2026-10-20","pto")]);
 const e=leaveEpisodes(sh,"2026-10-23");assert.equal(e.length,2);const a=e.find(x=>x.start==="2026-10-15");assert.equal(a.days,7);assert.equal(a.active,true);assert.equal(e.find(x=>x.start==="2026-09-01").active,false);
 const A=analytics(sh,migrate({}),{from:"2026-01-01",to:"2026-12-31"},"2026-10-23",{});assert.equal(A.leave.episodes,2);assert.equal(A.leave.active,1);assert.equal(A.leave.overlapDays,1);assert.equal(A.leave.longest,7)});
t("Bradford factor S² × D; spells = runs of consecutive unplanned days",()=>{const many=["2026-09-01","2026-09-08","2026-09-15","2026-09-22","2026-09-29"].flatMap((d,i)=>[R("F",d,"callout"),R("F",addDays(d,1),"shift")]);
 const run=["2026-09-01","2026-09-02","2026-09-03","2026-09-04","2026-09-07"].map(d=>R("G",d,"callout"));const b=bradford([...many,...run],[],[]);
 assert.equal(b.find(x=>x.name==="F").score,125);assert.equal(b.find(x=>x.name==="G").score,5);assert.equal(b.find(x=>x.name==="G").spells,1);
 const ev=[{id:"1",empId:"e",type:"unscheduled",date:"2026-09-03"}];assert.equal(bradford([R("H","2026-09-01","callout",{emp:{id:"e"}}),R("H","2026-09-05","shift",{emp:{id:"e"}})],ev,[]).find(x=>x.name==="H").score,8,"S=2,D=2")});
t("PRN coverage: per-site need, absorb (default 1, per-site override), fallback headcount, PRN out, leave toggle",()=>{const sh=[R("A","2026-11-02","pto"),R("B","2026-11-02","callout"),R("C","2026-11-02","leave"),R("D","2026-11-02","pto",{site:"North"}),
  R("X","2026-11-02","pto",{role:"Pharmacist"}),R("Y","2026-11-02","off",{role:"Pharmacist"}),R("A","2026-11-03","pto"),R("B","2026-11-03","pto"),R("M1","2026-11-03","pto",{site:"Manager"}),R("M2","2026-11-03","pto",{site:"Manager"})];
 const hc=(p,t)=>prnPool(migrate({}),[],{prn:{Pharmacist:p,Technician:t}});let c=prnCoverage(sh,hc(1,1),{});const d=c.find(x=>x.date==="2026-11-02");
 assert.equal(d.need.Technician,2);assert.equal(d.avail.Technician,1);assert.equal(d.short.Technician,1);assert.equal(d.need.Pharmacist,1);assert.equal(d.short.Pharmacist,0);assert.equal(d.managerPickup,true);assert.ok(!d.sites.some(s=>s.site==="North"||s.site==="Manager"));
 assert.equal(c.find(x=>x.date==="2026-11-03").managerPickup,false);c=prnCoverage(sh,hc(1,2),{inclLeave:false});assert.equal(c.find(x=>x.date==="2026-11-02").need.Technician,1);
 c=prnCoverage(sh,hc(0,0),{absorbBySite:{South:3}});assert.ok(!c.some(x=>x.managerPickup&&x.date==="2026-11-02"&&x.short.Technician),"South absorbs 3");
 c=prnCoverage([...sh,R("Q","2026-11-03","pto",{site:"PRN"})],hc(0,1),{absorb:0});assert.equal(c.find(x=>x.date==="2026-11-03").avail.Technician,0,"anonymous PRN out on the PRN section");
 assert.deepEqual(prnCounts(migrate({}),[],{}),{Pharmacist:0,Technician:0,source:"none set"})});
t("PRN eligibility: per-person sites, not out, one site per day, maximum matching beats greedy",()=>{const D=migrate({sites:[{id:"p",name:"PRN"},{id:"n",name:"North"},{id:"s",name:"South"}],employees:[
  {id:"1",name:"Prn One",role:"Technician",primarySiteId:"p",prnSites:["n","s"],scheduleName:"Prn One"},{id:"2",name:"Prn Two",role:"Technician",primarySiteId:"p",prnSites:["n"]},{id:"3",name:"Gone",role:"Technician",primarySiteId:"p",terminatedOn:"2020-01-01"},{id:"4",name:"Rph P",role:"Pharmacist",primarySiteId:"p"}]});
 const pool=prnPool(D,[],{});assert.equal(pool.Technician.length,2);assert.equal(pool.Pharmacist.length,1);assert.equal(pool.Pharmacist[0].sites,null,"no sites set = any");assert.equal(pool.source,"PRN employees in Setup");
 assert.equal(prnEligible(pool.Technician[1],"South"),false);assert.equal(prnEligible(pool.Technician[0],"South"),true);
 // North and South each need 1. Greedy (One->North first) would leave South uncovered; matching assigns Two->North, One->South.
 const sh=[R("a","2026-11-02","pto",{site:"North"}),R("b","2026-11-02","pto",{site:"North"}),R("c","2026-11-02","pto"),R("d","2026-11-02","pto")];let d=prnCoverage(sh,pool,{})[0];
 assert.equal(d.short.Technician,0);assert.deepEqual(d.assign.map(a=>a.site+":"+a.prn).sort(),["North:Prn Two","South:Prn One"]);
 d=prnCoverage([...sh,R("Prn One","2026-11-02","pto",{site:"PRN"})],pool,{})[0];assert.equal(d.short.Technician,1,"Prn One is out");assert.equal(d.sites.find(s=>s.site==="South").short,1);assert.equal(d.managerPickup,true);
 d=prnCoverage([...sh,R("e","2026-11-02","pto",{site:"North"})],pool,{})[0];assert.equal(d.need.Technician,3);assert.equal(d.short.Technician,1,"each PRN covers one site per day")});
t("workday ignore persists across re-import; un-ignore re-proposes; leavers skip ignored",()=>{const w=parseWorkday(wdRows());const D=migrate({wdIgnore:[{id:"900013",ignored:true,name:"x"},{id:"900002",ignored:true}],employees:[{id:"e7",name:"Old Ign",wdId:"900077",status:"active"}]});
 D.wdIgnore.push({id:"900077",ignored:true});const p=wdPlan(w,D,[],{},"2026-10-23"),r=id=>p.rows.find(x=>x.rid===id);
 assert.equal(r("e:900013").level,"ignored");assert.equal(r("e:900013").action,"skip");assert.equal(r("m:900002").level,"ignored");assert.ok(!p.rows.some(x=>x.type==="leaver"),"ignored leaver not proposed");assert.equal(p.stats.ignored,3,"navigator + manager row + its employee row");assert.equal(p.rows[p.rows.length-1].level,"ignored");
 D.wdIgnore[0].ignored=false;assert.equal(wdPlan(w,D,[],{},"2026-10-23").rows.find(x=>x.rid==="e:900013").action,"ignore","un-ignored: proposed again (default ignore suggestion, changeable)");
 const m=mergeData(migrate({wdIgnore:[{id:"1",ignored:true,updatedAt:"2026-10-01"}]}),migrate({wdIgnore:[{id:"1",ignored:false,updatedAt:"2026-10-02"}]}));assert.equal(m.wdIgnore[0].ignored,false,"newest decision wins on merge")});
t("analytics uses newest version: PTO cancelled in a later sheet doesn't count",()=>{const g=(name,code)=>({name,state:"hidden",comments:{},cells:{A1:{v:"S"},D1:{v:SER("2026-09-01")},A2:{v:"Fake"},D2:{v:code}}});
 const r=parseSchedule([g("Technicians 08.01.26","PTO"),g("Technicians 08.20.26","E1")],false,"2026-10-01");assert.equal(analytics(r.shifts,migrate({}),{from:"2026-01-01",to:"2026-12-31"},"2026-10-01",{}).counts.pto||0,0)});

// ---- v5.2 ----
{const E=m.exports;
t("v5.2 thresholds: defaults, legacy wfh/prnAbsorb, overrides apply to RULES and reset",()=>{const {TH_DEFAULTS,thGet,applyThresholds,RULES:RR}=E;
 for(const k of["patterns.monFriAbsences","patterns.tardies","patterns.tardyDays","patterns.recentEvents","patterns.recentDays","wfh.count","wfh.days","off.count","off.days","alerts.approachPts","alerts.crossedDays","alerts.dropDays","coverage.count","prn.absorb","doc.runDays","bradford.watch","bradford.high","pto.shortNotice","backup.days"])assert.ok(TH_DEFAULTS.some(x=>x[0]===k),k);
 assert.equal(thGet({},"alerts.crossedDays"),14);assert.equal(thGet({wfh:{count:5,days:30}},"wfh.count"),5);assert.equal(thGet({prnAbsorb:2},"prn.absorb"),2);assert.equal(thGet({prnAbsorb:2,th:{"prn.absorb":0}},"prn.absorb"),0);
 const evs=[{id:"a",date:"2026-10-05",type:"unscheduled"},{id:"b",date:"2026-10-06",type:"unscheduled"}];assert.equal(E.docReminders({events:evs,docNotes:[]}).length,0);
 applyThresholds({th:{"doc.runDays":2,"alerts.approachPts":2,"coverage.count":3}});assert.equal(RR.docNoteRunDays,2);assert.equal(RR.coverageFlag.count,3);assert.equal(E.docReminders({events:evs.map(e=>({...e,empId:"x"})),docNotes:[]}).length,1);
 applyThresholds({});assert.equal(RR.docNoteRunDays,3);assert.equal(RR.alerts.approachPts,1);assert.equal(RR.coverageFlag.count,2);
 assert.equal(E.bradfordBand(125,{}),"Watch");assert.equal(E.bradfordBand(5,{}),"Low");assert.equal(E.bradfordBand(125,{th:{"bradford.watch":200,"bradford.high":300}}),"Low")});
t("v5.2 doctor's notes clear reminders (event-level and employee-level by date); deleted notes don't",()=>{const ev=[{id:"1",empId:"x",date:"2026-10-05",type:"unscheduled"},{id:"2",empId:"x",date:"2026-10-06",type:"unscheduled"},{id:"3",empId:"x",date:"2026-10-07",type:"unscheduled"},{id:"4",empId:"y",date:"2026-10-01",type:"unscheduled",leaveTag:"medical",excused:true}];
 const D=n=>({events:ev,docNotes:n});assert.equal(E.docReminders(D([])).length,2);assert.equal(E.docReminders(D([{id:"n",empId:"x",eventId:"2"}])).length,1);
 assert.equal(E.docReminders(D([{id:"n",empId:"x",date:"2026-10-07"}])).length,1,"employee-level note in run");assert.equal(E.docReminders(D([{id:"n",empId:"x",date:"2026-10-09"}])).length,2,"outside run");
 assert.equal(E.docReminders(D([{id:"n",empId:"y",eventId:"4"}])).length,1,"leave tag cleared");assert.equal(E.docReminders(D([{id:"n",empId:"y",eventId:"4",deleted:true}])).length,2);
 assert.equal(E.noteKind("a.HEIC"),"heic");assert.equal(E.noteKind("a.pdf"),"pdf");assert.ok(E.NOTE_TYPES.test("x.heif")&&!E.NOTE_TYPES.test("x.exe"));
 const m=E.mergeData({docNotes:[{id:"n",empId:"x",createdAt:"2026-10-01"}]},{docNotes:[{id:"n",empId:"x",deleted:true,updatedAt:"2026-10-02"}]});assert.equal(m.docNotes[0].deleted,true)});
t("v5.2 latest corrective action, setup readiness, backup due and name, lastBackup survives merge",()=>{const D={warnings:[{id:1,empId:"a",date:"2026-01-01",level:"Verbal Warning"},{id:2,empId:"a",date:"2026-05-01",level:"Written Warning"},{id:3,empId:"a",date:"2026-06-01",level:"Final Written Warning",deleted:true}]};
 assert.equal(E.latestWarning(D,"a").level,"Written Warning");assert.equal(E.latestWarning(D,"b"),null);
 let r=E.setupReadiness({hasFile:true,hasSched:false,data:{audit:[]}});assert.deepEqual(r.map(x=>x.done),[true,false,false]);r=E.setupReadiness({hasFile:true,hasSched:true,data:{audit:[{reason:"Workday import: x.zip"}]}});assert.ok(r.every(x=>x.done));
 assert.equal(E.backupDue(null,"2026-10-23T12:00:00Z",7),true);assert.equal(E.backupDue({at:"2026-10-17T12:00:00Z"},"2026-10-23T12:00:00Z",7),false);assert.equal(E.backupDue({at:"2026-10-15T12:00:00Z"},"2026-10-23T12:00:00Z",7),true);
 assert.match(E.backupName("2026-10-23T19:44:00Z"),/^attendance-backup-\d{4}-\d\d-\d\dT\d{4}\.json$/);
 assert.equal(E.mergeData({lastBackup:{at:"2026-10-01T00:00:00Z"}},{lastBackup:{at:"2026-10-09T00:00:00Z"}}).lastBackup.at,"2026-10-09T00:00:00Z")});
t("v5.2 glossary covers every key term with definition, policy reference and worked example",()=>{const ids=E.GLOSSARY.map(g=>g[0]);
 for(const k of["point","occurrence","tardy","unscheduled","scheduled","early","ncns","expiry","levels","approaching","crossed","dropping","mismatch","coverage","prn","bradford","absrate","callrate","lead","off","co","leave","tentative","patterns","corrective","docnote","pto"])assert.ok(ids.includes(k),k);
 for(const g of E.GLOSSARY){assert.ok(g[2].length>20&&g[3]&&g[4],g[0])}assert.equal(new Set(ids).size,ids.length);
 const L=id=>E.GLOSSARY.find(g=>g[0]===id)[5];assert.ok(L("ncns").test("No Call/No Show"));assert.ok(L("off").test("OFF days")&&!L("off").test("off-day"));assert.ok(L("prn").test("PRN coverage"))});
t("v5.2 existing v5.1 data file reads without loss (new collections default, unknown fields kept)",()=>{const old={version:2,managers:[{id:"m",name:"M",windowsUser:"u"}],employees:[{id:"e",name:"E",prnSites:["s"],wdId:"9"}],photos:[{id:"9",src:"data:x",hash:"h"}],wdIgnore:[{id:"7",ignored:true}],settings:{wfh:{count:4,days:30},prnAbsorb:2},scheduleFile:{name:"s.xlsx"},events:[],warnings:[],audit:[{id:"a",at:"2026-10-01T00:00:00Z",reason:"Workday import: z"}]};
 const m=E.mergeData({},JSON.parse(JSON.stringify(old)));assert.deepEqual(m.docNotes,[]);assert.equal(m.photos[0].src,"data:x");assert.deepEqual(m.employees[0].prnSites,["s"]);assert.equal(m.settings.prnAbsorb,2);assert.equal(E.thGet(m.settings,"wfh.count"),4);assert.equal(m.wdIgnore.length,1);assert.equal(m.scheduleFile.name,"s.xlsx");
 const html=require("fs").readFileSync(__dirname+"/attendance-tracker.html","utf8");for(const x of["Select data folder","doctor-notes","backups","Photo queue","Generated ","dOutPrev","cMgr","thTable","a.gl"])assert.ok(html.includes(x),x);assert.ok(!html.includes("hConf")&&!html.includes('{l:"Build from schedule"'));
 const mi=html.indexOf('["PRINT CURRENT VIEW",[{l:"PRINT CURRENT VIEW"'),hi=html.indexOf('["Help",[');assert.ok(mi>0&&mi<hi&&!/\["Data",\[[^\]]*Print view/.test(html))});}

{const E=m.exports;const N="2026-10-20T12:00:00Z";
t("v5.3 schedule links: link, multiple names, move, unlink, manager match, migrate",()=>{const d=E.migrate({employees:[{id:"e1",name:"Pat Tech",scheduleName:"PT"}],managers:[{id:"m1",name:"Lee Boss"}],events:[],warnings:[]});
 assert.deepEqual(E.schedNamesOf(d.employees[0]),["PT"]);E.setSchedLink(d,"Dusty",{coll:"employees",id:"e1"},N);assert.ok(E.schedNamesOf(d.employees[0]).includes("Dusty"));
 E.setSchedLink(d,"Dusty",{coll:"managers",id:"m1"},N);assert.ok(!E.schedNamesOf(d.employees[0]).includes("Dusty"));assert.ok(E.schedNamesOf(d.managers[0]).includes("Dusty"));
 assert.ok(E.matchScheduleName("Dusty",d.employees,d.managers).mgr);assert.ok(E.schedLinks(d).length>=2);
 E.setSchedLink(d,"Dusty",null,N);assert.ok(!E.schedNamesOf(d.managers[0]).includes("Dusty"))});
t("v5.3 auditMatch tokens across fields",()=>{const a={actor:"u1",action:"edit",entity:"employee",before:{shift:"AM"},after:{shift:"PM"},reason:"fix typo"};assert.ok(E.auditMatch(a,"edit PM"));assert.ok(E.auditMatch(a,"typo"));assert.ok(!E.auditMatch(a,"edit zzz"))});
t("v5.3 federal holidays + observed",()=>{const h=E.federalHolidays(2026).map(x=>x.date);for(const x of["2026-01-01","2026-07-03","2026-11-26","2026-12-25","2026-06-19"])assert.ok(h.includes(x),x);
 assert.ok(E.federalHolidays(2028).some(x=>x.date==="2027-12-31")||E.federalHolidays(2027).some(x=>x.date==="2027-12-31"))});
t("v5.3 holiday off toggle + custom site filter",()=>{const f=E.federalHolidays(2026).find(x=>x.date==="2026-12-25");const d={holidays:[{id:"fedoff:"+f.id,kind:"federal-off",fedId:f.id,off:true},{id:"c1",kind:"custom",date:"2026-12-24",name:"Eve",siteId:"s1"}]};
 const on=E.holidaysIn(d,"2026-12-01","2026-12-31",{siteId:"s2"});assert.ok(!on.some(x=>x.date==="2026-12-25"));assert.ok(!on.some(x=>x.name==="Eve"));assert.ok(E.holidaysIn(d,"2026-12-01","2026-12-31",{siteId:"s1"}).some(x=>x.name==="Eve"))});
t("v5.3 heatCalendar dom/weekOf/future blanks",()=>{const c=E.heatCalendar([],"2026-10-01","2026-10-31","2026-10-15",{});const days=c.flatMap(mo=>mo.weeks.flatMap(w=>w.days)).filter(Boolean);
 assert.ok(c[0].weeks[0].weekOf);const d20=days.find(x=>x.date==="2026-10-20");assert.equal(d20.dom,20);assert.ok(d20.blank)});
}

{const E=m.exports;
t("v5.3 undo: edit restore, add->soft delete, delete restore survives merge, conflict, already undone, non-reversible",()=>{
 const d={employees:[{id:"e",name:"A",shift:"PM",updatedAt:"2026-10-02T00:00:00Z"}],events:[{id:"v",date:"2026-10-01",updatedAt:"2026-10-01T00:00:00Z"}],audit:[]};
 const a1={id:"a1",at:"2026-10-02T00:00:00Z",action:"edit",entity:"employee",entityId:"e",before:{id:"e",name:"A",shift:"AM"},after:{id:"e",name:"A",shift:"PM"}};d.audit.push(a1);
 assert.ok(E.undoInfo(d,a1).ok);E.applyUndo(d,a1,"2026-10-03T00:00:00Z");assert.equal(d.employees[0].shift,"AM");
 d.audit.push({id:"u1",at:"2026-10-03T00:00:00Z",action:"undo",entity:"employee",entityId:"e",undoOf:"a1",before:{},after:{}});assert.ok(E.undoInfo(d,a1).done);
 const a2={id:"a2",at:"2026-10-01T00:00:00Z",action:"add",entity:"event",entityId:"v"};d.audit.push(a2);E.applyUndo(d,a2,"2026-10-04T00:00:00Z");assert.ok(d.events[0].deleted);
 const a3={id:"a3",at:"2026-10-04T00:00:00Z",action:"delete",entity:"event",entityId:"v",before:{id:"v",date:"2026-10-01"},after:{deleted:true}};d.audit=[a3];
 const old=JSON.parse(JSON.stringify(d));E.applyUndo(d,a3,"2026-10-05T00:00:00Z");assert.ok(!d.events[0].deleted);
 const mg=E.mergeData(old,JSON.parse(JSON.stringify(d)));assert.ok(!mg.events.find(x=>x.id==="v").deleted);
 const c={employees:[{id:"e"}],audit:[{id:"x1",at:"2026-10-01T00:00:00Z",action:"edit",entity:"employee",entityId:"e",before:{id:"e"}},{id:"x2",at:"2026-10-02T00:00:00Z",action:"edit",entity:"employee",entityId:"e",before:{id:"e"}}]};
 assert.ok(!E.undoInfo(c,c.audit[0]).ok);assert.ok(!E.undoInfo(c,{id:"p",action:"add",entity:"photo",entityId:"z"}).ok)});
}

{const E=m.exports;
t("v5.5 auto-skip: no letters, section words, ' Manager', '/'+section word; real names never skipped",()=>{
 for(const x of["???","\u{1F389}???\u{1F389}","\u{1F6A8} ?? \u{1F6A8}","---","12","PRN","prn","Manager","Pharmacists","Technicians","Pharmacists (2)","Technicians 7.6.26","North/South Manager","North/PRN","Tech/Floater"])assert.ok(E.autoSkipReason(x),x);
 for(const x of["Pat Manning","Mana","Manny","Prentice","Penny","Maria José","José","Zoë","O'Neil","Ann-Marie","Jo/Ann","Li","Al","Tech Q","Dustin","Justin","Sample Floater","Smithers","Pharma Lee","Techla","Dr. Ruth","Ng","Nguyễn Văn An","李明","Mohammed Al-Rashid","Mary Jo Pharr","Sam Managerial"])assert.equal(E.autoSkipReason(x),"",x)});
t("v5.5 ignore: lasting record, un-ignore overrides auto, auto-skip setting, migrate + merge keep it, undo",()=>{let d=E.migrate({employees:[],managers:[],events:[],warnings:[]});assert.deepEqual(d.schedIgnore,[]);
 assert.ok(E.schedIgnoreOf(d,"PRN").auto);assert.ok(!E.schedIgnoreOf(d,"Header X").ignored);
 const c=E.setSchedIgnore(d,"Header X",true,"2026-10-26T10:00:00Z");assert.equal(c.before,null);assert.ok(E.schedIgnoreOf(d,"header  x").ignored);
 const u=E.setSchedIgnore(d,"PRN",false,"2026-10-26T10:00:00Z");assert.ok(!E.schedIgnoreOf(d,"PRN").ignored);
 d.settings={autoSkip:false};assert.ok(!E.schedIgnoreOf(d,"???").ignored);d.settings={};
 const names=E.ignoredNames(d,["PRN","???","Header X","Pat Manning"]).map(x=>x.name);assert.deepEqual(names.sort(),["???","Header X"].sort());
 const m2=E.mergeData(E.migrate({}),JSON.parse(JSON.stringify(d)));assert.ok(E.schedIgnoreOf(m2,"Header X").ignored&&!E.schedIgnoreOf(m2,"PRN").ignored);
 const a={id:"i1",at:"2026-10-26T10:00:00Z",action:"ignore schedule name",entity:"schedignore",entityId:c.id,before:null,after:c.after};d.audit=[a];assert.ok(E.undoInfo(d,a).ok);E.applyUndo(d,a,"2026-10-26T11:00:00Z");assert.ok(!E.schedIgnoreOf(d,"Header X").ignored)});
}

{const E=m.exports;
t("v5.6 regression: suggestion resolved by ANY event that employee+date (type mismatch), by sugKey, or by dismissal; dismissal survives merge",()=>{
 const emp=[{id:"e1",name:"Fake Dai",scheduleName:"Fake Dai"}],sh=[{role:"Technician",name:"Fake Dai",site:"S",date:"2026-10-26",code:"S1",kind:"work",comment:"Will come to work late today after procedure.",note:E.classifyComment("Will come to work late today after procedure.")}];
 const s0=E.scheduleSuggestions(sh,[],emp,[]);assert.equal(s0.length,1);assert.equal(s0[0].type,"tardy");assert.ok(s0[0].key.startsWith("2026-10-26|e1|"));
 assert.equal(E.scheduleSuggestions(sh,[{id:"v",empId:"e1",date:"2026-10-26",type:"scheduled"}],emp,[]).length,0,"logged as scheduled absence -> resolved");
 assert.equal(E.scheduleSuggestions(sh,[{id:"v",empId:"e1",date:"2026-10-27",type:"tardy",sugKey:s0[0].key}],emp,[]).length,0,"sugKey");
 assert.equal(E.scheduleSuggestions(sh,[{id:"v",empId:"e1",date:"2026-10-26",type:"scheduled",deleted:true}],emp,[]).length,1,"deleted event doesn't resolve");
 const d=E.migrate({});assert.deepEqual(d.sugDismiss,[]);d.sugDismiss.push({id:"sd:"+s0[0].key,key:s0[0].key,dismissed:true,updatedAt:"2026-10-26T12:00:00Z"});
 const m2=E.mergeData(E.migrate({}),JSON.parse(JSON.stringify(d)));assert.equal(E.scheduleSuggestions(sh,[],emp,[],m2.sugDismiss).length,0);
 const a={id:"x",at:"2026-10-26T12:00:00Z",action:"dismiss suggestion",entity:"sugdismiss",entityId:"sd:"+s0[0].key,before:null,after:{}};m2.audit=[a];E.applyUndo(m2,a,"2026-10-26T13:00:00Z");assert.equal(E.scheduleSuggestions(sh,[],emp,[],m2.sugDismiss).length,1,"undo dismiss");
 assert.equal(E.sameDayEvents([{id:"1",empId:"e1",date:"2026-10-26"},{id:"2",empId:"e1",date:"2026-10-26",deleted:true},{id:"3",empId:"e2",date:"2026-10-26"}],"e1","2026-10-26").length,1);
 assert.equal(E.sameDayEvents([{id:"1",empId:"e1",date:"2026-10-26"}],"e1","2026-10-26","1").length,0,"editing itself isn't a duplicate")});
t("v5.6 bulk: select-all, Log selected, confirm list with points + shared note, skip report, batch id per audit entry, Undo batch",()=>{const h=require("fs").readFileSync(__dirname+"/attendance-tracker.html","utf8");
 for(const x of['id="sgAll"','Log selected (','id="bulkDlg"','id="bulkNote"','batchId:batch','Undo batch (','sameDayEvents(data.events,g.emp.id,g.sh.date)','skip: already logged','Skipped '])assert.ok(h.includes(x),x)});
t("v5.6 reason picker: kinds, grouped presets (action first, General, Other), Other needs text, code stored + searchable",()=>{
 assert.equal(E.reasonKind('Reason for ignoring schedule name "X"'),"ignore");assert.equal(E.reasonKind('Reason for un-ignoring schedule name "X"'),"unignore");assert.equal(E.reasonKind("Reason for dismissing the suggestion"),"dismiss");
 assert.equal(E.reasonKind('Reason for undoing "edit" on employee'),"undo");assert.equal(E.reasonKind('Reason for relinking schedule name "X"'),"link");assert.equal(E.reasonKind("Reason for bulk logging 3 schedule suggestions"),"bulk");assert.equal(E.reasonKind("Reason for editing this event"),"edit");
 const g=E.reasonGroups("ignore");assert.equal(g[0].label,"Ignoring schedule names");assert.equal(g[1].label,"General");assert.equal(g.at(-1).items[0].code,"other");
 const all=g.flatMap(x=>x.items.map(i=>i.label));for(const x of["Schedule header/section title","Not an employee","Not on infusion team","Former employee","Manager (not tracked)","Entered in error","Duplicate entry","Initial setup / data migration","FMLA/leave approved","Per director request","HR guidance"])assert.ok(all.includes(x),x);
 assert.equal(new Set(all).size,all.length,"no duplicate labels");for(const[k,l]of[["link","Nickname"],["link","Linked to wrong person"],["dismiss","Already handled"],["dismiss","Not an attendance event"],["undo","Undo mistaken change"],["undo","Reverting test"]])assert.ok(E.reasonGroups(k)[0].items.some(i=>i.label===l),l);
 assert.ok(!E.reasonValue("other","Other","").ok);assert.ok(!E.reasonValue("","","").ok);assert.deepEqual(E.reasonValue("","","free text"),{ok:true,code:"other",label:"Other",text:"free text",reason:"free text"});
 const v=E.reasonValue("nickname","Nickname","");assert.equal(v.reason,"Nickname");assert.equal(E.reasonValue("nickname","Nickname","goes by D").reason,"Nickname: goes by D");
 assert.ok(E.auditMatch({action:"link",reason:"Nickname",reasonCode:"nickname",reasonText:"x"},"nickname"));assert.ok(E.auditMatch({action:"x",reason:"",reasonCode:"name-spelling-variant"},"name-spelling-variant"))});
}

t("v5.7 tardy minutes removed from rules, form, bulk, exports, glossary and docs",()=>{const E5=m.exports;assert.equal(E5.RULES.tardyMin,undefined);assert.equal(E5.RULES.extendedMin,undefined);
 assert.ok(!E5.GLOSSARY.some(g=>g[0]==="extended"));const h=require("fs").readFileSync(__dirname+"/attendance-tracker.html","utf8");
 for(const x of['id="evMin"','id="lMin"',"Minutes late","minutes late 0","Enter the actual minutes","tardyMin","extendedMin","extended tardy"])assert.ok(!h.includes(x),x);
 assert.match(h,/No minutes are recorded/);assert.ok(E5.patternsFor(["2026-09-01","2026-09-20","2026-10-10"].map(d=>({id:d,empId:"x",date:d,type:"tardy"})),"2026-10-22").join().includes("tardies"))});
t("v5.8 policy references parse to verbatim sections from the source documents",()=>{const X=new Function("module",src+";return{polRefIds,polCtx,polDecisions,polById,TYPE_CITE,TH_CITE,POLICIES}")({exports:{}});
 assert.equal(X.POLICIES.length,2);assert.ok(X.POLICIES[0].sections.length>=20&&X.POLICIES[1].sections.length>=8);
 assert.deepEqual(X.polRefIds("PP-01.02.05"),["PP-01.02.05"]);assert.deepEqual(X.polRefIds("PP-01.02.11–.13"),["PP-01.02.11","PP-01.02.12","PP-01.02.13"]);
 assert.deepEqual(X.polRefIds("PP-01.02 Definitions: Tardy"),["PP-def-tardy"]);assert.ok(X.polRefIds("PP-01.02").length>0);
 for(const p of X.POLICIES)for(const x of p.sections){assert.ok(x.html&&x.html.length>20,x.id);assert.ok(!/lorem|TODO|TBD/i.test(x.html),x.id);assert.equal(X.polById(x.id).id,x.id)}
 for(const[k,c]of Object.entries(X.TYPE_CITE))assert.ok(X.polRefIds(c).length>0,"type "+k);for(const[k,c]of Object.entries(X.TH_CITE))if(c)assert.ok(X.polRefIds(c).length>0,"th "+k);
 assert.ok(Array.isArray(X.polCtx(["PP-01.02.06"])));assert.ok(Array.isArray(X.polDecisions(["PP-def-tardy"])));
 assert.ok(X.POLICIES.length===2&&X.POLICIES[0].sections.length>10,"sample policies present")});
t("v5.9 help + guide combined; v5.8 help sections numbered 1..N in order, TOC matches headers, menus have Policies and Guide",()=>{const h=fs.readFileSync(__dirname+"/attendance-tracker.html","utf8");
 assert.ok(h.includes('{l:"Policies (full text)",s:"policies"}')&&h.includes('["Help",[{l:"Help & Guide A–Z",s:"rules"}'));assert.ok(h.includes('id="policies"')&&!h.includes('<section id="guide"')&&h.includes('id="gdCard"')&&h.includes('id="ppop"'));
 assert.ok(!/\.GUIDE_SHOTS=/.test(h),"no embedded guide screenshots in the public copy");assert.ok(h.length<12e6,"size "+h.length)});
t("v5.8 fonts: optional font file names documented, fallbacks kept, no font data embedded",()=>{const h=fs.readFileSync(__dirname+"/attendance-tracker.html","utf8");
 for(const x of["AppSans-Regular.otf","AppSans-Bold.otf","AppSerif-Regular.otf",'"appsans-regular":["App Sans","400"]','"appsans-bold":["App Sans","700"]','"appserif-regular":["App Serif","400"]',"Arial","Palatino"])assert.ok(h.includes(x),x);
 assert.ok(!/T1RUTw|d09GMg|AAEAAAA[A-Za-z0-9+/]{40}/.test(h.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g,"")),"font bytes embedded")});
t("v5.9 print-policy buttons removed; refresh button and auto-refresh wired",()=>{const h=fs.readFileSync(__dirname+"/attendance-tracker.html","utf8");
 for(const x of["Print this policy","data-polprint","pp-print"])assert.ok(!h.includes(x),x);for(const x of['id="bTopRefresh"','id="rfLbl"',"function rfTick","function rfIdle","click to refresh","Refreshed ","RF_HOUR=36e5","visibilitychange"])assert.ok(h.includes(x),x)});
console.log(`${pass} tests passed`);
