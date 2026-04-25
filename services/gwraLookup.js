const fs = require("fs");
const path = require("path");

const MIN_DISTRICT_MATCH_LEN = 4;
const MIN_STATE_MATCH_LEN = 3;

/** Compare / multi-place phrasing */
const COMPARE_RE =
    /\b(compare|comparison|versus|vs\.?|difference|between|and\s+also|each\s+other)\b/i;

/** Prefer Gemini wording when user asks for reasoning, not raw numbers only */
const NARRATIVE_RE = /\b(why|how\s+come|explain|trend|recommend|should\s+i|opinion|because|what\s+if)\b/i;

let cache = null;

/**
 * Resolve the JSON file. On Render/local, cwd and repo layout can differ; the file
 * must exist in the deployed filesystem (commit it or set GWRA_DATA_PATH).
 */
function resolveGwraDataPath() {
    if (process.env.GWRA_DATA_PATH) {
        const p = path.resolve(process.env.GWRA_DATA_PATH);
        if (fs.existsSync(p)) {
            return p;
        }
        console.warn("[GWRA] GWRA_DATA_PATH is set but file not found:", p);
    }

    const candidates = [
        path.join(__dirname, "..", "..", "GWRA_MapData.json"),
        path.join(__dirname, "..", "data", "GWRA_MapData.json"),
        path.join(process.cwd(), "GWRA_MapData.json"),
        path.join(process.cwd(), "Server", "data", "GWRA_MapData.json"),
    ];

    for (const candidate of candidates) {
        const p = path.resolve(candidate);
        if (fs.existsSync(p)) {
            return p;
        }
    }

    return null;
}

function load() {
    if (cache !== null) {
        return cache;
    }
    try {
        const filePath = resolveGwraDataPath();
        if (!filePath) {
            console.error(
                "[GWRA] GWRA_MapData.json not found. Commit it next to package root, place it at Server/data/GWRA_MapData.json, " +
                    "or set GWRA_DATA_PATH to an absolute path on the server."
            );
            cache = false;
            return false;
        }
        console.log("[GWRA] Loading dataset from", filePath);
        let raw = fs.readFileSync(filePath, "utf8");
        if (raw.charCodeAt(0) === 0xfeff) {
            raw = raw.slice(1);
        }
        const parsed = JSON.parse(raw);
        if (!parsed.states || !parsed.districts) {
            throw new Error("GWRA JSON must have top-level states and districts");
        }
        cache = parsed;
        return cache;
    } catch (err) {
        console.error("GWRA data load failed:", err.message);
        cache = false;
        return false;
    }
}

function compact(s) {
    return String(s)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function indexInText(rawText, fragment) {
    const t = rawText.toLowerCase();
    const f = fragment.toLowerCase();
    const i = t.indexOf(f);
    return i === -1 ? 1e9 : i;
}

function wantsComparisonOrMulti(text) {
    return COMPARE_RE.test(text);
}

function wantsNarrative(text) {
    return NARRATIVE_RE.test(text);
}

function wantsRankingList(text) {
    return /\b(top|highest|most|list|ranking|rank)\b/i.test(text);
}

function listScope(text) {
    const t = text.toLowerCase();
    if (/\bdistricts?\b/.test(t) || /\bblocks?\b/.test(t) || /\btehsils?\b/.test(t)) {
        return "district";
    }
    if (/\bstates?\b|\buts?\b|\bunion territories\b/.test(t)) {
        return "state";
    }
    return "district";
}

function topLimit(text) {
    const m = text.match(/\btop\s*(\d{1,2})\b/i);
    if (!m) {
        return 10;
    }
    const n = Number(m[1]);
    if (Number.isNaN(n)) {
        return 10;
    }
    return Math.max(1, Math.min(20, n));
}

function metricField(focus) {
    if (focus === "recharge") {
        return "recharge";
    }
    if (focus === "extractable") {
        return "extractable";
    }
    if (focus === "stage") {
        return "stage";
    }
    return "extraction";
}

/**
 * @param {string} text
 * @returns {"extraction"|"extractable"|"recharge"|"stage"|"summary"}
 */
function detectMetricFocus(text) {
    const t = text.toLowerCase();
    if (/\bextractable\b|\bsafe\s*extract|\bavailable\s*(groundwater|water)\b/.test(t)) {
        return "extractable";
    }
    if (/\bextraction\b|\bextracted\b|\bwithdraw/.test(t)) {
        return "extraction";
    }
    if (/\brecharge\b/.test(t)) {
        return "recharge";
    }
    if (/\bstage\b/.test(t)) {
        return "stage";
    }
    return "summary";
}

function statesNamedInQuery(d, cq) {
    const keys = [];
    for (const sk of Object.keys(d.states)) {
        const cs = compact(sk);
        if (cs.length < MIN_STATE_MATCH_LEN) {
            continue;
        }
        if (cq.includes(cs)) {
            keys.push(sk);
        }
    }
    return keys;
}

/**
 * District rows whose name appears in the query, with shorter names dropped when
 * a longer district name in the same query subsumes them (e.g. North Raipur vs Raipur).
 * Does NOT collapse unrelated places (Mumbai + Pune both kept).
 */
function findPrunedDistrictMatches(d, cq, stateFilterKeys) {
    const distMatches = [];
    for (const [key, rec] of Object.entries(d.districts)) {
        const cd = compact(rec.name);
        if (cd.length < MIN_DISTRICT_MATCH_LEN) {
            continue;
        }
        if (!cq.includes(cd)) {
            continue;
        }
        distMatches.push({ key, record: rec, cdLen: cd.length, cd });
    }

    let pool = distMatches;
    if (stateFilterKeys.length > 0) {
        const sc = new Set(stateFilterKeys.map((sk) => compact(sk)));
        const filtered = distMatches.filter((x) => sc.has(compact(x.record.state)));
        if (filtered.length > 0) {
            pool = filtered;
        }
    }

    pool.sort((a, b) => b.cdLen - a.cdLen);
    const kept = [];
    for (const m of pool) {
        const subsumed = kept.some((k) => k.cd.includes(m.cd) && k.cd.length > m.cd.length);
        if (!subsumed) {
            kept.push(m);
        }
    }
    return kept;
}

function orderMatchesByQuery(matches, rawText) {
    return [...matches].sort(
        (a, b) => indexInText(rawText, a.record.name) - indexInText(rawText, b.record.name)
    );
}

function sameDistrictNameAmbiguous(matches) {
    if (matches.length < 2) {
        return false;
    }
    const names = new Set(matches.map((m) => compact(m.record.name)));
    return names.size === 1;
}

function stateHitsOrdered(d, cq, rawText) {
    const out = [];
    for (const [sk, rec] of Object.entries(d.states)) {
        const cs = compact(sk);
        if (cs.length < MIN_STATE_MATCH_LEN) {
            continue;
        }
        if (!cq.includes(cs)) {
            continue;
        }
        out.push({ key: sk, record: rec, idx: indexInText(rawText, sk) });
    }
    return out.sort((a, b) => a.idx - b.idx);
}

/**
 * @typedef {{ type: "district", record: object, label: string }} DistrictHit
 * @typedef {{ type: "state", record: object, label: string }} StateHit
 * @typedef {{ type: "ambiguous", items: Array<{ key: string, record: object }> }} AmbiguousHit
 * @typedef {{ type: "compare", items: Array<{ key: string, record: object }>, focus: string }} CompareHit
 * @typedef {{ type: "compare_state", items: Array<{ key: string, record: object }>, focus: string }} CompareStateHit
 * @typedef {{ type: "ranked", scope: "districts"|"states", focus: string, items: Array<{ key: string, record: object }>, inState: string|null }} RankedHit
 * @param {string} userMessage
 * @returns {DistrictHit | StateHit | AmbiguousHit | CompareHit | CompareStateHit | RankedHit | null}
 */
function lookupGwra(userMessage) {
    const d = load();
    if (!d) {
        return null;
    }

    const raw = (userMessage || "").trim();
    const cq = compact(raw);
    if (cq.length < 3) {
        return null;
    }

    const statesInQuery = statesNamedInQuery(d, cq);
    const focus = detectMetricFocus(raw);

    let districts = findPrunedDistrictMatches(d, cq, statesInQuery);

    if (wantsRankingList(raw)) {
        const scope = listScope(raw);
        const limit = topLimit(raw);
        const field = metricField(focus);
        if (scope === "district") {
            let rows = Object.entries(d.districts).map(([key, record]) => ({ key, record }));
            if (statesInQuery.length > 0) {
                const stateCompact = new Set(statesInQuery.map((s) => compact(s)));
                rows = rows.filter(({ record }) => stateCompact.has(compact(record.state)));
            }
            rows.sort((a, b) => Number(b.record[field] || -Infinity) - Number(a.record[field] || -Infinity));
            return {
                type: "ranked",
                scope: "districts",
                focus,
                inState: statesInQuery[0] || null,
                items: rows.slice(0, limit),
            };
        }

        const rows = Object.entries(d.states)
            .map(([key, record]) => ({ key, record }))
            .sort((a, b) => Number(b.record[field] || -Infinity) - Number(a.record[field] || -Infinity));
        return {
            type: "ranked",
            scope: "states",
            focus,
            inState: null,
            items: rows.slice(0, limit),
        };
    }

    if (districts.length > 1 && sameDistrictNameAmbiguous(districts)) {
        return {
            type: "ambiguous",
            items: districts.map(({ key, record }) => ({ key, record })),
        };
    }

    const ordered = orderMatchesByQuery(districts, raw);
    const maxCompare = 5;

    if (districts.length >= 2) {
        return {
            type: "compare",
            items: ordered.slice(0, maxCompare).map(({ key, record }) => ({ key, record })),
            focus,
        };
    }

    if (districts.length === 1) {
        const { record } = districts[0];
        return {
            type: "district",
            record,
            label: `${record.name}, ${record.state}`,
            focus,
        };
    }

    /** State-vs-state when user asks to compare and no districts matched */
    if (wantsComparisonOrMulti(raw)) {
        const sh = stateHitsOrdered(d, cq, raw);
        const uniq = [];
        const seen = new Set();
        for (const h of sh) {
            if (seen.has(h.key)) {
                continue;
            }
            seen.add(h.key);
            uniq.push({ key: h.key, record: h.record });
        }
        if (uniq.length >= 2) {
            return { type: "compare_state", items: uniq.slice(0, maxCompare), focus };
        }
    }

    const stateEntries = Object.entries(d.states);
    const sortedStates = [...stateEntries].sort((a, b) => compact(b[0]).length - compact(a[0]).length);
    for (const [sk, rec] of sortedStates) {
        const cs = compact(sk);
        if (cs.length < MIN_STATE_MATCH_LEN) {
            continue;
        }
        if (cq.includes(cs)) {
            return { type: "state", record: rec, label: sk, focus };
        }
    }

    return null;
}

function fmtNum(n) {
    if (n == null || Number.isNaN(Number(n))) {
        return "—";
    }
    return Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function lineMetric(r, focus) {
    if (focus === "extraction") {
        return `Actual groundwater extraction: ${fmtNum(r.extraction)} MCM`;
    }
    if (focus === "extractable") {
        return `Extractable groundwater resource: ${fmtNum(r.extractable)} MCM`;
    }
    if (focus === "recharge") {
        return `Total annual groundwater recharge: ${fmtNum(r.recharge)} MCM`;
    }
    if (focus === "stage") {
        return `Stage of groundwater development: ${fmtNum(r.stage)}%`;
    }
    return `Recharge: ${fmtNum(r.recharge)} MCM | Extractable: ${fmtNum(
        r.extractable
    )} MCM | Extraction: ${fmtNum(r.extraction)} MCM | Stage: ${fmtNum(r.stage)}%`;
}

function formatCompare(items, focus, isState) {
    const title = isState ? "States (GWRA)" : "Districts (GWRA)";
    const lines = items.map((it, i) => {
        const r = it.record;
        const place = isState ? it.key : `${r.name}, ${r.state}`;
        return `${i + 1}) ${place}: ${lineMetric(r, focus)}`;
    });

    let footer = "";
    if (items.length === 2 && focus === "extraction") {
        const [a, b] = items.map((x) => Number(x.record.extraction));
        if (!Number.isNaN(a) && !Number.isNaN(b) && a !== b) {
            const hi = a > b ? items[0] : items[1];
            const lo = a > b ? items[1] : items[0];
            const diff = fmtNum(Math.abs(a - b));
            footer = `\nHigher extraction: ${hi.record.name} (by ${diff} MCM vs ${lo.record.name}).`;
        }
    }

    return `${title}\n${lines.join("\n")}${footer}`;
}

/**
 * @param {DistrictHit | StateHit | AmbiguousHit | CompareHit | CompareStateHit | RankedHit} result
 * @returns {string}
 */
function formatGwraResult(result) {
    if (result.type === "ambiguous") {
        const lines = result.items.map(
            ({ record }) =>
                `• ${record.name} (${record.state}): Extraction ${fmtNum(record.extraction)} MCM, Stage ${fmtNum(
                    record.stage
                )}%`
        );
        return `Same name in more than one state — which one?\n${lines.join("\n")}`;
    }

    if (result.type === "compare") {
        return formatCompare(result.items, result.focus, false);
    }

    if (result.type === "compare_state") {
        return formatCompare(result.items, result.focus, true);
    }

    if (result.type === "ranked") {
        const label =
            result.scope === "districts"
                ? result.inState
                    ? `Top districts in ${result.inState} (GWRA)`
                    : "Top districts (GWRA)"
                : "Top states (GWRA)";
        const lines = result.items.map((it, i) => {
            if (result.scope === "districts") {
                return `${i + 1}) ${it.record.name}, ${it.record.state}: ${lineMetric(it.record, result.focus)}`;
            }
            return `${i + 1}) ${it.key}: ${lineMetric(it.record, result.focus)}`;
        });
        return `${label}\n${lines.join("\n")}`;
    }

    const r = result.record;
    const head = result.type === "district" ? result.label : `${result.label} (all districts combined)`;
    const focus = result.focus || "summary";
    const placeName = result.type === "district" ? result.record.name : result.label;
    const st = String(r.status || "").toLowerCase();
    const wc = String(r.worstCategory || "").toLowerCase();
    const statusLine =
        st && wc && st === wc
            ? `Status: ${r.status || r.worstCategory || "—"}`
            : `Status: ${r.status || "—"} (${r.worstCategory || "—"})`;

    if (focus === "recharge") {
        return `${head}\nThe total annual groundwater recharge of ${placeName} is ${fmtNum(
            r.recharge
        )} MCM.\n${statusLine}\nUnits in map: ${fmtNum(r.unitCount)}`;
    }
    if (focus === "extractable") {
        return `${head}\nThe extractable groundwater resource of ${placeName} is ${fmtNum(
            r.extractable
        )} MCM.\n${statusLine}\nUnits in map: ${fmtNum(r.unitCount)}`;
    }
    if (focus === "extraction") {
        return `${head}\nThe actual groundwater extraction of ${placeName} is ${fmtNum(
            r.extraction
        )} MCM.\n${statusLine}\nUnits in map: ${fmtNum(r.unitCount)}`;
    }

    return `${head}\n${lineMetric(r, focus)}\n${statusLine}\nUnits in map: ${fmtNum(r.unitCount)}`;
}

/**
 * Compact JSON for Gemini (numbers only from your file).
 * @param {DistrictHit | StateHit | AmbiguousHit | CompareHit | CompareStateHit | RankedHit} hit
 */
function hitToDataPayload(hit) {
    if (hit.type === "district") {
        return { scope: "district", label: hit.label, metrics: hit.record };
    }
    if (hit.type === "state") {
        return { scope: "state", label: hit.label, metrics: hit.record };
    }
    if (hit.type === "compare" || hit.type === "compare_state") {
        return {
            scope: hit.type === "compare_state" ? "compare_states" : "compare_districts",
            focus: hit.focus,
            places: hit.items.map((it) => ({
                name: hit.type === "compare_state" ? it.key : `${it.record.name}, ${it.record.state}`,
                metrics: it.record,
            })),
        };
    }
    if (hit.type === "ambiguous") {
        return {
            scope: "ambiguous_same_name",
            options: hit.items.map((it) => ({
                name: `${it.record.name}, ${it.record.state}`,
                metrics: it.record,
            })),
        };
    }
    if (hit.type === "ranked") {
        return {
            scope: hit.scope === "states" ? "ranking_states" : "ranking_districts",
            focus: hit.focus,
            inState: hit.inState,
            places: hit.items.map((it) => ({
                name: hit.scope === "states" ? it.key : `${it.record.name}, ${it.record.state}`,
                metrics: it.record,
            })),
        };
    }
    return hit;
}

/**
 * @param {string} userMessage
 * @returns {string | null} Plain-text reply, or null to fall back to Gemini.
 */
function tryGroundwaterReply(userMessage) {
    const hit = lookupGwra(userMessage);
    if (!hit) {
        return null;
    }
    return formatGwraResult(hit);
}

function isGwraDatasetAvailable() {
    const d = load();
    return Boolean(d && d !== false);
}

/** Log once at startup; safe to call multiple times. */
function preloadGwra() {
    load();
}

module.exports = {
    lookupGwra,
    formatGwraResult,
    tryGroundwaterReply,
    resolveGwraDataPath,
    isGwraDatasetAvailable,
    preloadGwra,
    wantsNarrative,
    hitToDataPayload,
    wantsComparisonOrMulti,
};
