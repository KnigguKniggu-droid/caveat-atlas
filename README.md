# Caveat Atlas

**[Open the app](https://caveat-atlas.vercel.app)** · [![CI](https://github.com/KnigguKniggu-droid/caveat-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/KnigguKniggu-droid/caveat-atlas/actions/workflows/ci.yml)

Paste a claim and the paper it cites. See which conditions of the study match your claim, with the exact sentence from the paper.

![Caveat Atlas compares a claim with the sentences of the paper it cites](docs/screenshot.png)

Made for SLAY HACKS 2026 by Kartikeya Lathi and William Lu.

## What it does

A citation can be real and still not fit the sentence in front of it. A claim about children may cite a study of university students.

Caveat Atlas splits a claim into five conditions and looks for each one in the paper:

| Condition | Question |
| --- | --- |
| Who or what | Who or what was studied? |
| Method | What was done? |
| Setting | Which dose, place or time? |
| Measure | What was measured? |
| Value | Which number was reported? |

Each condition gets one label:

| Label | Meaning |
| --- | --- |
| Same | The words for this condition match. |
| Different | The sentence we quote describes something else. |
| Not confirmed | We found no clear sentence in the text we read. The paper may still state it. |
| None read in claim | We found no such words in your claim. The page lists the words it did not check. |

The app never says that a claim is true or false. You can also:

- copy a short caveat to put after the claim. A fixed template builds it from exact quotes.
- copy a link that opens the same claim and paper.
- search for papers about the claim and compare up to five of them.
- check a whole draft: paste a paragraph with its DOIs, a reference list or BibTeX, and each cited sentence is checked against its own paper.
- drag a bookmark to your browser. It opens the app with the sentence you selected on any web page.
- open the figures of an open-access paper and compare how tall two bars look with the numbers on the axis. A small image model that we trained names the kind of figure, with help from the caption, and says what to check in it.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer (we tested 24.19) and an internet connection. You need no account, key or `.env` file.

```sh
git clone https://github.com/KnigguKniggu-droid/caveat-atlas.git
cd caveat-atlas
npm ci
npm run dev
```

Open http://localhost:3000.

The first `npm run dev` downloads two AI models (110 MB) and their graphics card versions (209 MB, packed to 105 MB) from Hugging Face, and checks the SHA-256 of every file. Later runs use the files you have.

| Command | What it does |
| --- | --- |
| `npm run build`, then `npm start` | Runs the production version |
| `npm test` | Runs the unit tests. They need no models and no internet |
| `npm run check` | Checks the TypeScript types |
| `npm run models` | Downloads or repairs the model files |
| `npm run fresh` | Tests the checker on random new papers |
| `npm run engine` | Rebuilds the browser worker after a change in `engine/` |

`OPENALEX_API_KEY` is optional. It raises the daily limit of the paper search.

## How it works

```text
 your claim            DOI or PMC number              or pasted text
     |                        |                             |
     |              our server route asks                   |
     |              PubMed Central, Europe PMC              |
     |    OpenAlex, arXiv and Copernicus for the text       |
     |                        |                             |
     v                        v                             v
 +---------------------- in your browser -----------------------+
 |  1. Rules read the five conditions in the claim              |
 |  2. Rules look for each one in the study's own sentences     |
 |     and decide Same, Different or Not confirmed              |
 |  3. Two small AI models choose the sentence and the words    |
 |     to quote, and read claims that the word lists miss       |
 |  4. Quote gate: a quote that is not in the paper word for    |
 |     word is dropped, and its row becomes Not confirmed       |
 +--------------------------------------------------------------+
                              |
                              v
              five rows, each with its sentence
```

| Folder | Content |
| --- | --- |
| `engine/` | The rules, the model runtime and the browser worker |
| `src/check/` | The screen, the quote gate (`verify.ts`) and the caveat template (`caveat.ts`) |
| `src/draft/`, `src/figures/` | The draft check and the graph reader |
| `src/app/api/` | The server routes that fetch papers and figures, and search |
| `tests/` | Unit tests |

**Your data.** When you check one paper or a draft, your words and any pasted paper stay on your device. The server receives only the DOI or PMC number, or the title of a BibTeX entry that has no DOI. One pasted line in the Paper box counts as a title. The server asks Crossref for the DOI of a title, and asks Europe PMC and OpenAlex if Crossref has no exact match. When you search for papers, the claim goes through the server to Europe PMC, OpenAlex, arXiv, DOAJ and ERIC. When you open a PDF, it is read in your browser. The file and its text are never sent. If you press "Look up", only the DOI is sent. There are no accounts, no analytics and no database. A link you copy contains your claim.

## How often is it right?

We tested it blind three times, on 129 new claims about 43 open-access papers. Each time we froze the engine first ([`engine-freeze`](https://github.com/KnigguKniggu-droid/caveat-atlas/tree/engine-freeze) for the first two tests, [`engine-freeze-3`](https://github.com/KnigguKniggu-droid/caveat-atlas/tree/engine-freeze-3) for the third) and ran the new set once.

- **30 of 34** times it said Different, it was right.
- **193 of 226** times it said Same, it was right.
- **30 of 131** real differences were found. It misses most of them, so no red does not mean no problem.

| Condition | Different, right | Same, right | Real differences found |
| --- | --- | --- | --- |
| Who or what | 13 of 13 | 64 of 70 | 13 of 32 |
| Method | 1 of 3 | 36 of 44 | 1 of 27 |
| Setting | 13 of 15 | 46 of 58 | 13 of 24 |
| Measure | 3 of 3 | 33 of 39 | 3 of 22 |
| Value | never said | 14 of 15 | 0 of 26 |

| | Different, right | Same, right | Found |
| --- | --- | --- | --- |
| First test, 42 claims | 12 of 13 | 66 of 80 | 12 of 47 |
| Second test, 42 claims | 8 of 9 | 60 of 70 | 8 of 39 |
| Third test, 45 claims | 10 of 12 | 67 of 76 | 10 of 45 |

Before the third test we made one rule stricter (see the Wikipedia part below) and wrote down when the new version would replace the old one. The old version ran on the third set too: it was right 10 of 17 times for Different and also found 10 of 45. After the third test we made one fix: a language pair such as English-to-German is no longer read as a place. The answers on all three sets stayed the same.

An AI assistant wrote the test claims and the answers. No outside expert has reviewed them, and real claims can be harder than ours.

Earlier versions ran once on two other sets. They were right 5 of 8 and then 7 of 8 times for Different, and 70 of 82 and then 83 of 90 times for Same. The second set had 25 real differences, and 7 were found. The new sets have more changed details in each claim, so they are harder.

**New rules that we left out.** Between the first two blind tests we wrote many new rules. On our own practice claims they found 75 of 108 real differences, against 36 for the old ones. In the second blind test they found 7 of 39. Before we ran the old rules on the same claims, we wrote down that the new ones had to find at least as many. The old rules found 8, so they stay in the app. The new rules had learned our practice claims.

**The right paper.** We asked for 192 random papers by DOI, and the app opened the right one every time. In a separate check it flagged 99 of 99 retracted papers and none of 171 normal ones. A later review of 72 more papers found 7 missing flags. We fixed the bug, and the live site then flagged those 7. All 1,039 figure and table captions that we could compare matched the text at PubMed Central. We then fixed how sections are named: on 76 of those papers, 4,269 of 4,271 sentences from introductions, discussions and end notes are now kept apart from the study's own methods and results (before: 4,088).

We also tested a stock AI model that labels a claim as supported or contradicted. On 340 public SciFact pairs it was right 215 times. When it said "contradicts", it was right 37 of 69 times. That is why this app never decides that a paper contradicts a claim.

**Random new papers.** A GitHub job, scheduled for every day, picks random open-access papers from 50 fields. Nobody chooses them. Each paper's own finding is the answer key: we check it as it is, then we change one thing. After we froze the rules, it ran five times on December 25, 2026, with 60 papers each time (runs [1](https://github.com/KnigguKniggu-droid/caveat-atlas/actions/runs/51833274529), [2](https://github.com/KnigguKniggu-droid/caveat-atlas/actions/runs/51837248030), [3](https://github.com/KnigguKniggu-droid/caveat-atlas/actions/runs/51838045606), [4](https://github.com/KnigguKniggu-droid/caveat-atlas/actions/runs/51844851588) and [5](https://github.com/KnigguKniggu-droid/caveat-atlas/actions/runs/51846758001)). All five together:

| Test | Right |
| --- | --- |
| The paper's own finding is not called Different | 299 of 300 |
| The paper's own finding is not called backwards | 299 of 300 |
| The direction is reversed, and the app warns | 51 of 61 |
| The finding is denied, and the app warns | 22 of 28 |
| The people or animals are swapped, and the app does not say Same | 42 of 45 |
| The claim goes to the wrong paper, and at most one condition says Same | 289 of 290 |

This test is easier than real claims, because each claim uses the paper's own words. Its first run caught 0 of 6 reversed claims, so we wrote a rule for them. Run it yourself while the app is running: `npm run fresh -- 10 1 http://localhost:3000`.

**Real sentences from Wikipedia.** Real claims are harder. We took 60 sentences from 54 Wikipedia articles, each with one cited paper in open full text, and checked them on the live site. Code picked the sentences, not a person. The app marked 72 conditions Same, 3 Different and 52 Not confirmed. Two AI readers judged all 3 Different marks and the one direction warning, and all 4 were wrong. In one case the app read "ill informed" as an illness. In two cases the paper was a review without results of its own. One reader also judged 40 of the Same marks: 35 fit the paper, 4 did not and 1 was unclear. No person has checked these verdicts.

On 120 sentences, 9 of the 10 Different marks came from one rule: "We found no test of that". It read words that only describe something else, such as "sleep" in "obstructive sleep apnea". The rule now needs a claim in which the word is what the verb acts on, such as "shrinks tumours". On 131 other Wikipedia sentences, which we did not use to write the change, the Different marks fell from 8 to 2. An AI assistant read the 6 that went away and judged all 6 false alarms. We then fixed one of the last two: the app had read "Children's Cancer Research Fund" as children.

**The graphics card switch.** It is optional and off by default. On one PC (Radeon RX 7900 XT, 30 practice claims, 150 rows) the middle check went from 932 ms to 112 ms. No mark changed, and 14 of 150 quotes changed. The first load took about 2.5 s longer. Our sealed test measured the processor version only, and we have not tried other graphics cards.

**The direction model.** We trained a small linear model (250 KB) to read whether a sentence says that an outcome went up, went down or did not change. It learned from labels that medical doctors gave to trial reports ([Evidence Inference 2.0](https://github.com/jayded/evidence-inference)). On 1,908 test passages that it never saw:

| | Our old rules | The model |
| --- | --- | --- |
| Direction stated, and right | 317 of 395 | 443 of 489 |
| Correct claims questioned by mistake | 42 of 1,137 | 32 of 1,137 |
| Opposite claims caught | 317 of 1,137 | 443 of 1,137 |

In the app the model must also find the right passage in the whole article. There its warnings were right 252 of 297 times, and the old rules were right 297 of 372 times. The model caught fewer opposite claims there (252 of 706, the rules 297 of 706) and questioned fewer correct claims (45 of 706, the rules 75 of 706). We changed small parts of the rules around the model after this test. A warning only asks you to read a sentence. It never changes a status.

**The sentence finder.** Two very small linear models choose which sentence to show when a condition stays "Not confirmed". We fitted them on our own 22 practice papers. They never set a status.

**The figure model.** We trained two small image models (MobileNetV4, 5 MB together) to name ten kinds of figure. The app uses the mean of their scores. This is version 3. We tested it once, on 390 panels from 290 papers that no version had seen. From the picture alone it named 227 and was right 217 times. It said "not sure" for the rest. 300 of these panels came from random draws, the others from searches for rarer kinds. On the random ones it was right 157 of 166 times. It never shows the name "scatter plot", because that name was wrong too often in earlier tests. An AI assistant labelled the panels.

The app also reads the caption. A small table of numbers adds the caption words to the image score. We fitted it on the captions of 520 training papers. When a picture has several panels, the caption can confirm or silence a name, but not replace it. On the same 390 panels, picture and caption together named 228 and were right 220 times. Version 1 with the caption named 212 and was right 203 times there.

## Quality gate

`npm run gate` checks that a change did not make the engine worse. It runs the engine on 108 practice claims about 36 papers and compares the result with the last record in `tests/sets/practice-record.json`. It fails when the engine finds fewer real differences, gives more wrong Different labels, gives fewer right Same labels, shows a quote that is not word for word in the paper, or takes more than three times as long. It lists each row that got worse. It runs in Node without a browser, and on every push.

The record of 25 December 2026: 35 of 108 real differences found, 35 of 37 Different labels right, 212 of 237 Same labels right. **This is not a measure of accuracy.** An AI assistant wrote the claims and the labels, and we tuned the rules on them. The numbers only show whether a change made something worse.

Run `npm run models` once before the first run. The gate reads each paper once from the public site and keeps it in `.gate/`, which is not in the repository. When a better engine passes, `npm run gate -- --record` writes the new record. It refuses to lower the record unless you add `--lower`.

## Limits

- **Different** does not mean that the claim is false or the paper is wrong. Another study may support the claim.
- **Same** does not mean that the result is true or the study is strong.
- The AI can choose the wrong sentence, including one about an earlier study. Read the quote in its place before you use it.
- It reads English text. It does not judge study quality, sample size, statistics or bias.
- Only open-access papers have full text here. For other papers it reads the abstract, and it says so. If you have the PDF, open it: up to 40 MB and 80 pages, with real text and not a scan.
- In 20 PDFs from 20 publishers, 93.1% of our service's sentences were found word for word. Some PDFs hide signs such as a minus. We show � there, so check those numbers in the PDF.
- Do not use it to grade a student, accuse an author or make a health decision.

## What is new

Caveat Atlas began as our entry to the STEM2Connect AI Hackathon, where it won Gold Tier. That version showed saved examples.

For SLAY HACKS we wrote a new app: the live check, the condition engine, the paper service, the comparison table, the draft check, the graph reader and the screen. We kept the name and the idea.

## AI tools we used

- **Claude Code**, with Claude Opus 5.6, wrote much of the code and the tests under our direction.
- **Google AI Mode** reviewed our plans and suggested features. The BibTeX reader and the bookmark came from its list.
- **ElevenLabs** made the voice, the music and the sound effects of our demo video.
- **Adaption** rewrote 1,200 made-up practice rows for us and made 200 new ones. It changed the answer in 340 of the 1,200, so we kept our own labels. The new rows showed us faults in our rules, such as "12 percent" not being read like "12%", and we fixed those. Its AutoScientist also trained a small language model (Qwen3.5-2B) on our rows. On the 42 blind-test claims, that model found 20 of 47 real differences and our rules found 12, but only 20 of its 65 Different labels were right. It is not in the app.

## Credits and licences

**AI models.** We use 8-bit ONNX copies. The optional graphics card switch uses 16-bit copies that we pack to the same size. The files are not in this repository. `engine/model-files.mjs` names the exact version of each one.

| Model | Job | Licence | Copy we use |
| --- | --- | --- | --- |
| [ms-marco-MiniLM-L6-v2](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2) by cross-encoder | Finds sentences | Apache-2.0. Trained on MS MARCO, which Microsoft offers for non-commercial research | [Xenova](https://huggingface.co/Xenova/ms-marco-MiniLM-L-6-v2) |
| [tinyroberta-squad2](https://huggingface.co/deepset/tinyroberta-squad2) by deepset | Picks exact words | CC BY 4.0. Trained on SQuAD 2.0 | [onnx-community](https://huggingface.co/onnx-community/tinyroberta-squad2-ONNX) |

The direction model learned from Evidence Inference 2.0: MIT License, Copyright (c) 2019 Eric Lehman, Jay DeYoung, Regina Barzilay, Byron C. Wallace. We ship numbers only, no article text.

The figure model started from MobileNetV4-small (timm weights, Apache-2.0). We used figure panels from 2,388 open-access papers with a CC BY or CC0 licence: 1,649 for training, 449 for tuning and 290 for the test. `public/trained/figure-kind-v3-papers.json` lists every paper. The caption table comes from the same training papers. We ship its numbers only, no caption text.

**Data.** Paper text comes from PubMed Central open data, NCBI BioC, [Europe PMC](https://europepmc.org), [OpenAlex](https://openalex.org), [arXiv](https://arxiv.org) and the open journals of [Copernicus Publications](https://publications.copernicus.org). From arXiv, we show full text only when the authors chose a Creative Commons licence. [Crossref](https://www.crossref.org) finds the DOI for a title. Each paper keeps its own licence. [SciFact](https://github.com/allenai/scifact) by the Allen Institute for AI (CC BY-NC 2.0) was used for testing only and is not in this repository.

**Papers saved as examples** in `public/examples/`, all CC BY:

- Van der Weel and Van der Meer, Frontiers in Psychology, [10.3389/fpsyg.2023.1219945](https://doi.org/10.3389/fpsyg.2023.1219945)
- Moro and others, Journal of Translational Medicine, [10.1186/s12967-016-1044-0](https://doi.org/10.1186/s12967-016-1044-0)
- Ratnayake and others, Scientific Reports, [10.1038/s41598-018-28254-8](https://doi.org/10.1038/s41598-018-28254-8)
- Skowronek, Seifert and Lindberg, Scientific Reports, [10.1038/s41598-023-36256-4](https://doi.org/10.1038/s41598-023-36256-4)
- Rogowsky, Calhoun and Tallal, Frontiers in Psychology, [10.3389/fpsyg.2020.00164](https://doi.org/10.3389/fpsyg.2020.00164). `public/figures/learning-styles-fig1.jpg` is a figure from this paper.

**Software.** ONNX Runtime Web, Next.js and React: MIT. Hugging Face Tokenizers: Apache-2.0. PDF.js by Mozilla (pdfjs-dist 6.5.438): Apache-2.0, unmodified, licence at `/vendor/pdfjs-6.5.438/LICENSE`.

**Fonts.** Bricolage Grotesque and STIX Two Text: SIL Open Font License 1.1.

This project is not connected with or approved by any author, journal or database named here.

**Our own code:** MIT, see [LICENSE](LICENSE). The models, fonts and papers above keep their own licences.
