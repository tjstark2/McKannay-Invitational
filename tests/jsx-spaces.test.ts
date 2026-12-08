import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// The production compiler drops the leading space of a JSX text run that
// follows a {expression} when the text holds an entity like &apos; - so
// `player{s} won&apos;t` shipped as "playerwon't" and `them} on the
// Players tab... that&apos;s` as "themon". Put the space in its own {" "}.

function tsxFiles(dir: string, out: string[] = []): string[] {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) tsxFiles(p, out);
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

test("no JSX text with an entity starts with a bare space after an expression or element", () => {
  const hits: string[] = [];
  for (const file of tsxFiles("src")) {
    const src = fs.readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node) => {
      if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
        const kids = n.children;
        for (let i = 1; i < kids.length; i++) {
          const k = kids[i];
          const prev = kids[i - 1];
          if (ts.isJsxText(k) && (ts.isJsxExpression(prev) || ts.isJsxElement(prev) || ts.isJsxSelfClosingElement(prev))) {
            const raw = src.slice(k.pos, k.end);
            if (/^[ \t]+\S/.test(raw) && /&[a-z]+;|&#\d+;/.test(raw)) {
              hits.push(`${file}:${sf.getLineAndCharacterOfPosition(k.pos).line + 1}`);
            }
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  assert.deepEqual(hits, []);
});
