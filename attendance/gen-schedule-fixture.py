# Builds a FAKE schedule workbook with the same structure as the real one (no real names). Dates are relative to today.
import openpyxl,datetime,zipfile,shutil,os
from openpyxl.comments import Comment
from openpyxl.styles import PatternFill
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"schedule.SAMPLE.xlsx")
today=datetime.date.today();mon=today-datetime.timedelta(days=today.weekday()+7)
days=[mon+datetime.timedelta(days=i) for i in range(21) if (mon+datetime.timedelta(days=i)).weekday()<5]
grey=PatternFill("solid",fgColor="FFADADAD")
def grid(ws,blocks,codes):
    ws["A1"]=blocks[0][0];ws.merge_cells("A1:C1");col=4;cols={}
    for d in days:
        if d.weekday()==0 and col>4: ws.cell(1,col,"\u00a0");col+=1      # weekend separator column like the real file
        c=ws.cell(1,col,datetime.datetime(d.year,d.month,d.day));c.number_format="ddd m/d";c.fill=grey;cols[d]=col;col+=1
    r=2
    for i,(site,names) in enumerate(blocks):
        if i:
            ws.cell(r,1,site);ws.merge_cells(f"A{r}:C{r}")
            for d,c in cols.items(): ws.cell(r,c,f"={openpyxl.utils.get_column_letter(c)}1").fill=grey
            r+=1
        for n in names:
            ws.cell(r,1,n);ws.merge_cells(f"A{r}:C{r}")
            for d,c in cols.items(): ws.cell(r,c,codes(n,d))
            r+=1
    ws.cell(r+2,1,"Do not edit the lower section. It will automatically update to reflect the top section.")
    ws.cell(r+4,1,"Location");return cols
wb=openpyxl.Workbook();old=wb.active;old.title="Pharmacists 01.01.26";old.sheet_state="hidden";old["A1"]="Sample North";old["D1"]="old version"
T,Y=today,today-datetime.timedelta(days=3 if today.weekday()==0 else 1)   # Y = previous weekday
def pcode(n,d):
    if n=="Pharmacist B" and d==T:return "CO"
    if n=="Pharmacist F" and d==Y:return "PTO"
    if n=="Pharmacist J" and d==T+datetime.timedelta(days=1):return "NPharm?"
    return {"Pharmacist A":"NPharm","Pharmacist B":"SPharm","Pharmacist F":"EPharm","Pharmacist J":"NPharm","Sample Floater":"Training"}.get(n,"")
def tcode(n,d):
    if n=="Tech G" and d==T:return "PTO"
    if n=="Tech H" and d==Y:return "CO"
    if n=="Tech C" and d.weekday()==4:return "OFF"
    if n=="Tech D" and d==days[1]:return "CO?"
    F=days[-3]                                                    # future day: 3 South techs out -> PRN shortfall (lookahead alert)
    if d==F and n in("Tech E","Techh K"):return "PTO" if n=="Tech E" else "CO?"
    if n=="Tech H" and d in days[-5:-1]:return "Leave"             # 4-day leave episode (aggregate only)
    if n=="Tech PRN P" and d==F:return "PTO"                       # the only PRN tech is out that day too                  # tentative, now past -> treated as written
    return {"Tech C":"E1","Tech D":"N1","Tech E":"S1","Tech G":"N2","Tech H":"S2","Techh K":"S3","Tech Q":"CLOSED" if d.weekday()==4 else "E2","Tech PRN P":"P1"}.get(n,"")
HDR={"North/South Manager":"Manager","\U0001F389???\U0001F389":"\U0001F389","PRN":"PRN"}
_p,_t=pcode,tcode
pcode=lambda n,d:HDR.get(n) or _p(n,d)
tcode=lambda n,d:HDR.get(n) or _t(n,d)
ws=wb.create_sheet("Pharmacists");pc=grid(ws,[("Sample North",["Pharmacist A","Pharmacist J","North/South Manager"]),("PRN",["PRN","Sample Floater"]),("Sample South",["Pharmacist B"]),("Sample East",["Pharmacist F"])],pcode)
wt=wb.create_sheet("Technicians");tc=grid(wt,[("Sample North",["Tech D","Tech G"]),("Sample South",["Tech E","Tech H","Techh K"]),("Sample East",["Tech C","Tech Q","\U0001F389???\U0001F389"]),("PRN",["Tech PRN P"])],tcode)
def tcode_old(n,d):                                            # older hidden version: disagrees on one cell (conflict)
    if n=="Tech E" and d==Y:return "PTO"
    return tcode(n,d)
wo=wb.create_sheet("Technicians "+(today-datetime.timedelta(days=30)).strftime("%m.%d.%y"));wo.sheet_state="hidden"
grid(wo,[("Sample North",["Tech D","Tech G"]),("Sample South",["Tech E","Tech H","Techh K"]),("Sample East",["Tech C","Tech Q"])],tcode_old)
fp=wb.create_sheet("Future Approved PTO Requests");fp.append(["Employee Name","Location","Start Date of PTO","End Date of PTO","Added to Schedule?"])
fp.append(["Tech G Sample","Sample North",datetime.datetime.combine(T,datetime.time()),datetime.datetime.combine(T+datetime.timedelta(days=1),datetime.time()),"Yes"])
lo=wb.create_sheet("Tech Live Off");lo.append(["Employee","Site","Date","Off Type","Days"]);lo.append(["Tech G Sample","Sample North",datetime.datetime.combine(T,datetime.time()),"PTO",1])
L=openpyxl.utils.get_column_letter
wt[f"{L(tc[T])}2"].comment=Comment("Sample Mgr: Out at 2:15 (appointment)","Sample Mgr")   # Tech D early leave today (legacy comment)
wt[f"{L(tc[Y])}4"].comment=Comment("Sample Mgr: Cover C1 after 1:30","Sample Mgr")         # ignored: coverage note
ws[f"{L(pc[T])}2"].comment=Comment("[Threaded comment]\nYour version of Excel allows you to read this threaded comment...","tc")  # placeholder; real text in threaded part
for i,d in enumerate(days[:3]): wt[f"{L(tc[d])}5"].comment=Comment("Work from home","Sample Mgr")   # Tech E: 3 WFH in a week -> repeat-WFH flag
wt[f"{L(tc[days[2]])}3"].comment=Comment("Sample Mgr: car trouble, see notes","Sample Mgr")      # unmatched -> review queue
wb.save(OUT)
# add a threaded comment part for Pharmacist A today ("In at 9:30"), as Excel 365 does
tmp=OUT+".tmp";shutil.move(OUT,tmp);zin=zipfile.ZipFile(tmp);zout=zipfile.ZipFile(OUT,"w",zipfile.ZIP_DEFLATED)
sheet_idx=wb.sheetnames.index("Pharmacists")+1;relp=f"xl/worksheets/_rels/sheet{sheet_idx}.xml.rels"
for it in zin.infolist():
    b=zin.read(it.filename)
    if it.filename==relp: b=b.replace(b"</Relationships>",b'<Relationship Id="rIdTC1" Type="http://schemas.microsoft.com/office/2017/10/relationships/threadedComment" Target="../threadedComments/threadedComment1.xml"/></Relationships>')
    if it.filename=="[Content_Types].xml": b=b.replace(b"</Types>",b'<Override PartName="/xl/threadedComments/threadedComment1.xml" ContentType="application/vnd.ms-excel.threadedcomments+xml"/></Types>')
    zout.writestr(it,b)
zout.writestr("xl/threadedComments/threadedComment1.xml",f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><ThreadedComments xmlns="http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments"><threadedComment ref="{L(pc[T])}2" dT="2026-01-01T00:00:00" personId="{{00000000-0000-0000-0000-000000000001}}" id="{{00000000-0000-0000-0000-000000000002}}"><text>In at 9:30</text></threadedComment></ThreadedComments>')
zout.close();zin.close();os.remove(tmp)
assert relp in zipfile.ZipFile(OUT).namelist(),"comments rel missing"
openpyxl.load_workbook(OUT);print("fixture ok",OUT)
