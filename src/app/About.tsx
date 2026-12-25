import { DAILY, REJECTED, SEALED, STRICTER, TEST, WIKIPEDIA } from './numbers';

const of = (a: number, b: number) => (b ? `${a} of ${b}` : 'never said');

export function About() {
  return (
    <>
      <section className="about" id="how" aria-labelledby="how-title">
        <h2 id="how-title">What the AI does, and what it may not do</h2>
        <ol className="how">
          <li><b>AI ranks the sentences.</b> A small language model on your device finds the lines of the paper that deal with your claim.</li>
          <li><b>AI picks the words.</b> A second model marks the exact words to show, such as who took part.</li>
          <li><b>Rules decide.</b> Written rules, not the AI, say Same or Different. Unclear cases become Not confirmed.</li>
          <li><b>Code checks the quote.</b> A quote that is not in the paper word for word is thrown away.</li>
        </ol>
      </section>

      <section className="about accuracy" id="accuracy" aria-labelledby="accuracy-title">
        <h2 id="accuracy-title">How often is it right?</h2>
        <div className="counts">
          <p><b>{of(...SEALED.different)}</b> times it said Different, it was right.</p>
          <p><b>{of(...SEALED.same)}</b> times it said Same, it was right.</p>
          <p><b>{of(...SEALED.found)}</b> real differences were found. It misses most of them, so no red does not mean no problem.</p>
        </div>
        <div className="columns">
          <div>
            <p>We tested it blind three times, on {SEALED.claims} new claims about {SEALED.papers} open-access papers. Each time we froze the engine first and ran the new set once. An AI assistant wrote the test claims and the answers. No outside expert has reviewed them, and real claims can be harder than ours.</p>
            <p>Earlier versions ran once on two other sets. They were right 5 of 8 and then 7 of 8 times for Different, and 70 of 82 and then 83 of 90 times for Same. The new sets have more changed details in each claim, so they are harder.</p>
            <p><b>We also tried new rules, and left them out.</b> On our own practice claims they found {of(...REJECTED.practice)} real differences. In the second blind test they found only {of(...REJECTED.sealed)}, and the old rules found {of(...REJECTED.old)}. They had learned our practice claims, so the old rules stay.</p>
            <h3>Two mistakes it still makes</h3>
            <p>Claim: leafy parts of Paris were cooler &ldquo;during the 2022 heatwaves&rdquo;. It says Same for the setting, because the year fits. The study was in London.</p>
            <p>Claim: &ldquo;an experiment that cut screen time&rdquo; made young children happier. It says Same, because the paper is about screen time. It was one survey, not an experiment.</p>
          </div>
          <div>
            <table>
              <caption>All three blind tests by condition</caption>
              <thead><tr><th scope="col">Condition</th><th scope="col">Different, right</th><th scope="col">Same, right</th><th scope="col">Real differences found</th></tr></thead>
              <tbody>{TEST.map(([name, a, b, c, d, e, f]) => <tr key={name}><th scope="row">{name}</th><td>{of(a, b)}</td><td>{of(c, d)}</td><td>{of(e, f)}</td></tr>)}</tbody>
            </table>
            <table>
              <caption>{DAILY.papers} random new papers, one change at a time</caption>
              <thead><tr><th scope="col">Four runs on December 25, 2026</th><th scope="col">Passed</th></tr></thead>
              <tbody>{DAILY.rows.map(([name, right, all]) => <tr key={name}><th scope="row">{name}</th><td>{right} of {all}</td></tr>)}</tbody>
            </table>
            <p>A <a href="https://github.com/KnigguKniggu-droid/caveat-atlas/actions/workflows/upkeep.yml">GitHub job</a> is scheduled every day, with papers that nobody picks. Each paper&rsquo;s own finding is the answer key, so these claims are easier than real ones.</p>
            <p><b>Real sentences are harder.</b> We checked {WIKIPEDIA.sentences} sentences from {WIKIPEDIA.articles} Wikipedia articles against the paper each one cites. The app said Different {WIKIPEDIA.different} times, and two AI readers judged all {WIKIPEDIA.different} wrong. For example, it read &ldquo;ill informed&rdquo; as an illness. One reader also judged {WIKIPEDIA.sameRead} of its Same marks: {WIKIPEDIA.sameRight} fit the paper. Most false alarms came from one rule, so we made it stricter. On {WIKIPEDIA.others} other Wikipedia sentences, the Different marks then fell from {WIKIPEDIA.before} to {WIKIPEDIA.after}. In our third blind test, Different was right {of(...STRICTER.after)} times with the stricter rule and {of(...STRICTER.before)} times without it. Always read the quote.</p>
          </div>
        </div>
        <h3 className="wide">Models we tested</h3>
        <div className="trio four">
          <p><b>Our own direction model.</b> It learned from labels that medical doctors gave to trial reports. On 1,908 passages it never saw, the directions it stated were right 443 of 489 times. Our old rules were right 317 of 395 times. In the app it must also find the passage: there, its warnings were right 252 of 297 times.</p>
          <p><b>A stock model that labels claims.</b> On 340 public SciFact pairs it was right 215 times. When it said &ldquo;contradicts&rdquo;, it was right 37 of 69 times. That is why this app never decides that a paper contradicts a claim.</p>
          <p><b>Our own claim model.</b> On 125 new claims, written by an AI assistant, it answered 50 and was right 48 times. On a second set it backed 15 of 30 claims that had one wrong detail, so we left it out.</p>
          <p><b>Our own figure model.</b> On 390 panels from 290 papers it never saw, it named 227 from the picture alone and was right 217 times. The app also reads the caption: picture and caption together named 228 and were right 220 times. It stays silent on the rest, and it never says &ldquo;scatter plot&rdquo;, because that name was wrong too often in earlier tests.</p>
        </div>
      </section>

      <section className="about" id="limits" aria-labelledby="limits-title">
        <h2 id="limits-title">What a result means, and what it does not</h2>
        <div className="columns">
          <div>
            <p><b>Different:</b> the sentence we quote describes something other than your claim. It does not mean the claim is false, the paper is wrong or anyone made a mistake. Another study may support the claim.</p>
            <p><b>Same:</b> the words for that condition match. It does not mean the result is true or the study is strong.</p>
            <p><b>Not confirmed:</b> we did not find a clear sentence in the text we read. The paper may still state it.</p>
          </div>
          <div>
            <p>The AI can choose the wrong sentence, including one about an earlier study. Read the quote in its place before you use it.</p>
            <p>It reads English text. It does not judge study quality, sample size, statistics or bias. Sometimes only the abstract is open, and we say so.</p>
            <p>The graph reader gives estimates from pixels. It found every bar in 17 of 25 test charts, and 213 of those 223 values were inside its range. Compare the marks with the chart.</p>
            <p>Do not use it to grade a student, accuse an author or make a health decision.</p>
          </div>
        </div>
        <h3>Your data</h3>
        <p className="wide">The AI runs in your browser. When you check one paper, or a draft, your words and any pasted text stay on your device; our server receives only the DOI or PMC number, or the title of a reference that has no DOI, and asks the open databases for the paper. A PDF that you open is read in your browser. The file and its text are never sent. When you press &ldquo;Find papers for this claim&rdquo;, the claim goes through our server to Europe PMC, OpenAlex, arXiv, DOAJ and ERIC. Our host may log requests and IP addresses. We have no accounts, no analytics and no database. A link you copy contains your claim.</p>
      </section>

      <footer className="about credits" id="credits" aria-labelledby="credits-title">
        <h2 id="credits-title">Credits</h2>
        <div className="columns">
          <div>
            <h3>What is new</h3>
            <p>Caveat Atlas began as our entry to the STEM2Connect AI Hackathon, where it won Gold Tier. That version showed saved examples. For SLAY HACKS we wrote a new app: the live check, the condition engine, the paper service, the comparison table, the draft check, the graph reader with its image model, and this screen. We kept the name and the idea. AI coding assistants wrote much of the code under our direction.</p>
            <h3>Papers and data</h3>
            <p>PubMed Central open data, NCBI BioC, <a href="https://europepmc.org">Europe PMC</a> and <a href="https://openalex.org">OpenAlex</a>, <a href="https://arxiv.org">arXiv</a> and Copernicus Publications. The paper search also asks arXiv, <a href="https://doaj.org">DOAJ</a> and <a href="https://eric.ed.gov">ERIC</a>. Crossref finds the DOI for a title. Each paper keeps its own licence, shown above its text. SciFact, by the Allen Institute for AI, was used for testing only.</p>
          </div>
          <div>
            <h3>AI models</h3>
            <p>Finding sentences: <a href="https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2">ms-marco-MiniLM-L-6-v2</a> by cross-encoder, Apache-2.0, trained on MS MARCO, which Microsoft offers for non-commercial research. ONNX copy by Xenova.</p>
            <p>Picking exact words: <a href="https://huggingface.co/deepset/tinyroberta-squad2">tinyroberta-squad2</a> by deepset, CC BY 4.0, trained on SQuAD 2.0. ONNX copy by onnx-community.</p>
            <p>Naming figures: our own model, trained from MobileNetV4-small (timm, Apache-2.0). Training, tuning and test used panels from <a href="/trained/figure-kind-v3-papers.json">2,388 open-access papers</a>, CC BY or CC0.</p>
            <p>Written rules, not the AI, decide Same or Different.</p>
            <h3>Software and fonts</h3>
            <p>ONNX Runtime Web, Next.js and React, MIT. Hugging Face Tokenizers, Apache-2.0. <a href="/vendor/pdfjs-6.5.438/LICENSE">PDF.js</a> by Mozilla, Apache-2.0. Bricolage Grotesque and STIX Two Text, SIL Open Font License 1.1.</p>
            <p>This project is not connected with or approved by any author, journal or database named here.</p>
          </div>
        </div>
      </footer>
    </>
  );
}
