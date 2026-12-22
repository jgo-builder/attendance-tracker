// Test-only: shift both the Node clock and the browser clock back to 10/27/2026, the week the sample schedule covers.
const OFF=Math.round((Date.now()-Date.UTC(2026,9,27,18))/864e5)*864e5,RD=Date;
class D extends RD{constructor(...a){if(a.length)super(...a);else super(RD.now()-OFF)}static now(){return RD.now()-OFF}}
global.Date=D;
const M=require("module"),ol=M._load;
M._load=function(r,...a){const m=ol.call(this,r,...a);if(r==="playwright-core"&&m.chromium&&!m.__patched){m.__patched=true;const nc=m.chromium.launch.bind(m.chromium);
 m.chromium.launch=async(...x)=>{const b=await nc(...x),nctx=b.newContext.bind(b);b.newContext=async(...y)=>{const c=await nctx(...y);await c.addInitScript(o=>{window.__CLOCK_OFF=o},OFF);return c};return b}}
 return m};
