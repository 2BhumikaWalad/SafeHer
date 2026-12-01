# SafeHer Complete Student Prototype

## Run in VS Code on Windows
```cmd
python -m venv venv
venv\\Scripts\\activate.bat
pip install -r requirements.txt
uvicorn app:app --reload
```
Open http://127.0.0.1:8000

## Included screens
- Overview dashboard
- 360° surrounding illumination map
- Browser GPS tracking while the page is open
- Risk-monitor concept screen
- Session movement history
- Guardian setup interface
- Community lighting reports (saved to local JSON)

## Important limitations
This is a working student prototype, not a production safety system:
- Lighting road segments are illustrative sample data, not verified local streetlight measurements.
- The route overlay is illustrative, not turn-by-turn navigation or calculated route progress.
- Map tiles need internet; offline map caching is not implemented.
- GPS tracking works only while the browser page is open and permission is granted; it is not an Android background service.
- History is session-only and not encrypted/persisted.
- Risk detection/AI, SMS/calls, emergency-service integration, guardian live sharing and battery alerts are not implemented.
- Community reports are stored locally and marked unverified; they are not automatically added to the map.
- No production authentication, database, security review or privacy controls.

Do not rely on this prototype for personal safety or emergency response. Unknown lighting data does not mean a road is dark or unsafe.
