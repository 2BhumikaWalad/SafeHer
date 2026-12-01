
const $ = id => document.getElementById(id);

const center = [12.9718, 77.5955];

let roads = null;
let mainMap = null;
let miniMap = null;
let trackMap = null;
let watch = null;
let points = [];
let marker = null;

// Risk detection variables
let lastMovementPosition = null;
let lastMovementTime = null;
let riskTriggered = false;
let riskCheckTimer = null;

const styles = {
  well_lit: {
    color: "#ffc34e",
    weight: 6
  },
  poorly_lit: {
    color: "#596170",
    weight: 6,
    dashArray: "5 4"
  },
  unknown: {
    color: "#8797ad",
    weight: 5,
    dashArray: "2 6"
  }
};

// MAP FUNCTIONS

function mapFor(id, zoom = 15) {
  const map = L.map(id).setView(center, zoom);

  L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 19,
      attribution: "© OpenStreetMap"
    }
  ).addTo(map);

  return map;
}

async function loadRoads() {
  try {
    const response = await fetch("/api/roads");
    roads = await response.json();

    const counts = {
      well_lit: 0,
      poorly_lit: 0,
      unknown: 0
    };

    roads.features.forEach(feature => {
      const type = feature.properties.lighting;
      if (counts[type] !== undefined) counts[type]++;
    });

    if ($("lit")) $("lit").textContent = counts.well_lit;
    if ($("dark")) $("dark").textContent = counts.poorly_lit;
    if ($("unknown")) $("unknown").textContent = counts.unknown;

    [mainMap, miniMap].filter(Boolean).forEach(map => {
      L.geoJSON(roads, {
        style: feature => styles[feature.properties.lighting],
        onEachFeature: (feature, layer) => {
          layer.bindPopup(
            `<b>${feature.properties.label}</b><br>
            Type: ${feature.properties.lighting}<br>
            Source: ${feature.properties.source}<br>
            Confidence: ${Math.round(feature.properties.confidence * 100)}%`
          );
        }
      }).addTo(map);
    });
  } catch (error) {
    console.error("Road loading failed:", error);
  }
}

function initMaps() {
  if (!miniMap && $("miniMap")) {
    miniMap = mapFor("miniMap", 14);

    if (roads) {
      L.geoJSON(roads, {
        style: feature => styles[feature.properties.lighting]
      }).addTo(miniMap);
    }
  }

  if (!mainMap && $("mainMap")) {
    mainMap = mapFor("mainMap");

    if (roads) {
      L.geoJSON(roads, {
        style: feature => styles[feature.properties.lighting],
        onEachFeature: (feature, layer) => {
          layer.bindPopup(
            `${feature.properties.label}<br>${feature.properties.lighting}`
          );
        }
      }).addTo(mainMap);
    }

    L.polyline(
      [[12.974, 77.590], [12.973, 77.592], [12.972, 77.593]],
      { color: "#56aaff", weight: 7 }
    ).addTo(mainMap).bindPopup("Travelled route · illustrative");

    L.polyline(
      [[12.972, 77.593], [12.971, 77.596], [12.970, 77.598]],
      { color: "#f15e78", weight: 7 }
    ).addTo(mainMap).bindPopup("Remaining route · illustrative");
  }
}

// PAGE NAVIGATION

function page(name) {
  document.querySelectorAll(".page").forEach(element => {
    element.classList.toggle("active", element.id === name);
  });

  document.querySelectorAll("nav button").forEach(button => {
    button.classList.toggle("active", button.dataset.page === name);
  });

  if (name === "map" || name === "home") {
    initMaps();

    setTimeout(() => {
      if (mainMap) mainMap.invalidateSize();
      if (miniMap) miniMap.invalidateSize();
    }, 100);
  }

  if (name === "tracking" && !trackMap && $("trackMap")) {
    trackMap = mapFor("trackMap", 14);
    setTimeout(() => trackMap.invalidateSize(), 100);
  }
}

document.querySelectorAll("nav button").forEach(button => {
  button.onclick = () => page(button.dataset.page);
});

document.querySelectorAll("[data-goto]").forEach(button => {
  button.onclick = () => page(button.dataset.goto);
});

loadRoads().then(initMaps);

// MOVEMENT HISTORY

function renderHistory() {
  if ($("count")) $("count").textContent = points.length;

  if (!$("rows")) return;

  $("rows").innerHTML = points.length
    ? points.slice().reverse().map(point => `
      <tr>
        <td>${point.time}</td>
        <td>${point.lat.toFixed(5)}</td>
        <td>${point.lng.toFixed(5)}</td>
        <td>${Math.round(point.acc)} m</td>
      </tr>
    `).join("")
    : '<tr><td colspan="4">No points recorded.</td></tr>';
}

// GPS LOCATION

if ($("locate")) {
  $("locate").onclick = () => {
    navigator.geolocation?.getCurrentPosition(
      position => {
        const location = [
          position.coords.latitude,
          position.coords.longitude
        ];

        if (marker && mainMap) {
          mainMap.removeLayer(marker);
        }

        if (mainMap) {
          marker = L.circleMarker(location, {
            radius: 9,
            color: "white",
            fillColor: "#56aaff",
            fillOpacity: 1
          }).addTo(mainMap);

          marker.bindPopup("Current location").openPopup();
          mainMap.setView(location, 16);
        }

        if ($("locstatus")) {
          $("locstatus").textContent = "Available";
        }
      },
      error => alert(error.message),
      { enableHighAccuracy: true }
    );
  };
}

// RISK DETECTION

function calculateDistance(lat1, lon1, lat2, lon2) {
  const earthRadius = 6371000;
  const toRadians = value => value * Math.PI / 180;

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
    Math.cos(toRadians(lat2)) *
    Math.sin(dLon / 2) ** 2;

  return earthRadius * 2 * Math.atan2(
    Math.sqrt(a),
    Math.sqrt(1 - a)
  );
}

function updateRiskStatus(message) {
  if ($("riskStatus")) {
    $("riskStatus").textContent = message;
  }
}

function checkProlongedStop(position) {
  const current = {
    lat: position.lat,
    lng: position.lng
  };

  const now = Date.now();

  if (!lastMovementPosition) {
    lastMovementPosition = current;
    lastMovementTime = now;
    updateRiskStatus("Monitoring your movement...");
    return;
  }

  const distance = calculateDistance(
    lastMovementPosition.lat,
    lastMovementPosition.lng,
    current.lat,
    current.lng
  );

  // Movement greater than 20 metres resets the stationary timer.
  if (distance > 20) {
    lastMovementPosition = current;
    lastMovementTime = now;
    riskTriggered = false;

    updateRiskStatus("Movement detected. Monitoring...");
  }

  updateStationaryDuration();
}

function updateStationaryDuration() {
  if (!lastMovementTime) return;

  const elapsedMinutes =
    (Date.now() - lastMovementTime) / 60000;

  const threshold = Math.max(
    1,
    Number($("stopThreshold")?.value) || 2
  );

  if ($("stopDuration")) {
    $("stopDuration").textContent =
      "Stationary duration: " +
      elapsedMinutes.toFixed(1) +
      " minutes";
  }

  if (elapsedMinutes >= threshold && !riskTriggered) {
    riskTriggered = true;

    updateRiskStatus(
      "⚠ Possible prolonged stop detected. Please check that you are safe."
    );
  }
}

if ($("resetRisk")) {
  $("resetRisk").onclick = () => {
    lastMovementPosition = null;
    lastMovementTime = null;
    riskTriggered = false;

    if ($("stopDuration")) {
      $("stopDuration").textContent =
        "Stationary duration: 0 minutes";
    }

    updateRiskStatus(
      "Warning reset. Waiting for the next GPS update..."
    );
  };
}

// TRACKING CONTROLS

if ($("start")) {
  $("start").onclick = () => {
    if (!navigator.geolocation) {
      alert("Geolocation unavailable");
      return;
    }

    if (watch !== null) return;

    if (!trackMap) {
      page("tracking");
    }

    watch = navigator.geolocation.watchPosition(
      position => {
        const point = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          acc: position.coords.accuracy,
          time: new Date().toLocaleTimeString()
        };

        points.push(point);

        checkProlongedStop(point);

        if ($("lat")) $("lat").textContent = point.lat.toFixed(5);
        if ($("lng")) $("lng").textContent = point.lng.toFixed(5);

        if ($("trackmsg")) {
          $("trackmsg").textContent = "Tracking is active";
        }

        if ($("trackstatus")) $("trackstatus").textContent = "On";
        if ($("locstatus")) $("locstatus").textContent = "Available";

        if (trackMap) {
          L.circleMarker([point.lat, point.lng], {
            radius: 6,
            color: "white",
            fillColor: "#56aaff",
            fillOpacity: 1
          }).addTo(trackMap);

          trackMap.setView([point.lat, point.lng], 16);
        }

        renderHistory();
      },
      error => {
        alert(error.message);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0
      }
    );

    $("start").disabled = true;
    if ($("stop")) $("stop").disabled = false;

    // Check elapsed time even between GPS updates.
    riskCheckTimer = setInterval(updateStationaryDuration, 5000);
  };
}

if ($("stop")) {
  $("stop").onclick = () => {
    if (watch !== null) {
      navigator.geolocation.clearWatch(watch);
    }

    watch = null;

    if (riskCheckTimer) {
      clearInterval(riskCheckTimer);
      riskCheckTimer = null;
    }

    if ($("start")) $("start").disabled = false;
    $("stop").disabled = true;

    if ($("trackstatus")) $("trackstatus").textContent = "Off";
    if ($("trackmsg")) $("trackmsg").textContent = "Tracking stopped";
  };
}

if ($("clear")) {
  $("clear").onclick = () => {
    points = [];
    renderHistory();
  };
}

// GUARDIAN SETUP

if ($("saveg")) {
  $("saveg").onclick = () => {
    if ($("gmsg")) {
      $("gmsg").textContent =
        "Saved only in this page session. No guardian message is sent.";
    }
  };
}

// COMMUNITY REPORTS

if ($("submit")) {
  $("submit").onclick = async () => {
    const lat = Number($("rlat").value);
    const lng = Number($("rlng").value);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      alert("Enter valid coordinates.");
      return;
    }

    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          lighting: $("rtype").value,
          note: $("note").value,
          lat,
          lng
        })
      });

      const result = await response.json();

      if ($("rmsg")) $("rmsg").textContent = result.message;

      loadReports();
    } catch (error) {
      alert("Could not submit report.");
      console.error(error);
    }
  };
}

async function loadReports() {
  try {
    const response = await fetch("/api/reports");
    const reports = await response.json();

    if (!$("reportlist")) return;

    $("reportlist").innerHTML = reports.length
      ? reports.slice().reverse().map(report => `
        <p>
          <b>${report.lighting}</b><br>
          <small>${report.lat}, ${report.lng} · ${report.status}</small><br>
          ${report.note}
        </p>
      `).join("")
      : "No reports yet.";
  } catch (error) {
    console.error("Could not load reports:", error);
  }
}

loadReports();

// NETWORK STATUS

function updateNetworkStatus() {
  const status = navigator.onLine ? "Online" : "Offline";

  if ($("net")) $("net").textContent = status;
  if ($("conn")) $("conn").textContent = status;
}

window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);

updateNetworkStatus();
renderHistory();
