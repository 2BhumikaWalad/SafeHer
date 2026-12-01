from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional
from threading import Lock
import json

ROOT = Path(__file__).parent
DATA = ROOT / "data"
STATIC = ROOT / "static"
DATA.mkdir(exist_ok=True)
STATIC.mkdir(exist_ok=True)
LOCK = Lock()

app = FastAPI(title="SafeHer", version="2.0.0",
              description="Academic safety companion prototype. Not an emergency service.")

FILES = {
    "reports": "reports.json",
    "history": "history.json",
    "guardians": "guardians.json",
    "alerts": "alerts.json",
    "settings": "settings.json",
}

def now():
    return datetime.now(timezone.utc).isoformat()

def read_store(key):
    path = DATA / FILES[key]
    if not path.exists():
        path.write_text("[]" if key != "settings" else "{}", encoding="utf-8")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        raise HTTPException(500, f"Storage file {path.name} is unreadable")

def write_store(key, value):
    path = DATA / FILES[key]
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, indent=2), encoding="utf-8")
    temp.replace(path)

class LocationPoint(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    accuracy: float = Field(default=0, ge=0)
    speed: Optional[float] = None
    recorded_at: Optional[str] = None
    session_id: str = Field(min_length=1, max_length=80)

class CommunityReport(BaseModel):
    lighting: str
    note: str = Field(default="", max_length=500)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)

class Guardian(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=7, max_length=20)
    consent: bool

class AlertIn(BaseModel):
    alert_type: str
    message: str = Field(min_length=1, max_length=500)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    session_id: Optional[str] = Field(default=None, max_length=80)

# Clearly labelled illustrative sample data, not verified street-light information.
ROADS = {
 "type":"FeatureCollection",
 "features":[
  {"type":"Feature","properties":{"id":"demo-1","lighting":"well_lit","label":"Illustrative well-lit segment","source":"demo data — not verified","confidence":0.0},"geometry":{"type":"LineString","coordinates":[[77.590,12.973],[77.594,12.974],[77.598,12.973],[77.602,12.975]]}},
  {"type":"Feature","properties":{"id":"demo-2","lighting":"poorly_lit","label":"Illustrative poorly-lit segment","source":"demo data — not verified","confidence":0.0},"geometry":{"type":"LineString","coordinates":[[77.591,12.968],[77.595,12.969],[77.599,12.968],[77.603,12.970]]}},
  {"type":"Feature","properties":{"id":"demo-3","lighting":"unknown","label":"Lighting not verified","source":"no verified data","confidence":0.0},"geometry":{"type":"LineString","coordinates":[[77.587,12.970],[77.591,12.971],[77.595,12.970],[77.599,12.971]]}},
  {"type":"Feature","properties":{"id":"demo-4","lighting":"well_lit","label":"Illustrative well-lit segment","source":"demo data — not verified","confidence":0.0},"geometry":{"type":"LineString","coordinates":[[77.593,12.965],[77.596,12.967],[77.600,12.966],[77.604,12.967]]}},
  {"type":"Feature","properties":{"id":"demo-5","lighting":"poorly_lit","label":"Illustrative poorly-lit segment","source":"demo data — not verified","confidence":0.0},"geometry":{"type":"LineString","coordinates":[[77.585,12.975],[77.589,12.976],[77.593,12.975]]}}
 ]
}

@app.get("/api/health")
def health():
    return {"status":"ok","service":"SafeHer","version":"2.0.0","storage":"local JSON"}

@app.get("/api/roads")
def roads():
    return ROADS

@app.get("/api/reports")
def list_reports():
    return read_store("reports")

@app.post("/api/reports")
def add_report(report: CommunityReport):
    if report.lighting not in {"well_lit","poorly_lit","unknown"}:
        raise HTTPException(400, "Invalid lighting classification")
    with LOCK:
        items = read_store("reports")
        item = report.model_dump()
        item.update(id=f"report-{int(datetime.now().timestamp()*1000)}",
                    created_at=now(), status="unverified")
        items.append(item)
        write_store("reports", items)
    return {"saved":True,"report":item,"message":"Saved as unverified community information."}

@app.get("/api/history")
def list_history(session_id: Optional[str] = None, limit: int = 2000):
    items = read_store("history")
    if session_id:
        items = [p for p in items if p.get("session_id") == session_id]
    return items[-max(1,min(limit,5000)):]

@app.post("/api/history")
def add_history(point: LocationPoint):
    with LOCK:
        items = read_store("history")
        item = point.model_dump()
        item["recorded_at"] = item["recorded_at"] or now()
        items.append(item)
        items = items[-10000:]
        write_store("history", items)
    return {"saved":True,"total_points":len(items)}

@app.delete("/api/history")
def clear_history(session_id: Optional[str] = None):
    with LOCK:
        items = read_store("history")
        items = [p for p in items if session_id and p.get("session_id") != session_id] if session_id else []
        write_store("history", items)
    return {"cleared":True}

@app.get("/api/guardian")
def get_guardian():
    return read_store("guardians")

@app.post("/api/guardian")
def set_guardian(guardian: Guardian):
    if not guardian.consent:
        raise HTTPException(400, "Explicit consent is required to save a guardian contact.")
    with LOCK:
        item = guardian.model_dump()
        item["updated_at"] = now()
        write_store("guardians", [item])
    return {"saved":True,"guardian":{"name":item["name"],"phone":"••••"+item["phone"][-4:]}}

@app.delete("/api/guardian")
def delete_guardian():
    write_store("guardians", [])
    return {"deleted":True}

@app.get("/api/alerts")
def list_alerts():
    return read_store("alerts")

@app.post("/api/alerts")
def add_alert(alert: AlertIn):
    allowed = {"manual_sos","prolonged_stop","route_deviation","low_battery","check_in"}
    if alert.alert_type not in allowed:
        raise HTTPException(400, "Unsupported alert type")
    with LOCK:
        items = read_store("alerts")
        item = alert.model_dump()
        item.update(id=f"alert-{int(datetime.now().timestamp()*1000)}",
                    created_at=now(), delivery_status="logged_only")
        items.append(item)
        write_store("alerts", items)
    return {"saved":True,"alert":item,
            "message":"Alert logged locally only. No SMS, call or emergency service was contacted."}

@app.get("/")
def home():
    return FileResponse(STATIC / "index.html")

app.mount("/static", StaticFiles(directory=STATIC), name="static")
