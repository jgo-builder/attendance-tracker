# Builds FAKE Workday org-chart extract zips with the same structure as the real export (no real names or photos):
#   organization.xlsx (sheet "Org Chart": Unique Identifier | Name | Reports To | Line Detail 1 (title) | Line Detail 2 (location) | Line Detail 3 | Organization Name)
#   images/<idx>_<First>_<Last>_(<WorkdayID>).png   (file name = Unique Identifier + ".png"; people without a photo share one placeholder image)
# workday.SAMPLE.zip = first import; workday.SAMPLE-v2.zip = later re-import (leaver, new hire, title/manager change, new photo).
import openpyxl,zipfile,io,os
from PIL import Image,ImageDraw
D=os.path.dirname(os.path.abspath(__file__))
COL=[(130,36,51),(120,121,124),(0,141,150),(153,173,59),(87,8,95),(249,157,28)]
def png(text,i,size=(100,100),mode="RGB"):
    im=Image.new(mode,size,COL[i%len(COL)]+((255,) if mode=="RGBA" else ()));d=ImageDraw.Draw(im);d.ellipse([size[0]*.3,size[1]*.15,size[0]*.7,size[1]*.55],fill="white");d.text((4,size[1]-14),text,fill="white")
    b=io.BytesIO();im.save(b,"PNG");return b.getvalue()
PLACEHOLDER=png("",1,(100,100))
DIR="ORG - Sample Site North"
def people(v2=False):
    P=[("Sample","Director","100000",None,"Senior Director, Pharmacy",DIR),
       ("Sample","Manager One","100001","100000","Manager, Pharmacy Operations & Informatics",DIR),
       ("Sample","Manager Two","100002","100003","Pharmacy Manager","ORG - Sample Site South"),
       ("Sample","Manager Three","100003","100000","Senior Manager, Pharmacy Operations","ORG - Sample Site East"),
       ("Sample","Manager New","100004","100000","Medication Access Manager",DIR),            # manager title, no direct reports yet
       ("Sample","Pharmacist A","100010","100001","Ambulatory Oncology Pharmacist",DIR),
       ("Sample","Pharmacist B","100011","100001","Pharmacist","ORG - Sample Site South"),
       ("Sample","Tech C","100012","100001","Chemotherapy Mixing Technician, Lead" if v2 else "Chemotherapy Mixing Technician","ORG - Sample Site East"),
       ("Sample","Tech D","100013","100001","Chemotherapy Mixing Technician",DIR),
       ("Sample","Tech E","100014","100001","Procurement Pharmacy Technician","ORG - Sample Site South"),
       ("Sample","Pharmacist F","100015","100001","Retail Pharmacist","ORG - Sample Site East"),
       ("Sample","Tech G","100016","100001" if v2 else "100002","Specialty Pharmacy Technician",DIR),
       ("Sample","Tech H","100017","100002","Pharmacy Technician","ORG - Sample Site South"),
       ("Sample","Tech I","100018","100002","Chemotherapy Mixing Technician","ORG - Sample Site East"),
       ("Sample","Pharmacist J","100019","100002","Pharmacist in Charge",DIR),
       ("Sample","Tech K","100020","100002","Chemotherapy Mixing Technician","ORG - Sample Site South"),
       ("Sample","Tech Q","100021","100003","Chemotherapy Mixing Technician","ORG - Sample Site East"),
       ("Sample","Floater","100022","100003","Pharmacist","ORG - Sample Site West - Sample Site West"),
       ("Sample","Navigator N","100023","100000","Oral Chemotherapy Nurse Navigator (RN)",DIR),
       ("Sample","Vacant Row","100024","100001","","")]                                  # the real extract has one row with blank title/location
    if v2: P=[p for p in P if p[2]!="100014"]+[("Sample","Tech R","100025","100003","Pharmacy Technician","ORG - Sample Site East")]
    return P
NOPHOTO={"100000","100023","100024"}
def build(path,v2=False):
    P=people(v2);uid={p[2]:f"{i}_{p[0]}_{p[1].replace(' ','_')}_({p[2]})" for i,p in enumerate(P)}
    wb=openpyxl.Workbook();ws=wb.active;ws.title="Org Chart"
    ws.append(["Unique Identifier","Name","Reports To","Line Detail 1","Line Detail 2","Line Detail 3","Organization Name"])
    for p in P: ws.append([uid[p[2]],f"{p[0]} {p[1]} ({p[2]})",uid.get(p[3],"") if p[3] else "",p[4],p[5],"",""])
    b=io.BytesIO();wb.save(b)
    with zipfile.ZipFile(path,"w",zipfile.ZIP_DEFLATED) as z:
        z.writestr("organization.xlsx",b.getvalue())
        for i,p in enumerate(P):
            if p[2] in NOPHOTO: data=PLACEHOLDER
            else:
                size=[(100,100),(200,200),(56,100),(100,100)][i%4];mode="RGBA" if i%3==0 else "RGB"
                data=png(p[1]+(" v2" if v2 and p[2]=="100010" else ""),i+(3 if v2 and p[2]=="100010" else 0),size,mode)
            z.writestr(f"images/{uid[p[2]]}.png",data)
    print("fixture ok",path,len(P),"people")
build(os.path.join(D,"workday.SAMPLE.zip"));build(os.path.join(D,"workday.SAMPLE-v2.zip"),True)
