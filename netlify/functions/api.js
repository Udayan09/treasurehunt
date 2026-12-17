const crypto = require("node:crypto");
const { CLUES, createTeams } = require("../../hunt-data");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ADMIN_PIN = process.env.ADMIN_PIN;

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, x-admin-pin",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
    },
    body: JSON.stringify(body)
  };
}

function normalizeCode(value) {
  return String(value || "").replace(/\s+/g, "").toUpperCase();
}

function sha256(value) {
  return crypto.createHash("sha256").update(normalizeCode(value)).digest("hex");
}

async function supabase(path, options = {}) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...options.headers
    }
  });

  if (!response.ok) {
    throw new Error(`Supabase error ${response.status}: ${await response.text()}`);
  }

  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function getTeam(teamId) {
  const rows = await supabase(`teams?id=eq.${encodeURIComponent(teamId)}&select=*`);
  return rows?.[0] || null;
}

function getRoute(actionPath) {
  const marker = "/api/";
  const markerIndex = actionPath.indexOf(marker);
  if (markerIndex >= 0) return actionPath.slice(markerIndex + marker.length).replace(/^\/+/, "");
  return actionPath.split("/").filter(Boolean).pop() || "";
}

exports.handler = async event => {
  if (event.httpMethod === "OPTIONS") return json(200, { ok: true });

  try {
    const route = getRoute(event.path);

    if (event.httpMethod === "POST" && route === "login") {
      const { teamId, pin } = JSON.parse(event.body || "{}");
      const team = await getTeam(teamId);
      if (!team || team.pin !== String(pin || "").trim()) {
        return json(401, { error: "Incorrect team or PIN." });
      }

      return json(200, {
        team: { id: team.id, name: team.name, route: team.route },
        progress: {
          maxStep: team.max_step,
          solvedTimes: team.solved_times,
          finishedAt: team.finished_at
        }
      });
    }

    if (event.httpMethod === "GET" && route.startsWith("status/")) {
      const teamId = route.slice("status/".length);
      const team = await getTeam(teamId);
      if (!team) return json(404, { error: "Team not found." });

      return json(200, {
        maxStep: team.max_step,
        solvedTimes: team.solved_times,
        finishedAt: team.finished_at
      });
    }

    if (event.httpMethod === "POST" && route === "submit") {
      const { teamId, pin, code } = JSON.parse(event.body || "{}");
      const team = await getTeam(teamId);
      if (!team || team.pin !== String(pin || "").trim()) {
        return json(401, { error: "Incorrect team or PIN." });
      }

      if (!team.route?.length || team.max_step >= team.route.length) {
        return json(400, { error: "Team is already finished or route is unavailable." });
      }

      const clueId = team.route[team.max_step];
      const clueRows = await supabase(`clues?id=eq.${encodeURIComponent(clueId)}&select=*`);
      const clue = clueRows?.[0];
      if (!clue) return json(404, { error: "Clue not found." });

      const expectedHash = clue.code_hash;
      const enteredHash = sha256(code);
      const expectedPlaintext = normalizeCode(clue.dev_code);
      const isMatch = expectedHash
        ? enteredHash === normalizeCode(expectedHash).toLowerCase()
        : normalizeCode(code) === expectedPlaintext;

      if (!isMatch) return json(400, { error: "Wrong code. Check the location carefully and try again." });

      const nextStep = team.max_step + 1;
      const now = new Date().toISOString();
      const solvedTimes = { ...(team.solved_times || {}), [team.max_step]: now };
      const update = {
        max_step: nextStep,
        solved_times: solvedTimes,
        updated_at: now
      };

      if (nextStep >= team.route.length) update.finished_at = now;

      await supabase(`teams?id=eq.${encodeURIComponent(teamId)}`, {
        method: "PATCH",
        body: JSON.stringify(update)
      });

      if (nextStep >= team.route.length) {
        await supabase("leaderboard", {
          method: "POST",
          body: JSON.stringify({
            team_id: teamId,
            team_name: team.name,
            finished_at: now
          })
        });

        const winners = await supabase("leaderboard?select=*&order=finished_at.asc");
        winners.forEach((winner, index) => {
          supabase(`leaderboard?team_id=eq.${encodeURIComponent(winner.team_id)}`, {
            method: "PATCH",
            body: JSON.stringify({ finish_position: index + 1 })
          }).catch(() => {});
        });

        const position = winners.findIndex(winner => winner.team_id === teamId) + 1;
        return json(200, { finished: true, position: position || winners.length || 1, finishedAt: now });
      }

      return json(200, { finished: false, maxStep: nextStep });
    }

    if (event.httpMethod === "GET" && route === "leaderboard") {
      const winners = await supabase("leaderboard?select=*&order=finished_at.asc");
      return json(200, { winners });
    }

    const adminPin = event.headers["x-admin-pin"] || event.headers["X-Admin-Pin"];
    if (!ADMIN_PIN || adminPin !== ADMIN_PIN) {
      return json(401, { error: "Unauthorized admin request." });
    }

    if (event.httpMethod === "GET" && route === "admin/status") {
      const teams = await supabase("teams?select=*&order=id.asc");
      const winners = await supabase("leaderboard?select=*&order=finished_at.asc");
      return json(200, { teams, winners });
    }

    if (event.httpMethod === "POST" && route === "admin/reset") {
      await supabase("leaderboard?team_id=not.is.null", { method: "DELETE" });
      await supabase("teams?id=not.is.null", {
        method: "PATCH",
        body: JSON.stringify({
          max_step: 0,
          solved_times: {},
          finished_at: null,
          updated_at: new Date().toISOString()
        })
      });
      return json(200, { reset: true });
    }

    if (event.httpMethod === "POST" && route === "admin/bootstrap") {
      const clueRows = Object.entries(CLUES).map(([id, clue]) => ({
        id,
        title: clue.title,
        body: clue.body,
        location: clue.location,
        floor: clue.floor,
        dev_code: clue.devCode,
        code_hash: clue.codeHash || null
      }));

      for (const clue of clueRows) {
        await supabase("clues", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify(clue)
        });
      }

      const teams = Object.values(createTeams());
      const currentClueIds = new Set(Object.keys(CLUES));
      const existingRows = await supabase("teams?select=id,route,max_step,solved_times,finished_at");
      const existingById = new Map(existingRows.map(team => [team.id, team]));
      let resetTeamCount = 0;

      function routeIsCompatible(route) {
        if (!Array.isArray(route) || route.length !== 7 || route[6] !== "final") return false;
        if (!route.every(id => currentClueIds.has(id)) || new Set(route).size !== 7) return false;
        if (CLUES[route[5]]?.floor !== 6) return false;
        if (!route.slice(0, 5).some(id => CLUES[id]?.floor === 7)) return false;
        return route.slice(0, 5).filter(id => id === "b1" || id === "vehicleEntrance").length === 1;
      }

      for (const team of teams) {
        const existing = existingById.get(team.id);
        const preserveExistingProgress = existing && routeIsCompatible(existing.route);
        const route = preserveExistingProgress ? existing.route : team.route;
        const teamRecord = {
          id: team.id,
          name: team.name,
          pin: team.pin,
          route,
          updated_at: new Date().toISOString()
        };

        if (!preserveExistingProgress) {
          teamRecord.max_step = 0;
          teamRecord.solved_times = {};
          teamRecord.finished_at = null;
          if (existing) {
            resetTeamCount++;
            await supabase(`leaderboard?team_id=eq.${encodeURIComponent(team.id)}`, { method: "DELETE" });
          }
        }

        await supabase("teams", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify(teamRecord)
        });
      }

      return json(200, {
        bootstrapped: true,
        teamCount: teams.length,
        clueCount: clueRows.length,
        resetTeamCount
      });
    }

    if (event.httpMethod === "POST" && route === "admin/sync") {
      const { teams, clues } = JSON.parse(event.body || "{}");

      if (Array.isArray(clues)) {
        for (const clue of clues) {
          await supabase("clues", {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=representation" },
            body: JSON.stringify(clue)
          });
        }
      }

      if (Array.isArray(teams)) {
        for (const team of teams) {
          await supabase("teams", {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=representation" },
            body: JSON.stringify(team)
          });
        }
      }

      return json(200, { synced: true, teamCount: teams?.length || 0, clueCount: clues?.length || 0 });
    }

    return json(404, { error: "Route not found." });
  } catch (error) {
    return json(500, { error: error.message });
  }
};
