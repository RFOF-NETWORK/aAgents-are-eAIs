export const PYTHON_REQUIREMENTS = `google-genai>=1.0.0
requests>=2.32.0`;

export const PYTHON_SCANNER_SCRIPT = `#!/usr/bin/env python3
"""
CodeTrace Agent CLI — Autonomer KI-Agent für Code-Plagiat-Analysen (Google Search + GitHub API).
Copyright (c) 2026 @RFOF-NETEORK
Voraussetzungen:
  pip install google-genai requests
Umgebungsvariablen:
  export GEMINI_API_KEY="dein_gemini_api_key"
  export GITHUB_TOKEN="optional_dein_github_pat"
"""

import os
import re
import sys
import difflib
from typing import Dict, List, Set
import requests
from google import genai
from google.genai import types


KEYWORDS = {
    "def", "class", "return", "import", "from", "if", "else", "elif", "for",
    "while", "in", "not", "and", "or", "try", "except", "with", "as",
    "function", "const", "let", "var", "export", "async", "await", "public",
    "private", "static", "void", "int", "string", "true", "false", "null",
}


def tokenize(code: str) -> List[str]:
    return re.findall(r"[A-Za-z_][A-Za-z0-9_]*|\\d+|==|!=|<=|>=|[{}()\\[\\].,:;+\\-*/]", code)


def normalize_structure(tokens: List[str]) -> List[str]:
    mapping: Dict[str, str] = {}
    out: List[str] = []
    for tok in tokens:
        low = tok.lower()
        if low in KEYWORDS:
            out.append(low)
        elif tok.isdigit():
            out.append("$NUM")
        elif re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", tok):
            if tok not in mapping:
                mapping[tok] = f"$V{len(mapping)}"
            out.append(mapping[tok])
        else:
            out.append(tok)
    return out


def kgrams(tokens: List[str], k: int = 4) -> Set[str]:
    if len(tokens) < k:
        return {" ".join(tokens)} if tokens else set()
    return {" ".join(tokens[i : i + k]) for i in range(len(tokens) - k + 1)}


def compute_similarity(snippet: str, candidate: str) -> float:
    seq_ratio = difflib.SequenceMatcher(None, snippet.strip(), candidate.strip()).ratio()
    g1 = kgrams(normalize_structure(tokenize(snippet)))
    g2 = kgrams(normalize_structure(tokenize(candidate)))
    jaccard = len(g1 & g2) / len(g1 | g2) if (g1 or g2) else 0.0
    return round((seq_ratio * 0.55 + jaccard * 0.45) * 100, 1)


def build_tools(target_snippet: str):
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    headers = {"User-Agent": "CodeTrace-Agent-CLI/1.0"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    def search_github_repositories(query: str) -> dict:
        """Durchsucht öffentliche GitHub-Repositories nach Stichwörtern."""
        print(f"  [Tool] search_github_repositories({query!r})")
        resp = requests.get(
            "https://api.github.com/search/repositories",
            params={"q": query[:60], "per_page": 5},
            headers=headers,
            timeout=8,
        )
        if not resp.ok:
            return {"error": f"HTTP {resp.status_code}"}
        items = resp.json().get("items", [])
        return {
            "repos": [
                {"full_name": r["full_name"], "url": r["html_url"], "description": r.get("description")}
                for r in items
            ]
        }

    def search_github_code(query: str) -> dict:
        """Durchsucht den GitHub-Code-Index (/search/code), falls GITHUB_TOKEN gesetzt ist."""
        print(f"  [Tool] search_github_code({query!r})")
        if not token:
            return {"error": "GITHUB_TOKEN nicht gesetzt"}
        h = {**headers, "Accept": "application/vnd.github.text-match+json"}
        resp = requests.get(
            "https://api.github.com/search/code",
            params={"q": query[:80], "per_page": 5},
            headers=h,
            timeout=8,
        )
        if not resp.ok:
            return {"error": f"HTTP {resp.status_code}"}
        return {
            "items": [
                {"repo": i["repository"]["full_name"], "path": i["path"], "url": i["html_url"]}
                for i in resp.json().get("items", [])
            ]
        }

    def inspect_github_source(blob_url: str) -> dict:
        """Lädt eine GitHub-Blob-URL und berechnet die strukturelle Ähnlichkeit."""
        print(f"  [Tool] inspect_github_source({blob_url})")
        if not blob_url.startswith("https://github.com/") or "/blob/" not in blob_url:
            return {"error": "Nur https://github.com/.../blob/... URLs unterstützt."}
        raw_url = blob_url.replace("https://github.com/", "https://raw.githubusercontent.com/").replace("/blob/", "/")
        resp = requests.get(raw_url, timeout=8)
        if not resp.ok:
            return {"error": f"HTTP {resp.status_code}"}
        score = compute_similarity(target_snippet, resp.text)
        return {"similarity_percent": score, "url": blob_url}

    return [search_github_repositories, search_github_code, inspect_github_source]


def run_agent(snippet: str) -> None:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY ist nicht gesetzt.")

    client = genai.Client(api_key=api_key)
    custom_tools = build_tools(snippet)
    chat = client.chats.create(
        model="gemini-4-hydrogen",
        config=types.GenerateContentConfig(
            system_instruction=(
                "Du bist ein autonomer Code-Plagiat-Agent. Nutze Google Search sowie die GitHub-Tools, "
                "um identischen oder umgeschriebenen Code zu finden. Prüfe gefundene GitHub-Blob-URLs mit "
                "inspect_github_source und erstelle ein klares deutsches Gutachten."
            ),
            tools=[types.Tool(google_search=types.GoogleSearch()), *custom_tools],
        ),
    )

    print("\\n[Agent] Starte autonome Recherche...\\n")
    response = chat.send_message(
        f"Prüfe dieses Code-Snippet auf Plagiate im Internet und auf GitHub:\\n\\n\`\`\`\\n{snippet[:4000]}\\n\`\`\`"
    )
    print("\\n=== AGENT-GUTACHTEN ===")
    print(response.text or "")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        with open(sys.argv[1], "r", encoding="utf-8") as fh:
            code_input = fh.read()
    else:
        print("Code-Snippet eingeben (Ctrl+D / Ctrl+Z zum Starten):")
        code_input = sys.stdin.read()

    if len(code_input.strip()) < 15:
        print("Fehler: Mindestens 15 Zeichen eingeben.", file=sys.stderr)
        sys.exit(1)

    run_agent(code_input)
`;
