/**
 * Guards the ZeroDB endpoint paths used by the API routes.
 *
 * Conversation history and RLHF feedback were both posting to paths that do not
 * exist, so every conversation-persist and every feedback submission 404'd
 * silently.
 *
 * Verified against https://api.ainative.studio/openapi.json (authoritative,
 * 3262 paths) and by unauthenticated probe. Status codes on this API are
 * namespace-dependent, so each probe used a same-namespace nonsense control to
 * establish that a 404 means "absent" rather than "unauthenticated":
 *
 *   CONTROLS (cannot exist)
 *     GET /api/v1/public/{id}/zzz-nope-xyz          -> 404
 *     GET /api/v1/public/zerodb/{id}/zzz-nope-xyz   -> 404
 *
 *   DEAD                                            was -> now
 *     /v1/public/{id}/database/memory              404 -> 401
 *     /v1/public/{id}/database/rlhf/interactions   404 -> 401
 *
 * The fix is the `zerodb` path segment: the real routes are
 * /api/v1/public/zerodb/{project_id}/database/... There is no
 * /api/v1/public/{project_id}/database/* family at all.
 *
 * Note the `/api` prefix is NOT the bug, which is the easy wrong conclusion
 * here. The gateway serves /v1/... and /api/v1/... identically — probed on all
 * four of this app's paths, the status codes match exactly (401/401, 422/422).
 * So the prefix-less form these files use is fine and is deliberately left
 * alone; only the missing namespace segment mattered.
 *
 * `embeddings/search` is correct as-is and must keep the prefix-less,
 * zerodb-less shape: /api/v1/public/{id}/embeddings/search is 401 (exists)
 * while /api/v1/public/zerodb/{id}/embeddings/search is 404. The two families
 * genuinely differ, so this is asserted rather than normalised.
 *
 * These tests read the route SOURCE rather than mocking fetch: a fetch mock
 * resolves whatever URL it is handed, which is exactly how these shipped
 * broken, so a mock-based test would pass against the dead paths too.
 */

import { readFileSync } from "fs";
import { join } from "path";

const root = join(__dirname, "..", "..");

/** Source with comments stripped, so this file's own narrative is not matched. */
function code(relPath: string): string {
  return readFileSync(join(root, relPath), "utf8")
    .split("\n")
    .filter((l) => {
      const t = l.trimStart();
      return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
    })
    .join("\n");
}

const MEMORY_ROUTE = "app/api/conversations/route.ts";
const RLHF_ROUTE = "app/api/rlhf-feedback/route.ts";
const CHAT_ROUTE = "app/api/chat/route.ts";

describe("ZeroDB database routes use the zerodb namespace", () => {
  const CASES = [
    { label: "conversation memory", file: MEMORY_ROUTE, resource: "database/memory" },
    { label: "RLHF feedback", file: RLHF_ROUTE, resource: "database/rlhf/interactions" },
  ];

  it.each(CASES)(
    "$label posts to /v1/public/zerodb/{id}/$resource",
    ({ file, resource }) => {
      const src = code(file);
      expect(src).toContain(
        `/v1/public/zerodb/\${ZERODB_PROJECT_ID}/${resource}`,
      );
    },
  );

  it.each(CASES)(
    "$label does not use the 404 path /v1/public/{id}/$resource",
    ({ file, resource }) => {
      const src = code(file);
      // The dead form is the zerodb-less one. Matching on "public/${...}" with
      // no intervening segment distinguishes it from the fixed path.
      expect(src).not.toContain(
        `/v1/public/\${ZERODB_PROJECT_ID}/${resource}`,
      );
    },
  );

  it("fixes every memory call site, not just the first", () => {
    // There are two: POST (store) at ~line 25 and GET (list) at ~line 88.
    // A single-site fix would leave reads broken while writes succeeded.
    const src = code(MEMORY_ROUTE);
    const fixed = src.match(/\/v1\/public\/zerodb\/\$\{ZERODB_PROJECT_ID\}\/database\/memory/g) ?? [];
    expect(fixed.length).toBeGreaterThanOrEqual(2);
  });
});

describe("embeddings/search keeps its own distinct shape", () => {
  it("does NOT gain a zerodb segment", () => {
    // /api/v1/public/{id}/embeddings/search       -> 401 (exists)
    // /api/v1/public/zerodb/{id}/embeddings/search -> 404 (does not)
    // So this path family is genuinely different and must not be normalised
    // alongside the database/* fix above.
    const src = code(CHAT_ROUTE);
    expect(src).toContain("/v1/public/${ZERODB_PROJECT_ID}/embeddings/search");
    expect(src).not.toContain("/v1/public/zerodb/${ZERODB_PROJECT_ID}/embeddings/search");
  });
});
