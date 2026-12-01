from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from pathlib import Path
from datetime import datetime, timezone
import json

ROOT=Path(__file__).parent
DATA=ROOT/"data"; DATA.mkdir(exist_ok=True)
REPORTS=DATA/"reports.json"
app=FastAPI(title="SafeHer",version="1.0")
# Illustrative sample road data around central Bengaluru; NOT verified lighting data.
ROADS={"type":"FeatureCollection","features":[
{"type":"Feature","properties":{"id":"1","lighting":"well_lit","label":"Sample well-lit road","source":"demo","confidence":.9},"geometry":{"type":"LineString","coordinates":[[77.590,12.973],[77.594,12.974],[77.598,12.973],[77.602,12.975]]}},
{"type":"Feature","properties":{"id":"2","lighting":"poorly_lit","label":"Sample reported poorly lit road","source":"community demo","confidence":.65},"geometry":{"type":"LineString","coordinates":[[77.591,12.968],[77.595,12.969],[77.599,12.968],[77.603,12.970]]}},
{"type":"Feature","properties":{"id":"3","lighting":"unknown","label":"Lighting not verified","source":"no data","confidence":0},"geometry":{"type":"LineString","coordinates":[[77.587,12.970],[77.591,12.971],[77.595,12.970],[77.599,12.971]]}},
{"type":"Feature","properties":{"id":"4","lighting":"well_lit","label":"Sample well-lit road","source":"demo","confidence":.85},"geometry":{"type":"LineString","coordinates":[[77.593,12.965],[77.596,12.967],[77.600,12.966],[77.604,12.967]]}},
{"type":"Feature","properties":{"id":"5","lighting":"poorly_lit","label":"Sample reported poorly lit road","source":"community demo","confidence":.7},"geometry":{"type":"LineString","coordinates":[[77.585,12.975],[77.589,12.976],[77.593,12.975]]}},
{"type":"Feature","properties":{"id":"6","lighting":"unknown","label":"Lighting information unavailable","source":"no data","confidence":0},"geometry":{"type":"LineString","coordinates":[[77.582,12.968],[77.586,12.969],[77.590,12.968]]}}]}
class Report(BaseModel):
 lighting:str
 note:str=""
 lat:float
 lng:float
@app.get("/api/health")
def health(): return {"status":"ok"}
@app.get("/api/roads")
def roads(): return ROADS
@app.get("/api/reports")
def reports(): return json.loads(REPORTS.read_text()) if REPORTS.exists() else []
@app.post("/api/reports")
def add_report(r:Report):
 if r.lighting not in {"well_lit","poorly_lit","unknown"}: return {"accepted":False}
 items=reports(); item=r.model_dump()
 item.update(id=f"report-{len(items)+1}",created_at=datetime.now(timezone.utc).isoformat(),status="unverified")
 items.append(item); REPORTS.write_text(json.dumps(items,indent=2))
 return {"accepted":True,"message":"Saved as unverified community input.","report":item}
app.mount("/static",StaticFiles(directory=ROOT/"static"),name="static")
@app.get("/")
def home(): return FileResponse(ROOT/"static"/"index.html")
