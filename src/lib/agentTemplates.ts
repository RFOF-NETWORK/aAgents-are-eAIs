import type { CustomAgentProfile } from '../types/scanner';

export const AGENTS_STORAGE_KEY = 'codetrace_agents_v1';

export const BUILTIN_AGENTS: CustomAgentProfile[] = [
  {
    id: 'system-aagent',
    name: 'aAgent',
    description:
      'Offizieller System-Agent von CodeTrace (@RFOF-NETWORK) mit eigener Sub-Site für Schreiben, Codieren, Deployen, Pushen, Pullen, Mergen und Verbinden.',
    systemPrompt:
      'Du bist aAgent, der System-Agent von CodeTrace. Unterstütze beim Schreiben, Codieren, Git-Workflows (Push, Pull, Merge), Cloud-Deployment und forensischer Plagiatsprüfung über Serverfull und Serverless.',
    defaultSourceMode: 'all',
    thinkingDepth: 'MEDIUM',
    maxTurns: 5,
    tools: {
      googleSearch: true,
      githubCodeSearch: true,
      githubRepoExplorer: true,
      rawSourceInspect: true,
    },
    isBuiltin: true,
    authorUsername: '@RFOF-NETWORK',
    category: 'cloud-auth',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'codetrace-forensics',
    name: 'CodeTrace Plagiat-Forensiker',
    description:
      'Ausgewogener Standard-Agent für Web- & GitHub-Quellenprüfung mit exaktem Raw-Diff und Rückfrage-Chat.',
    systemPrompt:
      'Führe eine ausgewogene forensische Code-Plagiatsprüfung durch. Suche charakteristische Funktionsnamen, Implementierungsmuster und Kommentare sowohl auf GitHub als auch im offenen Web. Verifiziere gefundene Blob-URLs stets über inspect_github_source und liefere ein klares Gutachten mit Quellenangaben.',
    defaultSourceMode: 'all',
    thinkingDepth: 'LOW',
    maxTurns: 5,
    tools: {
      googleSearch: true,
      githubCodeSearch: true,
      githubRepoExplorer: true,
      rawSourceInspect: true,
    },
    isBuiltin: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'license-compliance-guardian',
    name: 'Lizenz- & Open-Source-Wächter',
    description:
      'Spezialisiert auf GitHub-Repositories, Dateibäume und die Nachverfolgung möglicher Open-Source-Herkunft.',
    systemPrompt:
      'Untersuche den Code vorrangig auf Herkunft aus öffentlichen Open-Source-Repositories (insbesondere GitHub & Gists). Achte auf charakteristische Modul-, Header- oder Hilfsfunktionen, prüfe Repository-Dateibäume via list_repo_files und dokumentiere die exakten Originalpfade sowie mögliche Lizenzhinweise.',
    defaultSourceMode: 'github',
    thinkingDepth: 'MEDIUM',
    maxTurns: 5,
    tools: {
      googleSearch: true,
      githubCodeSearch: true,
      githubRepoExplorer: true,
      rawSourceInspect: true,
    },
    isBuiltin: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'algorithm-refactoring-scout',
    name: 'Algorithmus- & Refactoring-Scout',
    description:
      'Erkennt auch umbenannte Variablen und refaktorierte Logik durch höhere Denk-Tiefe und abstrahierte Such queries.',
    systemPrompt:
      'Analysiere den Code tiefgehend auf algorithmische Grundstruktur, Kontrollfluss und Datenstrukturen – unabhängig von umbenannten Variablen oder Formatierung. Nutze abstrahierte Suchbegriffe für den zugrunde liegenden Algorithmus auf StackOverflow, Dokumentationen, Blogs und GitHub.',
    defaultSourceMode: 'all',
    thinkingDepth: 'HIGH',
    maxTurns: 6,
    tools: {
      googleSearch: true,
      githubCodeSearch: true,
      githubRepoExplorer: true,
      rawSourceInspect: true,
    },
    isBuiltin: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export function slugifyAgentFilename(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'custom_agent';
}

function pyEscape(value: string): string {
  return JSON.stringify(value);
}

export function buildPythonAgentScript(agent: CustomAgentProfile): string {
  const slug = slugifyAgentFilename(agent.name);
  const depthMap: Record<CustomAgentProfile['thinkingDepth'], string> = {
    LOW: 'LOW',
    MEDIUM: 'MEDIUM',
    HIGH: 'HIGH',
  };

  return `#!/usr/bin/env python3
"""
${agent.name} — Generiert vom CodeTrace Agent Launchpad
Copyright (c) 2026 @RFOF-NETEORK
Beschreibung: ${agent.description || 'Benutzerdefinierter KI-Code-Analyse-Agent'}
Thinking-Tiefe: ${depthMap[agent.thinkingDepth]} | Max. Zyklen: ${agent.maxTurns}

Ausführung:
  pip install google-genai requests
  export GEMINI_API_KEY="dein-gemini-api-key"
  export GITHUB_TOKEN="ghp_..."  # Optional für GitHub Code Search
  python agent_${slug}.py pfad/zur/datei.py
"""

from __future__ import annotations

import difflib
import json
import os
import sys
from typing import Any
from urllib.parse import quote

import requests
from google import genai
from google.genai import types

AGENT_NAME = ${pyEscape(agent.name)}
SYSTEM_MISSION = ${pyEscape(agent.systemPrompt || 'Analysiere den übergebenen Code auf Web- und GitHub-Quellen.')}
ENABLE_GOOGLE_SEARCH = ${agent.tools.googleSearch ? 'True' : 'False'}
ENABLE_GITHUB_CODE_SEARCH = ${agent.tools.githubCodeSearch ? 'True' : 'False'}
ENABLE_GITHUB_REPO_EXPLORER = ${agent.tools.githubRepoExplorer ? 'True' : 'False'}
ENABLE_RAW_INSPECT = ${agent.tools.rawSourceInspect ? 'True' : 'False'}
MAX_TURNS = ${Math.max(2, Math.min(6, agent.maxTurns))}


def github_headers() -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "codetrace-agent-${slug}",
    }
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def search_github_code(query: str) -> dict[str, Any]:
    """Durchsucht den globalen GitHub Code-Index (benötigt GITHUB_TOKEN)."""
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token:
        return {"error": "GITHUB_TOKEN nicht gesetzt. Nutze search_github_repositories oder Google Search."}
    resp = requests.get(
        f"https://api.github.com/search/code?q={quote(query)}&per_page=6",
        headers=github_headers(),
        timeout=15,
    )
    if not resp.ok:
        return {"error": f"GitHub HTTP {resp.status_code}"}
    items = resp.json().get("items", [])
    return {
        "results": [
            {
                "name": it.get("name"),
                "path": it.get("path"),
                "repo": (it.get("repository") or {}).get("full_name"),
                "url": it.get("html_url"),
            }
            for it in items
        ]
    }


def search_github_repositories(query: str) -> dict[str, Any]:
    """Sucht öffentliche GitHub-Repositories ohne zwingenden Token."""
    resp = requests.get(
        f"https://api.github.com/search/repositories?q={quote(query)}&per_page=6",
        headers=github_headers(),
        timeout=15,
    )
    if not resp.ok:
        return {"error": f"GitHub HTTP {resp.status_code}"}
    items = resp.json().get("items", [])
    return {
        "repositories": [
            {
                "full_name": it.get("full_name"),
                "url": it.get("html_url"),
                "stars": it.get("stargazers_count"),
                "description": it.get("description"),
            }
            for it in items
        ]
    }


def inspect_github_source(url: str, target_snippet: str) -> dict[str, Any]:
    """Lädt eine GitHub-Blob- oder Raw-Datei herunter und berechnet die Sequenzähnlichkeit."""
    raw_url = url
    if "github.com/" in url and "/blob/" in url:
        raw_url = url.replace("https://github.com/", "https://raw.githubusercontent.com/").replace("/blob/", "/", 1)
    if not raw_url.startswith(("https://raw.githubusercontent.com/", "https://gist.githubusercontent.com/")):
        return {"error": "Nur allowlistete GitHub/Gist-Raw-URLs erlaubt."}

    resp = requests.get(raw_url, timeout=15)
    if not resp.ok:
        return {"error": f"Download fehlgeschlagen ({resp.status_code})"}

    remote_text = resp.text[:15000]
    ratio = round(difflib.SequenceMatcher(None, target_snippet.strip(), remote_text.strip()).ratio() * 100, 1)
    return {
        "url": url,
        "similarity_percent": ratio,
        "preview": remote_text[:600],
    }


def run_agent(code_snippet: str) -> None:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("Fehler: GEMINI_API_KEY fehlt.", file=sys.stderr)
        sys.exit(1)

    client = genai.Client(api_key=api_key)
    tools: list[Any] = []
    if ENABLE_GOOGLE_SEARCH:
        tools.append({"google_search": {}})
    if ENABLE_GITHUB_CODE_SEARCH:
        tools.append(search_github_code)
    if ENABLE_GITHUB_REPO_EXPLORER:
        tools.append(search_github_repositories)

    def inspect_tool(url: str) -> dict[str, Any]:
        return inspect_github_source(url, code_snippet)

    if ENABLE_RAW_INSPECT:
        tools.append(inspect_tool)

    instruction = (
        f"Du bist '{AGENT_NAME}'.\\n"
        f"Mission:\\n{SYSTEM_MISSION}\\n"
        "Antworte präzise auf Deutsch und nenne ausschließlich real gefundene Quellen."
    )

    chat = client.chats.create(
        model="gemini-4-hydrogen",
        config=types.GenerateContentConfig(
            system_instruction=instruction,
            tools=tools or None,
            thinking_config=types.ThinkingConfig(thinking_level="${depthMap[agent.thinkingDepth]}"),
        ),
    )

    print(f"Starte Agent: {AGENT_NAME} (max. {MAX_TURNS} Zyklen)...")
    response = chat.send_message(
        f"Analysiere folgendes Code-Snippet:\\n\\n\`\`\`\\n{code_snippet[:4500]}\\n\`\`\`"
    )
    print("\\n--- Gutachten ---")
    print(response.text or "Keine Textantwort erhalten.")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        with open(sys.argv[1], "r", encoding="utf-8") as fh:
            snippet = fh.read()
    else:
        print("Code einfügen (Ende mit Ctrl+D / Ctrl+Z):")
        snippet = sys.stdin.read()

    if len(snippet.strip()) < 15:
        print("Bitte mindestens 15 Zeichen Code übergeben.", file=sys.stderr)
        sys.exit(1)

    run_agent(snippet)
`;
}
