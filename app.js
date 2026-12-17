// Shared between browser and Netlify so both generate identical clue data and routes.
const { CLUES, SHARED_FINAL_CLUE, TEAM_NAMES, createTeams } = window.TREASURE_HUNT_DATA;
const TEAMS = createTeams();
const TEAM_LIST = Object.values(TEAMS).map(({ route, ...team }) => team);

// 3. PERSISTENT STATE (Saved per team so Sign Out never wipes progress)
const STORAGE_KEY = "treasure_hunt_state_v2";
const API_BASE = "/api";

async function apiRequest(action, options = {}) {
  const response = await fetch(`${API_BASE}/${action}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers }
  });
  const text = await response.text();
  let data = {};

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`API returned invalid JSON: ${text.slice(0, 200)}`);
    }
  }

  if (!response.ok) throw new Error(data.error || `API request failed with HTTP ${response.status}.`);
  return data;
}

let activeTeamPin = null;
let state = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {
  activeTeamId: null,
  teams: {}
};

if (!state.teamNames) {
  state.teamNames = Object.fromEntries(TEAM_LIST.map(team => [team.id, team.name]));
  saveState();
}

// Tracks which stage the player is currently inspecting (can be earlier than maxStep)
let viewingStep = 0;

function getTeamProgress(teamId) {
  if (!state.teams[teamId]) {
    state.teams[teamId] = {
      maxStep: 0,
      solvedTimes: {},
      finishedAt: null,
      finishedAtISO: null
    };
  } else {
    const progress = state.teams[teamId];
    progress.maxStep = Number.isInteger(progress.maxStep)
      ? Math.max(0, progress.maxStep)
      : 0;

    if (progress.maxStep === 0) {
      progress.solvedTimes = {};
      progress.finishedAt = null;
      progress.finishedAtISO = null;
    }
  }
  return state.teams[teamId];
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatTime(date = new Date()) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatFinishDate(dateValue) {
  if (!dateValue) return "";
  return new Date(dateValue).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function getFinishPosition(teamId) {
  const winners = Object.entries(state.teams)
    .filter(([, progress]) => progress.finishedAtISO)
    .sort(([, a], [, b]) => a.finishedAtISO.localeCompare(b.finishedAtISO));

  const position = winners.findIndex(([id]) => id === teamId);
  return position >= 0 ? position + 1 : winners.length + 1;
}

function ordinal(value) {
  const lastTwo = value % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${value}th`;
  if (value % 10 === 1) return `${value}st`;
  if (value % 10 === 2) return `${value}nd`;
  if (value % 10 === 3) return `${value}rd`;
  return `${value}th`;
}

function renderFinishLeaderboard() {
  const winners = Object.entries(state.teams)
    .filter(([, progress]) => progress.finishedAtISO)
    .sort(([, a], [, b]) => a.finishedAtISO.localeCompare(b.finishedAtISO));

  const list = document.getElementById("finish-leaderboard-list");
  list.innerHTML = "";

  if (winners.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No finishes yet";
    list.appendChild(item);
    return;
  }

  winners.forEach(([teamId, progress], index) => {
    const item = document.createElement("li");
    item.innerHTML = `
      <span class="leaderboard-rank">${index + 1}</span>
      <span>${TEAMS[teamId]?.name || teamId}</span>
      <span class="leaderboard-time">${formatFinishDate(progress.finishedAtISO)}</span>
    `;
    list.appendChild(item);
  });
}

// Normalize codes by ignoring case and whitespace.
function normalizeCode(text) {
  return String(text).replace(/\s+/g, "").toUpperCase();
}

// SHA-256 helper (requires https:// or http://localhost)
async function sha256(text) {
  const normalized = normalizeCode(text);
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

// Organizer console utilities
window.exportProductionClues = async () => {
  const out = {};
  for (const [id, c] of Object.entries(CLUES)) {
    out[id] = {
      title: c.title,
      body: c.body,
      codeHash: c.codeHash || await sha256(c.devCode)
    };
  }
  console.log(JSON.stringify(out, null, 2));
};

window.printAllRoutes = () => {
  console.table(
    Object.values(TEAMS).map(t => ({
      Team: t.name,
      PIN: t.pin,
      Route: t.route.join(" -> ")
    }))
  );
};

// 4. RENDERING
function showScreen(id) {
  ["screen-login", "screen-hunt", "screen-finish"].forEach(s => {
    document.getElementById(s).classList.toggle("hidden", s !== id);
  });
}

function renderPills(team, progress) {
  const container = document.getElementById("stage-pills");
  container.innerHTML = "";

  const visibleCount = progress.maxStep < team.route.length
    ? progress.maxStep + 1
    : team.route.length;

  team.route.slice(0, visibleCount).forEach((_, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill";

    const isSolved = idx < progress.maxStep;

    if (isSolved) {
      btn.classList.add("solved");
      btn.textContent = "✓";
      btn.title = `Clue ${idx + 1} (Completed)`;
    } else {
      btn.classList.add("current");
      btn.textContent = String(idx + 1);
      btn.title = `Clue ${idx + 1} (Current)`;
    }

    if (idx === viewingStep) {
      btn.classList.add("viewing");
    }

    btn.addEventListener("click", () => {
      viewingStep = idx;
      render();
    });

    container.appendChild(btn);
  });
}

function render() {
  if (!state.activeTeamId || !TEAMS[state.activeTeamId]) {
    showScreen("screen-login");
    return;
  }

  const team = TEAMS[state.activeTeamId];
  const progress = getTeamProgress(team.id);
  const total = team.route.length;
  const isFinished = progress.maxStep >= total;

  // Show finish screen if completed and not reviewing an earlier clue
  if (isFinished && viewingStep >= total) {
    const finishPosition = getFinishPosition(team.id);
    document.getElementById("finish-badge").textContent = team.name;
    document.getElementById("finish-position").textContent =
      `You finished ${ordinal(finishPosition)}!`;
    document.getElementById("finish-team").textContent =
      `${team.name} cleared all ${total} clues!`;
    document.getElementById("finish-time").textContent =
      progress.finishedAt ? `Completed at ${progress.finishedAt}` : "";

    document.getElementById("finish-leaderboard").classList.add("hidden");
    document.getElementById("finish-leaderboard-btn").textContent = "View Leaderboard";
    renderFinishLeaderboard();
    showScreen("screen-finish");
    return;
  }

  // Clamp viewingStep safely to unlocked stages
  if (viewingStep > progress.maxStep) {
    viewingStep = Math.min(progress.maxStep, total - 1);
  }

  const clueId = team.route[viewingStep];
  const clue = CLUES[clueId];
  const isViewingSolved = viewingStep < progress.maxStep;

  document.getElementById("team-badge").textContent = team.name;
  renderPills(team, progress);

  document.getElementById("progress-text").textContent = progress.maxStep === 0
    ? "Current clue"
    : isViewingSolved
      ? `Viewing completed clue · ${progress.maxStep} clue${progress.maxStep === 1 ? "" : "s"} cleared`
      : `${progress.maxStep} clue${progress.maxStep === 1 ? "" : "s"} cleared · Current clue`; 

  document.getElementById("clue-title").textContent = clue.title;
  document.getElementById("clue-body").textContent = clue.body;

  const solvedPanel = document.getElementById("solved-panel");
  const entryBox = document.getElementById("code-entry-box");

  if (isViewingSolved) {
    const solvedAt = progress.solvedTimes[viewingStep];
    document.getElementById("solved-banner").textContent = solvedAt
      ? `Stage ${viewingStep + 1} completed at ${solvedAt}.`
      : `Stage ${viewingStep + 1} completed.`;

    const backBtn = document.getElementById("back-to-active-btn");
    backBtn.textContent = isFinished
      ? "Back to Finish Screen"
      : "Jump to Current Clue";

    solvedPanel.classList.remove("hidden");
    entryBox.classList.add("hidden");
  } else {
    solvedPanel.classList.add("hidden");
    entryBox.classList.remove("hidden");
    document.getElementById("code-input").value = "";
    document.getElementById("code-feedback").textContent = "";
  }

  showScreen("screen-hunt");
}

// 5. EVENT HANDLERS
const teamSelect = document.getElementById("team-select");
TEAM_LIST.forEach(team => {
  const opt = document.createElement("option");
  opt.value = team.id;
  opt.textContent = team.name;
  teamSelect.appendChild(opt);
});

async function handleLogin() {
  state = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {
    activeTeamId: null,
    teams: {},
    teamNames: {}
  };

  const teamId = teamSelect.value;
  const pin = document.getElementById("pin-input").value.trim();
  const errorEl = document.getElementById("login-error");

  try {
    const result = await apiRequest("login", {
      method: "POST",
      body: JSON.stringify({ teamId, pin })
    });

    const team = TEAMS[teamId];
    team.route = result.team.route?.length ? result.team.route : team.route;

    state.activeTeamId = teamId;
    state.teams[teamId] = {
      maxStep: Number(result.progress?.maxStep) || 0,
      solvedTimes: result.progress?.solvedTimes || {},
      finishedAt: result.progress?.finishedAt ? formatTime(new Date(result.progress.finishedAt)) : null,
      finishedAtISO: result.progress?.finishedAt || null
    };
  } catch (error) {
    if (TEAMS[teamId].pin !== pin) {
      errorEl.textContent = "Incorrect team PIN.";
      return;
    }

    state.activeTeamId = teamId;
  }

  activeTeamPin = pin;
  errorEl.textContent = "";
  document.getElementById("pin-input").value = "";
  const progress = getTeamProgress(teamId);
  viewingStep = progress.maxStep;
  saveState();
  render();
}

async function handleSubmitCode() {
  const team = TEAMS[state.activeTeamId];
  const progress = getTeamProgress(team.id);
  const entered = document.getElementById("code-input").value;
  const feedback = document.getElementById("code-feedback");

  try {
    const result = await apiRequest("submit", {
      method: "POST",
      body: JSON.stringify({ teamId: team.id, pin: activeTeamPin, code: entered })
    });

    progress.maxStep = result.maxStep ?? (progress.maxStep + 1);
    progress.solvedTimes[progress.maxStep - 1] = formatTime();

    if (result.finished) {
      progress.finishedAt = formatTime(new Date(result.finishedAt));
      progress.finishedAtISO = result.finishedAt;
    }

    viewingStep = progress.maxStep;
    saveState();
    render();
  } catch (error) {
    const clue = CLUES[team.route[progress.maxStep]];
    let isMatch = false;

    if (clue && window.crypto && window.crypto.subtle) {
      const expectedHash = clue.codeHash || await sha256(clue.devCode);
      const enteredHash = await sha256(entered);
      isMatch = enteredHash === expectedHash;
    } else if (clue?.devCode) {
      isMatch = normalizeCode(entered) === normalizeCode(clue.devCode);
    }

    if (isMatch) {
      progress.solvedTimes[progress.maxStep] = formatTime();
      progress.maxStep += 1;
      if (progress.maxStep >= team.route.length) {
        const completedAt = new Date();
        progress.finishedAt = formatTime(completedAt);
        progress.finishedAtISO = completedAt.toISOString();
      }
      viewingStep = progress.maxStep;
      saveState();
      render();
    } else {
      feedback.textContent = error.message || "Wrong code. Check the location carefully and try again.";
      feedback.className = "feedback error";
    }
  }
}

function handleSignOut() {
  state.activeTeamId = null;
  activeTeamPin = null;
  saveState();
  render();
}

document.getElementById("login-btn").addEventListener("click", handleLogin);
document.getElementById("pin-input").addEventListener("keydown", e => {
  if (e.key === "Enter") handleLogin();
});

document.getElementById("submit-btn").addEventListener("click", handleSubmitCode);
document.getElementById("code-input").addEventListener("keydown", e => {
  if (e.key === "Enter") handleSubmitCode();
});

document.getElementById("signout-btn").addEventListener("click", handleSignOut);
document.getElementById("finish-signout-btn").addEventListener("click", handleSignOut);

document.getElementById("back-to-active-btn").addEventListener("click", () => {
  const progress = getTeamProgress(state.activeTeamId);
  viewingStep = progress.maxStep;
  render();
});

document.getElementById("finish-leaderboard-btn").addEventListener("click", () => {
  const leaderboard = document.getElementById("finish-leaderboard");
  leaderboard.classList.toggle("hidden");
  renderFinishLeaderboard();
  document.getElementById("finish-leaderboard-btn").textContent =
    leaderboard.classList.contains("hidden") ? "View Leaderboard" : "Hide Leaderboard";
});

// Restore viewingStep on page reload
if (state.activeTeamId && TEAMS[state.activeTeamId]) {
  viewingStep = getTeamProgress(state.activeTeamId).maxStep;
}

window.addEventListener("storage", event => {
  if (event.key !== STORAGE_KEY) return;

  state = JSON.parse(event.newValue) || {
    activeTeamId: null,
    teams: {},
    teamNames: {}
  };
  viewingStep = state.activeTeamId && TEAMS[state.activeTeamId]
    ? getTeamProgress(state.activeTeamId).maxStep
    : 0;
  render();
});

render();