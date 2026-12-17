const STORAGE_KEY = "treasure_hunt_state_v2";
const API_BASE = "/api";
let adminPin = "";
const TEAM_NAMES = [
  "Santa Will Get Back to You", "The Royndeers", "Project(ed) Winners", "Team Sampath", "Elf-Employed",
  "Provident Friends", "Jolly Good Fellows", "PLAD Royale", "Land Mafia", "Merry JyoMas",
  "Gratuity Grinches", "Deemed To Be", "Data Protection Claus", "The Wolves of Snow Street", "Frost & Furious",
  "Jingle Bell Rockers", "Sleigh what?!", "Shishimaru", "Merry Crisis Management"
];

const loginSection = document.getElementById("admin-login");
const dashboardSection = document.getElementById("admin-dashboard");
const pinInput = document.getElementById("admin-pin-input");

function readState() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { activeTeamId: null, teams: {}, teamNames: {} };
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatFinishTime(progress) {
  if (!progress.finishedAtISO) {
    return progress.finishedAt || "";
  }

  return new Date(progress.finishedAtISO).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function getTeamName(teamId, state) {
  if (state.teamNames?.[teamId]) return state.teamNames[teamId];
  const teamIndex = Number(teamId.replace("team-", "")) - 1;
  return TEAM_NAMES[teamIndex] || teamId;
}

function getTeamPasscode(teamId) {
  const teamIndex = Number(teamId.replace("team-", ""));
  return String(1000 + teamIndex * 37);
}

function renderAdmin() {
  const state = readState();
  const teamEntries = Object.entries(state.teams || {});

  const progressBody = document.getElementById("team-progress-body");
  progressBody.innerHTML = "";

  const allTeamIds = state.teamNames && Object.keys(state.teamNames).length > 0
    ? Object.keys(state.teamNames)
    : TEAM_NAMES.map((_, index) => `team-${String(index + 1).padStart(2, "0")}`);

  allTeamIds.forEach(teamId => {
    const progress = state.teams?.[teamId] || { maxStep: 0, solvedTimes: {}, finishedAt: null };
    const maxStep = Number(progress.maxStep) || 0;
    const total = 7;
    const row = document.createElement("tr");

    let statusClass = "status-not-started";
    let progressText = "Not started";
    if (progress.finishedAtISO || maxStep >= total) {
      statusClass = "status-finished";
      progressText = "Finished";
    } else if (maxStep > 0) {
      statusClass = "status-active";
      progressText = `${maxStep} of ${total} cleared`;
    }

    row.innerHTML = `
      <td>${getTeamName(teamId, state)}</td>
      <td><code>${getTeamPasscode(teamId)}</code></td>
      <td><span class="${statusClass}">${progressText}</span></td>
      <td>${progress.finishedAtISO || maxStep >= total ? formatFinishTime(progress) : "-"}</td>
    `;
    progressBody.appendChild(row);
  });

  const winners = teamEntries
    .filter(([, progress]) => progress.finishedAtISO || progress.finishedAt || (Number(progress.maxStep) || 0) >= 7)
    .sort(([, a], [, b]) => {
      const aKey = a.finishedAtISO || a.finishedAt || "";
      const bKey = b.finishedAtISO || b.finishedAt || "";
      return aKey.localeCompare(bKey);
    });

  const leaderboard = document.getElementById("leaderboard");
  leaderboard.innerHTML = "";

  if (winners.length === 0) {
    const item = document.createElement("li");
    item.innerHTML = `<span></span><span>No finishes yet</span><span></span>`;
    leaderboard.appendChild(item);
  } else {
    winners.forEach(([teamId, progress], index) => {
      const item = document.createElement("li");
      item.innerHTML = `
        <span class="leaderboard-rank">${index + 1}</span>
        <span>${getTeamName(teamId, state)}</span>
        <span class="leaderboard-time">${formatFinishTime(progress)}</span>
      `;
      leaderboard.appendChild(item);
    });
  }
}

async function fetchSharedAdminStatus() {
  const response = await fetch(`${API_BASE}/admin/status`, {
    headers: { "x-admin-pin": adminPin }
  });
  const text = await response.text();

  if (!response.ok) {
    let errorMessage = "Could not load shared admin status.";
    try { errorMessage = JSON.parse(text).error || errorMessage; } catch {}
    throw new Error(errorMessage);
  }

  if (!text) throw new Error("Shared admin status returned an empty response.");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Shared admin status returned invalid JSON.");
  }
}

function openDashboard() {
  loginSection.classList.add("hidden");
  dashboardSection.classList.remove("hidden");
  fetchSharedAdminStatus().then(shared => {
    if (shared.teams?.length) {
      const state = readState();
      shared.teams.forEach(team => {
        state.teams[team.id] = {
          maxStep: team.max_step,
          solvedTimes: team.solved_times || {},
          finishedAt: team.finished_at,
          finishedAtISO: team.finished_at
        };
      });
      state.teamNames = shared.teams.reduce((names, team) => {
        names[team.id] = team.name;
        return names;
      }, {});
      saveState(state);
    }
    renderAdmin();
  }).catch(() => renderAdmin());
}

document.getElementById("admin-login-btn").addEventListener("click", async () => {
  adminPin = pinInput.value.trim();
  document.getElementById("admin-login-error").textContent = "";

  try {
    await fetchSharedAdminStatus();
    pinInput.value = "";
    openDashboard();
  } catch (error) {
    document.getElementById("admin-login-error").textContent =
      error.message === "Unauthorized admin request." ? "Incorrect admin PIN." : error.message;
  }
});

pinInput.addEventListener("keydown", event => {
  if (event.key === "Enter") document.getElementById("admin-login-btn").click();
});

document.getElementById("refresh-admin-btn").addEventListener("click", () => {
  openDashboard();
});

document.getElementById("sync-data-btn").addEventListener("click", async () => {
  if (!confirm("Sync teams and clue data to Supabase?")) return;

  try {
    const response = await fetch("/.netlify/functions/bootstrap", {
      method: "POST",
      headers: { "x-admin-pin": adminPin, "Content-Type": "application/json" }
    });
    const responseText = await response.text();
    let result = {};

    if (responseText) {
      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error(`Server returned invalid JSON: ${responseText.slice(0, 200)}`);
      }
    }

    if (!response.ok) throw new Error(result.error || `Sync failed with HTTP ${response.status}.`);
    if (!result.bootstrapped) throw new Error("Sync completed without bootstrap confirmation.");

    alert(`Synced ${result.teamCount} teams and ${result.clueCount} clues.`);
    openDashboard();
  } catch (error) {
    alert(error.message);
  }
});

document.getElementById("reset-all-btn").addEventListener("click", async () => {
  if (!confirm("Reset progress for every team?")) return;

  try {
    await fetch(`${API_BASE}/admin/reset`, {
      method: "POST",
      headers: { "x-admin-pin": adminPin, "Content-Type": "application/json" }
    }).then(response => {
      if (!response.ok) throw new Error("Could not reset shared progress.");
    });
  } catch (error) {
    alert(error.message);
    return;
  }

  const freshState = {
    activeTeamId: null,
    teams: {},
    teamNames: readState().teamNames || {}
  };
  saveState(freshState);
  renderAdmin();
});

window.addEventListener("storage", event => {
  if (event.key === STORAGE_KEY && !dashboardSection.classList.contains("hidden")) {
    renderAdmin();
  }
});
