// Bump the minor version for each feature release (5.1.0, 5.2.0, ...); patch for fixes.
const VERSION="5.10.0";
const fs=require("fs"),d=__dirname;
const BUILT=new Intl.DateTimeFormat("en-US",{year:"numeric",month:"2-digit",day:"2-digit",hour:"numeric",minute:"2-digit",hour12:true}).formatToParts(new Date()).reduce((o,x)=>(o[x.type]=x.value,o),{}),
 BUILD_TS=`${BUILT.year}-${BUILT.month}-${BUILT.day} ${BUILT.hour}:${BUILT.minute} ${BUILT.dayPeriod}`;let s=fs.readFileSync(d+"/src.html","utf8");
s=s.replace("/*ENGINE*/",()=>fs.readFileSync(d+"/policies.js","utf8")+"\n"+fs.readFileSync(d+"/engine.js","utf8")+"").replace('<script src="ui.js"></script>',()=>"<script>\nconst APP_VERSION="+JSON.stringify(VERSION)+",APP_BUILD="+JSON.stringify(BUILD_TS)+";\n"+fs.readFileSync(d+"/ui.js","utf8")+"</script>");
fs.writeFileSync(d+"/attendance-tracker.html",s);console.log("built v"+VERSION,BUILD_TS,s.length,"bytes");
