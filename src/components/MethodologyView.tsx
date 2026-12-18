export function MethodologyView() {
  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6 max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Wie CodeTrace Plagiate und strukturelle Kopien erkennt
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Reine Textsuche scheitert, sobald Variablen umbenannt, Kommentare gelöscht oder Einrückungen verändert werden. CodeTrace kombiniert zwei Echtzeit-Suchquellen mit einer vierstufigen algorithmischen Ähnlichkeitsprüfung.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="text-xs font-medium text-slate-500">01. Google Search Grounding</div>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Web-Index & Dokumentationen</h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Über das serverseitige Google Search Grounding werden StackOverflow-Threads, Tutorials, Blogs, Gists und indizierte GitHub-Dateien abgefragt. Dabei bleiben API-Schlüssel strikt auf dem Server und werden niemals an den Browser übertragen.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="text-xs font-medium text-slate-500">02. GitHub-API & Raw-Verifikation</div>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Direkter Quelltext-Abgleich</h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Gefundene GitHub- und Gist-Treffer werden über eine strikte Host-Allowlist (raw.githubusercontent.com, gist.githubusercontent.com) geladen. Ist ein GITHUB_TOKEN hinterlegt, wird zusätzlich die offizielle GitHub Code Search API abgefragt.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="text-xs font-medium text-slate-500">03. 4-Gram-Struktur-Fingerprinting</div>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Erkennung umbenannter Variablen</h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Vor dem Vergleich werden Bezeichner in ein kanonisches Schema ($V0, $V1, $NUM) überführt, während Schlüsselwörter und Operatoren erhalten bleiben. Über 4-Token-Shingles (Jaccard-Index) werden auch umgeschriebene Kopien erkannt.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="text-xs font-medium text-slate-500">04. Sliding-Window & LCS-Diff</div>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Präzise Block-Lokalisierung</h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Statt ein 20-Zeilen-Snippet gegen eine 600-Zeilen-Datei zu verwässern, sucht ein Sliding-Window-Algorithmus den Abschnitt mit der höchsten Überlappung und erzeugt per Longest Common Subsequence (LCS) einen exakten Zeilen-Diff.
          </p>
        </section>
      </div>
    </div>
  );
}
