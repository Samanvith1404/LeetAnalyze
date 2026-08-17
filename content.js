// content.js
// Runs inside a leetcode.com tab. Uses the browser's own session cookie
// automatically via `credentials: "include"` — never reads or exposes the
// raw cookie value itself. Talks to popup.js via chrome.runtime messaging.

const GRAPHQL_URL = "https://leetcode.com/graphql/";

const CURRENT_USER_QUERY = `
  query globalData {
    userStatus {
      username
      isSignedIn
    }
  }
`;

const PROFILE_QUERY = `
  query getUserProfile($username: String!) {
    matchedUser(username: $username) {
      username
      profile { ranking reputation starRating }
      submitStats: submitStatsGlobal {
        acSubmissionNum { difficulty count submissions }
        totalSubmissionNum { difficulty count submissions }
      }
      badges { id displayName icon }
    }
    userContestRanking(username: $username) {
      attendedContestsCount
      rating
      globalRanking
      totalParticipants
    }
  }
`;

const CALENDAR_QUERY = `
  query getUserCalendar($username: String!) {
    matchedUser(username: $username) {
      userCalendar {
        streak
        totalActiveDays
        submissionCalendar
      }
    }
  }
`;

const SUBMISSION_LIST_QUERY = `
  query submissionList($offset: Int!, $limit: Int!) {
    submissionList(offset: $offset, limit: $limit) {
      hasNext
      submissions {
        id
        title
        titleSlug
        timestamp
        statusDisplay
        lang
      }
    }
  }
`;

async function gql(query, variables) {
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include", // sends the existing leetcode.com session automatically
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

async function getCurrentUsername() {
  const data = await gql(CURRENT_USER_QUERY, {});
  const status = data?.data?.userStatus;
  if (!status || !status.isSignedIn || !status.username) {
    throw new Error("Not signed in to LeetCode in this tab.");
  }
  return status.username;
}

async function fetchFullHistory(username, sendProgress) {
  const result = { username };

  sendProgress("profile");
  result.profile = await gql(PROFILE_QUERY, { username });
  result.calendar = await gql(CALENDAR_QUERY, { username });

  sendProgress("crawl");
  const allSubmissions = [];
  let offset = 0;
  const limit = 20;
  let hasNext = true;
  let page = 0;
  const MAX_PAGES = 200; // ~4000 submissions ceiling, safely above the 3000-problem cap

  while (hasNext && page < MAX_PAGES) {
    const data = await gql(SUBMISSION_LIST_QUERY, { offset, limit });

    if (data.errors) {
      result.error = data.errors;
      break;
    }

    const chunk = data.data.submissionList;
    allSubmissions.push(...chunk.submissions);
    hasNext = chunk.hasNext;
    offset += limit;
    page += 1;

    await new Promise((r) => setTimeout(r, 300)); // gentle pacing
  }

  result.submissions = allSubmissions;
  result.totalPagesFetched = page;
  return result;
}

const QUESTION_TAGS_QUERY = `
  query questionTags($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      difficulty
      topicTags { name }
    }
  }
`;

function computeProblemSummaries(submissions) {
  const byProblem = new Map();
  for (const s of submissions) {
    if (!byProblem.has(s.titleSlug)) byProblem.set(s.titleSlug, []);
    byProblem.get(s.titleSlug).push(s);
  }
  for (const arr of byProblem.values()) {
    arr.sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
  }

  const summaries = [];
  for (const [slug, attempts] of byProblem.entries()) {
    const acceptedIdx = attempts.findIndex((a) => a.statusDisplay === "Accepted");
    const failureTypes = attempts
      .filter((a) => a.statusDisplay !== "Accepted")
      .map((a) => a.statusDisplay);
    const attemptsToSolve = acceptedIdx === -1 ? null : acceptedIdx + 1;

    summaries.push({
      title: attempts[0].title,
      titleSlug: slug,
      attempts: attempts.length,
      solved: attemptsToSolve !== null,
      attemptsToSolve,
      failure_types: failureTypes,
      // firstTimestamp = when they first touched this problem.
      // acceptedTimestamp = when they actually solved it (if ever).
      // Period analysis bins on acceptedTimestamp when solved (that's when
      // the difficulty tier was "cleared"), otherwise firstTimestamp (when
      // they were engaging with it, even unsuccessfully).
      firstTimestamp: Number(attempts[0].timestamp),
      acceptedTimestamp: acceptedIdx !== -1 ? Number(attempts[acceptedIdx].timestamp) : null,
    });
  }
  return summaries;
}

function extractStruggleList(summaries) {
  return summaries.filter((p) => p.attemptsToSolve === null || p.attemptsToSolve >= 5);
}

// Fetches difficulty + tags for every item, in small concurrent batches
// rather than one-at-a-time — this is what keeps a 300+ problem history
// from taking minutes instead of tens of seconds.
async function attachDifficultyAndTags(items, sendProgress, concurrency = 6) {
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (item) => {
        try {
          const data = await gql(QUESTION_TAGS_QUERY, { titleSlug: item.titleSlug });
          const q = data?.data?.question;
          item.difficulty = q?.difficulty || "unknown";
          item.tags = (q?.topicTags || []).map((t) => t.name);
        } catch (e) {
          item.difficulty = "unknown";
          item.tags = [];
        }
      })
    );
    await new Promise((r) => setTimeout(r, 150)); // brief pause between batches
  }
  return items;
}

function monthKey(unixSeconds) {
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function computeMonthlyActivity(fullList) {
  const months = {}; // { "2026-03": { Easy: {attempted, solved}, Medium: {...}, Hard: {...} } }

  for (const p of fullList) {
    const binTs = p.acceptedTimestamp !== null ? p.acceptedTimestamp : p.firstTimestamp;
    const key = monthKey(binTs);
    const diff = p.difficulty || "unknown";

    if (!months[key]) months[key] = {};
    if (!months[key][diff]) months[key][diff] = { attempted: 0, solved: 0 };

    months[key][diff].attempted += 1;
    if (p.solved) months[key][diff].solved += 1;
  }

  // Return sorted chronologically
  const sortedKeys = Object.keys(months).sort();
  const sorted = {};
  for (const k of sortedKeys) sorted[k] = months[k];
  return sorted;
}

function buildMonthlySummaryText(monthlyActivity) {
  const keys = Object.keys(monthlyActivity).slice(-12); // last 12 months of activity
  return keys
    .map((month) => {
      const diffs = monthlyActivity[month];
      const parts = ["Easy", "Medium", "Hard"]
        .filter((d) => diffs[d])
        .map((d) => `${d} ${diffs[d].attempted} attempted (${diffs[d].solved} solved)`);
      return `${month}: ${parts.join(", ") || "no tagged activity"}`;
    })
    .join("\n");
}

function buildPrompt(struggleList, monthlySummaryText) {
  const lines = struggleList.map((p) => {
    const tags = p.tags && p.tags.length ? p.tags.join(", ") : "tags unknown";
    const failSummary = p.failure_types.length ? p.failure_types.join(", ") : "none recorded";
    const status = p.solved ? "eventually solved" : "never solved";
    return `- "${p.title}" (${p.difficulty}, tags: ${tags}) — ${p.attempts} attempts, ${status}, failure pattern: [${failSummary}]`;
  });

  return `You are a coding-practice coach analyzing a student's LeetCode struggle patterns.

Below is a list of problems the student either took 5+ attempts to solve, or never solved.
For each problem, you're given its difficulty, topic tags (use ONLY these tags to reason
about the problem — do not assume you know the problem's content beyond what's given),
number of attempts, and the sequence of failure types (Wrong Answer, Time Limit Exceeded,
Runtime Error, Memory Limit Exceeded, etc).

Problems:
${lines.join("\n")}

Also below is a month-by-month summary of difficulty level engaged with across their ENTIRE
history (not just the struggle list above) — "attempted" counts distinct problems first
touched or solved that month, "solved" is how many of those were actually accepted. Use this
to identify PERIODS of behavior — e.g. plateauing on one difficulty for months, sudden jumps
to harder problems, or long gaps.

Monthly activity by difficulty:
${monthlySummaryText || "(not enough data)"}

Based on both the struggle-problem list and the monthly period data, provide:
1. The 2-3 recurring conceptual weak points visible in the tag clusters and failure-type
   patterns (e.g. "TLE-heavy failures on DP-tagged problems suggests missing memoization
   instinct, not incorrect logic").
2. Any clear TIME-BASED pattern from the monthly data — e.g. stuck at one difficulty for an
   extended period, a recent jump in difficulty, or a period of inactivity/plateau. Only
   state this if the monthly data actually shows it; do not invent a trend that isn't there.
3. A short, encouraging but honest coaching paragraph referencing the actual patterns found.
4. A recommendation for what category of problems to practice next, and why.

Keep the whole response under 350 words. Do not invent problem details not given above.`;
}

async function runFullPipeline(username, sendProgress) {
  const historyResult = await fetchFullHistory(username, sendProgress);
  if (historyResult.error) return { error: historyResult.error };

  sendProgress("struggle");
  const allSummaries = computeProblemSummaries(historyResult.submissions);

  sendProgress("tags");
  // Fetch tags/difficulty ONCE for every unique problem — this covers both
  // the struggle-bucket narrative (tags needed for the LLM) and the
  // month-by-month difficulty trend (needs difficulty for ALL activity,
  // not just the struggle subset).
  await attachDifficultyAndTags(allSummaries, sendProgress);

  const struggleList = extractStruggleList(allSummaries);

  sendProgress("trend");
  const monthlyActivity = computeMonthlyActivity(allSummaries);
  const monthlySummaryText = buildMonthlySummaryText(monthlyActivity);

  const prompt = buildPrompt(struggleList, monthlySummaryText);

  return {
    username,
    profile: historyResult.profile,
    calendar: historyResult.calendar,
    totalSubmissions: historyResult.submissions.length,
    struggleList,
    monthlyActivity,
    prompt,
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const sendProgress = (text) => {
    chrome.runtime.sendMessage({ action: "PROGRESS", text }).catch(() => {});
  };

  if (message.action === "GET_CURRENT_USER") {
    getCurrentUsername()
      .then((username) => sendResponse({ ok: true, username }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.action === "FETCH_FULL_HISTORY") {
    fetchFullHistory(message.username, sendProgress)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.action === "RUN_FULL_PIPELINE") {
    runFullPipeline(message.username, sendProgress)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});
