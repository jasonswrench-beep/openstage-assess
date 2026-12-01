/**
 * Words that look like markup, in the exports that are not XML (the security review of 2026-12-01, A7). A question can hold the words
 * `<img src=x onerror=alert(1)>` as words: an author writing about HTML types them, and a shared bank can hold them, stored escaped,
 * which the sanitiser rightly leaves alone because they are text. GIFT, the Brightspace CSV and the Blackboard upload write plain text,
 * so the words were written as they read, and each of those systems can show the field as HTML, where they were a live tag. Now a field
 * the LMS reads as HTML holds the words as HTML that shows them (GIFT marks the question [plain], or escapes beside an [html] stem;
 * Brightspace gets the words escaped with its HTML flag; Blackboard gets them escaped), and each reader here gets the same words back.
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { exportBlackboardUpload } from "../src/export/blackboard-upload.ts";
import { exportD2lCsv } from "../src/export/d2l-csv.ts";
import { exportGift } from "../src/export/gift.ts";
import type { ExportResult } from "../src/export/types.ts";
import { blackboardUploadImporter } from "../src/import/blackboard-upload.ts";
import { d2lCsvImporter } from "../src/import/d2l-csv.ts";
import { giftImporter } from "../src/import/gift.ts";
import { runImporter } from "../src/import/registry.ts";
import type { Importer } from "../src/import/types.ts";
import { createQuestion } from "../src/model/create.ts";
import type { Question } from "../src/model/question.ts";
import { plainToRich, rich, richTextToPlain, type RichText } from "../src/model/richtext.ts";

const AT = "2026-01-01T00:00:00.000Z";
const TAG = "<img src=x onerror=alert(1)>";
const words = (v: RichText | undefined): string => (v ? richTextToPlain(v).replace(/\s+/g, " ").trim() : "");

const make = (type: Question["type"], stem: RichText, body: unknown, feedback: Record<string, RichText> = {}): Question =>
  createQuestion({ type, stem, body: body as never, feedback, by: "test", at: AT });

/** The same words in every place an LMS shows them: the stem, an answer, an answer's feedback, the general feedback. */
function choice(stem: RichText): Question {
  return make(
    "multipleChoice",
    stem,
    {
      shuffle: true,
      options: [
        { id: "o0", content: plainToRich(`Write ${TAG} & more`), correct: true, feedback: plainToRich(`Yes: ${TAG}`) },
        { id: "o1", content: plainToRich("Mars"), correct: false },
      ],
    },
    { general: plainToRich(`Remember ${TAG}`) },
  );
}

const PLAIN_STEM = choice(plainToRich(`Which is the tag ${TAG}?`));
const FORMATTED_STEM = choice(rich(`<p>Which is the <strong>tag</strong> ${TAG.replace("<", "&lt;").replace(">", "&gt;")}?</p>`));
const MATCHING = make("matching", plainToRich("Match them."), {
  shuffle: true,
  distractors: [],
  pairs: [
    { id: "p0", left: plainToRich(`Left ${TAG}`), right: `Right ${TAG}` },
    { id: "p1", left: plainToRich("Second"), right: "Two" },
    { id: "p2", left: plainToRich("Third"), right: "Three" },
  ],
});
const ORDERING = make("ordering", plainToRich("Put in order."), {
  items: [
    { id: "i0", content: plainToRich(`First ${TAG}`), position: 1 },
    { id: "i1", content: plainToRich("Second &amp; last"), position: 2 },
  ],
});
const ESSAY = make("essay", plainToRich(`Discuss ${TAG}.`), { modelAnswer: plainToRich(`A sample with ${TAG}`) });

function textOf(result: ExportResult): string {
  return result.files.map((f) => f.content ?? "").join("\n");
}

function readBack(importer: Importer, result: ExportResult): Question[] {
  const content = textOf(result);
  const bytes = new Uint8Array(Buffer.from(content, "utf8"));
  return runImporter(importer, bytes, { file: result.files[0]?.name ?? "file", at: AT, author: "test" }).questions;
}

function sameWords(back: Question | undefined, original: Question): void {
  assert.ok(back, "the question came back");
  assert.equal(words(back.stem), words(original.stem), "the stem");
  const options = (q: Question): Array<{ content: RichText; feedback?: RichText }> => ((q.body as { options?: Array<{ content: RichText; feedback?: RichText }> }).options ?? []);
  assert.deepEqual(options(back).map((o) => words(o.content)), options(original).map((o) => words(o.content)), "the answers");
}

describe("GIFT", () => {
  test("a question with words like a tag and no formatting is marked [plain], which Moodle shows as written", () => {
    const text = textOf(exportGift([PLAIN_STEM], { name: "Probe" }));
    assert.match(text, /\[plain\]Which is the tag/);
    for (const block of text.split(/\n\s*\n/).filter((b) => b.includes("<img"))) assert.match(block, /\[plain\]/, "a block with the words in it is plain");
  });

  test("beside an [html] stem, the answers, their feedback and the general feedback hold the words escaped, never a live tag", () => {
    const text = textOf(exportGift([FORMATTED_STEM], { name: "Probe" }));
    assert.match(text, /\[html\]/);
    assert.doesNotMatch(text, /<img/i);
    assert.match(text, /&lt;img src\\=x onerror\\=alert\(1\)&gt;/, "the words are there, escaped");
  });

  test("and the GIFT reader gets the same words back, answers and feedback with them", () => {
    for (const q of [PLAIN_STEM, FORMATTED_STEM]) {
      const [back] = readBack(giftImporter, exportGift([q], { name: "Probe" }));
      sameWords(back, q);
      const opts = (back?.body as { options: Array<{ feedback?: RichText }> }).options;
      assert.equal(words(opts[0]?.feedback), `Yes: ${TAG}`);
      assert.equal(words(back?.feedback.general), `Remember ${TAG}`);
    }
  });

  test("a matching question beside an [html] stem escapes its left sides, and its right sides, plain text in Moodle, are as written", () => {
    const formatted = { ...MATCHING, stem: rich("<p>Match <strong>them</strong>.</p>") } as Question;
    const text = textOf(exportGift([formatted], { name: "Probe" }));
    assert.match(text, /=Left &lt;img/);
    const [back] = readBack(giftImporter, exportGift([formatted], { name: "Probe" }));
    const pairs = (back?.body as { pairs: Array<{ left: RichText; right: string }> }).pairs;
    assert.equal(words(pairs[0]?.left), `Left ${TAG}`);
    assert.equal(pairs[0]?.right, `Right ${TAG}`);
  });
});

describe("the Brightspace CSV", () => {
  const questions = [PLAIN_STEM, FORMATTED_STEM, MATCHING, ORDERING];

  test("writes no live tag in a cell Brightspace shows: the question, an answer, a choice, an item and the feedback are escaped HTML", () => {
    const text = textOf(exportD2lCsv(questions, { name: "Probe" }));
    for (const line of text.split("\r\n").filter((l) => /^(QuestionText|Option|Choice|Item|Feedback),/.test(l))) {
      assert.doesNotMatch(line, /<img/i, line);
    }
    assert.match(text, /QuestionText,Which is the tag &lt;img src=x onerror=alert\(1\)&gt;\?,HTML/);
  });

  test("and its reader gets the same words back", () => {
    const back = readBack(d2lCsvImporter, exportD2lCsv(questions, { name: "Probe" }));
    sameWords(back[0], PLAIN_STEM);
    sameWords(back[1], FORMATTED_STEM);
    assert.equal(words(back[0]?.feedback.general), `Remember ${TAG}`);
    assert.equal(words((back[2]?.body as { pairs: Array<{ left: RichText }> }).pairs[0]?.left), `Left ${TAG}`);
    assert.deepEqual((back[3]?.body as { items: Array<{ content: RichText }> }).items.map((i) => words(i.content)), [`First ${TAG}`, "Second &amp; last"]);
  });

  test("a text with no < is written as it always was", () => {
    const text = textOf(exportD2lCsv([make("trueFalse", plainToRich("Is R&D a word?"), { correct: true })], { name: "Probe" }));
    assert.match(text, /QuestionText,Is R&D a word\?,\r\n/);
  });
});

describe("the Blackboard upload", () => {
  const questions = [PLAIN_STEM, MATCHING, ORDERING, ESSAY];

  test("writes no live tag in a field Blackboard shows", () => {
    const text = textOf(exportBlackboardUpload(questions, { name: "Probe" }));
    assert.doesNotMatch(text, /<img/i);
    assert.match(text, /Which is the tag &lt;img src=x onerror=alert\(1\)&gt;\?/);
  });

  test("and its reader gets the same words back, an entity written as words among them", () => {
    const back = readBack(blackboardUploadImporter, exportBlackboardUpload(questions, { name: "Probe" }));
    sameWords(back[0], PLAIN_STEM);
    const pairs = (back[1]?.body as { pairs: Array<{ left: RichText; right: string }> }).pairs;
    assert.equal(words(pairs[0]?.left), `Left ${TAG}`);
    assert.equal(pairs[0]?.right, `Right ${TAG}`);
    assert.deepEqual((back[2]?.body as { items: Array<{ content: RichText }> }).items.map((i) => words(i.content)), [`First ${TAG}`, "Second &amp; last"]);
    assert.equal(words(back[3]?.stem), `Discuss ${TAG}.`);
    assert.equal(words((back[3]?.body as { modelAnswer?: RichText }).modelAnswer), `A sample with ${TAG}`);
  });

  test("an accepted answer is written as typed, since Blackboard compares it with what a student types", () => {
    const q = make("shortAnswer", plainToRich("Type the tag."), { caseSensitive: false, accepted: ["<br>"] });
    assert.match(textOf(exportBlackboardUpload([q], { name: "Probe" })), /\t<br>/);
  });
});
