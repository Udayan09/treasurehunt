const crypto = require("node:crypto");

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
      const teamNames = [
        "Santa Will Get Back to You", "The Royndeers", "Project(ed) Winners", "Team Sampath", "Elf-Employed",
        "Provident Friends", "Jolly Good Fellows", "PLAD Royale", "Land Mafia", "Merry JyoMas",
        "Gratuity Grinches", "Deemed To Be", "Data Protection Claus", "The Wolves of Snow Street", "Frost & Furious",
        "Jingle Bell Rockers", "Sleigh what?!", "Shishimaru", "Merry Crisis Management"
      ];

      const clueRows = [
        ["easy1","Easy Clue 1","Flying Sleigh","Reindeer","easy",true], ["easy2","Easy Clue 2","Kombucha machine","Snowman","easy",true],
        ["easy3","Easy Clue 3","Coffee Machine","Gingerbread","easy",true], ["easy4","Easy Clue 4","TT Table","Candy cane","easy",true],
        ["easy5","Easy Clue 5","Foosball","Stocking","easy",false], ["easy6","Easy Clue 6","B1","Bell","easy",false],
        ["easy7","Easy Clue 7","Printer/Shredder","Holly","easy",false], ["easy8","Easy Clue 8","Reindeer without jesus","Tinsel","easy",false],
        ["easy9","Easy Clue 9","Collection boxes","Chimney","easy",false], ["easy10","Easy Clue 10","Multipurpose room","Nutcracker","easy",false],
        ["hard1","Hard Clue 1","Inflatable tree - 7th floor","Present","hard",false], ["hard2","Hard Clue 2","Vehicle entry security booth","Ornament","hard",false],
        ["hard3","Hard Clue 3","Fire extinguisher","Sleigh","hard",true], ["hard4","Hard Clue 4","Sutta balcony","Mitten","hard",false],
        ["hard5","Hard Clue 5","Huge Poster - Santa's workshop","Angel","hard",false],
        ["final","The Final Challenge","Gratitude wall","Elf","hard-final",true]
      ].map(([id,title,location,dev_code,difficulty,stuck]) => ({ id, title, body: "", location, dev_code, code_hash: null, difficulty, stuck }));

      for (const clue of clueRows) {
        await supabase("clues", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify(clue)
        });
      }

      const easyIds = clueRows.filter(clue => clue.difficulty === "easy").map(clue => clue.id);
      const hardIds = clueRows.filter(clue => clue.difficulty === "hard").map(clue => clue.id);
      const usedSets = new Set();

      function shuffle(values, rand) {
        const copy = [...values];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      }

      function mulberry32(seed) {
        return () => {
          let t = (seed += 0x6d2b79f5);
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }

      let teamCount = 0;
      for (let index = 0; index < teamNames.length; index++) {
        let route;
        for (let attempt = 0; attempt < 1000; attempt++) {
          const rand = mulberry32((index + 1) * 9973 + attempt * 7919);
          const clueIds = [...shuffle(easyIds, rand).slice(0, 4), ...shuffle(hardIds, rand).slice(0, 2)];
          const setKey = [...clueIds].sort().join("|");
          if (!usedSets.has(setKey)) {
            usedSets.add(setKey);
            route = [...shuffle(clueIds, rand), "final"];
            break;
          }
        }
        if (!route) throw new Error("No unique route remained.");

        const id = `team-${String(index + 1).padStart(2, "0")}`;
        const pin = String(1000 + (index + 1) * 37);
        await supabase("teams", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify({ id, name: teamNames[index], pin, route, max_step: 0, solved_times: {}, finished_at: null })
        });
        teamCount++;
      }

      await supabase("leaderboard?team_id=not.is.null", { method: "DELETE" });
      return json(200, { bootstrapped: true, teamCount, clueCount: clueRows.length });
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
