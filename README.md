# SafeHer — Complete Academic Prototype

SafeHer is a student project demonstrating a connectivity-aware safety companion concept using FastAPI, Leaflet, JavaScript and local JSON storage.

## Features implemented in this package

- 360-degree map view with well-lit, poorly-lit and unknown categories.
- Live browser GPS tracking while the page is open and permission is granted.
- GPS points saved to the server; offline points queued in browser local storage and synced when connectivity returns.
- Session-filtered movement history and clear-history control.
- Rule-based prolonged-stop prompt with adjustable threshold.
- Manual SOS and check-in alert records.
- Guardian contact storage with an explicit consent checkbox.
- Community lighting reports stored as unverified reports.
- Battery percentage display and a low-battery alert record where the browser supports the Battery Status API.
- Service-worker caching for the application shell.

## Important limitations — read before presenting or deploying

This is a **complete academic prototype**, not a production emergency service.

1. Sample road lighting features are illustrative and are not verified real-world lighting data. Unknown does not mean unsafe.
2. The remaining-route line is illustrative. No live routing engine or route-deviation detection is included.
3. Browser geolocation requires HTTPS (or localhost), permission, and an active browser context. It cannot guarantee background tracking when the app is closed, suspended, or the phone is powered off.
4. The low-battery API is not supported by every browser/device.
5. SOS, risk and low-battery alerts are recorded in the app's local JSON store only. No SMS, phone call, push notification, guardian delivery or emergency-service dispatch is configured.
6. Guardian details are stored in local JSON without production-grade authentication/encryption. Do not store real sensitive contact information on a public deployment.
7. JSON storage is suitable for a single-user demonstration, not concurrent production use. Use a database, authentication, access controls, HTTPS and audit logging before real-world deployment.
8. Offline map tiles are not guaranteed to be cached. The app shell and queued GPS points are cached; Leaflet and OpenStreetMap tiles need network unless separately provisioned and licensed.

## Run locally

Python 3.10+ recommended.

```bash
python -m venv .venv
```

Windows:
```bash
.venv\Scripts\activate
```

macOS/Linux:
```bash
source .venv/bin/activate
```

Install and run:
```bash
pip install -r requirements.txt
uvicorn app:app --reload
```

Open http://127.0.0.1:8000

For GPS on a phone, deploy with HTTPS. `localhost` is treated as a secure context by browsers, but a remote HTTP deployment is not.

## Data files

The app creates `data/reports.json`, `history.json`, `guardians.json` and `alerts.json` automatically. Keep `data/` private and exclude personal data from Git.

## Suggested demo test

1. Open the Overview and verify the health endpoint at `/api/health`.
2. Open the illumination map; confirm the three legend categories.
3. Start tracking and grant browser location permission.
4. Move a short distance and confirm points appear in Movement History.
5. Disable network briefly; points should queue locally. Re-enable network and use Sync offline points.
6. Submit a community report and confirm it appears as `unverified`.
7. Save a test guardian with consent, then delete it.
8. Record a test SOS and verify it is labelled `logged_only`, not delivered.
9. Test battery display on a supported browser/device.

## Before real-world use

A production build needs authenticated user accounts, encrypted storage, a trusted SMS/voice provider, verified guardian enrolment, robust background location using a native mobile app, verified lighting datasets, real routing, monitoring, abuse prevention, privacy/legal review and extensive field testing.
