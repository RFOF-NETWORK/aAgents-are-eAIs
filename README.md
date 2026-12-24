# CodeTrace & aAgent Ecosystem · RFOF-NETWORK

Code-Plagiat-Scanner für Web und GitHub mit Google Search Grounding, Post-Quantum-Blockchain (`#0..#5` deterministische Genesis-Kette + Live-Anker), AES-GCM-Sicherheits-Tresor, autonomem 24/7-Evolutions-Ticker und **nicht-invasiver Full-Stack Multi-Repo Federation Bridge**.

## Verknüpfte Repositories (CLI-Übersicht — Original-Code & CLIs bleiben unverändert)

Alle externen Repositories werden **ohne Eingriff in deren eigene CLIs oder Quellcodes** über die Adapter-Brücke in **`RFOF-NETWORK/aAgents-are-eAIs`** gekoppelt:

```bash
# Zentrale Full-Stack Hub-Plattform & Backend-Brücke
gh repo clone RFOF-NETWORK/aAgents-are-eAIs

# Angebundene Ökosystem-Repositories (Adapter-Anbindung, Quellcodes unverändert)
gh repo clone RFOF-NETWORK/TON-Coin
gh repo clone RFOF-NETWORK/TGRAM
gh repo clone RFOF-NETWORK/SAI
gh repo clone RFOF-NETWORK/cell-cloud-storage
```

## Full-Stack Architektur & Backend-Verknüpfung

```text
                       ┌─────────────────────────────────────────────┐
                       │   RFOF-NETWORK/aAgents-are-eAIs (Hub)       │
                       │   Serverfull (/api/*) + Serverless          │
                       │   (/serverless/api/*) + GitHub Pages Mirror │
                       └──────────────────┬──────────────────────────┘
                                          │ Non-Invasive Adapter Bridge
                                          │ (/api/federation/repos)
        ┌───────────────────┬─────────────┴───────┬───────────────────────┐
        ▼                   ▼                     ▼                       ▼
  TON-Coin dApp      TGRAM Mini-App & OS       SAI Core           cell-cloud-storage
  (contracts/,       (tgram-cli.sh,            (privat/öffentlich (Storage-Adapter,
   wrappers-ts/,      api/rfof.js 16-Box,       via GITHUB_TOKEN   gekoppelt mit
   api/profile.py)    api/_cells.js,            / X-GitHub-Token)  TGRAM api/_cells.js)
                      api/_tonproof.js)
```

### Föderierte Repos & Adapter-Zuordnung

| Repository | CLI-Befehl | Live-Frontend / Status | Hub-Bridge Endpunkte | Nicht-invasiver Kopplungsmodus |
| --- | --- | --- | --- | --- |
| `RFOF-NETWORK/aAgents-are-eAIs` | `gh repo clone RFOF-NETWORK/aAgents-are-eAIs` | `https://rfof-network.github.io/aAgents-are-eAIs/` | `/api/federation/repos/aAgents-are-eAIs` | Full-Stack Hub, Dual-Cloud Router (`/api/*` + `/serverless/api/*`), PQC-Ledger & Snapshot-Mirror |
| `RFOF-NETWORK/TON-Coin` | `gh repo clone RFOF-NETWORK/TON-Coin` | `https://rfof-network.github.io/TON-Coin/` | `/api/federation/repos/TON-Coin` | Read-Only Adapter auf `contracts/`, `wrappers-ts/`, `api/profile.py` & Pages-Health |
| `RFOF-NETWORK/TGRAM` | `gh repo clone RFOF-NETWORK/TGRAM` | `https://rfof-network.github.io/TGRAM/` | `/api/federation/repos/TGRAM` | Read-Only Adapter auf `tgram-cli.sh`, 16-Socket `api/rfof.js`, `api/_cells.js`, `api/_tonproof.js` |
| `RFOF-NETWORK/SAI` | `gh repo clone RFOF-NETWORK/SAI` | Token-geschützt / Privat | `/api/federation/repos/SAI` | Token-fähiger Adapter (`GITHUB_TOKEN` serverseitig oder `X-GitHub-Token`) |
| `RFOF-NETWORK/cell-cloud-storage` | `gh repo clone RFOF-NETWORK/cell-cloud-storage` | Token-geschützt / Privat | `/api/federation/repos/cell-cloud-storage` | Token-fähiger Storage-Adapter, konzeptionell verknüpft mit `TGRAM/api/_cells.js` |

### Veröffentlichte Backend-Endpunkte (Serverfull & Serverless identisch)

- `GET /api/health` · `GET /serverless/api/health` — Live-Health inkl. `capabilities` (`federation`, `auth`, `sessions`, `scan-agent`, `targets-search`).
- `GET /api/federation/repos` · `GET /serverless/api/federation/repos` — Live-Status, Root-Dateistruktur, erkannte `api/*`-Module und Pages-Erreichbarkeit aller 5 Repos (optional `?refresh=true`).
- `GET /api/federation/repos/:repoId` — Einzeldurchsicht für ein freigegebenes Repository (`aAgents-are-eAIs`, `TON-Coin`, `TGRAM`, `SAI`, `cell-cloud-storage`).
- `GET /api/chain?network=mainnet|testnet` · `GET /api/chain/topology` — Deterministische Genesis-/System-Blöcke `#0..#5` sowie Live-Chain-Zustand für Admin (`@RFOF-NETWORK` als Admin & User), System-Agent (`aAgent`) und User-Agents.
- `POST /api/sync/reconcile` — Führt lokal gepufferte Browser-Mirror-Blöcke (z. B. von GitHub Pages) deterministisch mit dem globalen PQC-Ledger zusammen.

### GitHub Pages & Parallele Frontends

- **Bidirektionales Login ↔ Connect:** Login und Connect laufen parallel nebeneinander; Anmelden verbindet automatisch die Cloud, Verbinden meldet automatisch an (über eingegebene Daten, gespeicherte Session oder System-Wallet).
- **Live Backend-URL & Prüfung:** Auf statischen Hosts wie GitHub Pages lässt sich eine aktive Cloud-URL per `?api=https://...` oder direkt im Connect-Panel hinterlegen (`URL speichern & prüfen` validiert `/api/health` und `/serverless/api/health` automatisch ohne doppeltes `/serverless`).
- **Global-Snapshot Mirror:** Falls die Shared-App-URL (`ais-pre-...`) vor dem ersten Publish/Share noch HTTP 404 liefert, zeigt GitHub Pages konsistent den synchronisierten Global-Snapshot inkl. deterministischer Foundation-Blöcke `#0..#5`.

## Features
- **Dualer Auth- & Account-Modus:** Haupt-Account (`@RFOF-NETWORK`), verknüpfte Notfall-Wiederherstellung (`@Satoramy`) sowie exklusiver Dritt-Account (`@Satoramys`).
- **PQC-Blockchain & Ledger:** Unveränderliches SHA-512 PQC-Ledger mit bit-identischen Foundation-Blöcken `#0..#5` und automatischer 24/7-Taktung.
- **GitHub Pages & Actions:** Vollautomatische parallele CI/CD-Pipelines in `.github/workflows/deploy-pages.yml` für `RFOF-NETWORK/aAgents-are-eAIs`.
- **Sicherer Agenten-Workspace:** Strenge Isolation zwischen Admin- und Benutzerkonten bei serverseitigem `GITHUB_TOKEN`-Schutz ohne Client-Leak.

## Code-Generierungs- & Integrations-Log

Dieser Abschnitt wird bei jeder weiteren Code-Generierung aktualisiert, um nachvollziehbar zu dokumentieren, wie Hub, Backend, CLIs und Frontends zusammenwachsen.

| Stand | Änderungen & Verknüpfung | Betroffene Schnittstellen |
| --- | --- | --- |
| `v1.0` | Dual-Auth (`@RFOF-NETWORK` / `@Satoramy` / `@Satoramys`), PQC-Ledger, Living Docs & GitHub Pages Deploy-Workflow eingerichtet. | `/api/auth/*`, `/api/chain`, `/api/docs/ledger` |
| `v1.1` | Paralleles Login ↔ Connect gekoppelt, deterministische Foundation-Blöcke `#0..#5` zwischen Serverfull, Serverless, GitHub Pages & Browser-Mirror vereinheitlicht, Mirror-Reconciliation und Global-Snapshot ergänzt. | `/api/chain/topology`, `/api/sync/reconcile`, `src/lib/localMirror.ts`, `src/data/publicGlobalSnapshot.ts` |
| `v1.2` | Nicht-invasive **Multi-Repo Federation Bridge** in `RFOF-NETWORK/aAgents-are-eAIs` ergänzt: bindet `TON-Coin`, `TGRAM`, `SAI` und `cell-cloud-storage` ohne Änderung ihrer Original-CLIs/Codes per Adapter-API und Frontend-Übersicht an. URL-Normalisierung (`/serverless`) und Live-Health-Probe für GitHub Pages ergänzt. | `shared/repoFederation.ts`, `core/federationBridge.ts`, `/api/federation/repos`, `/serverless/api/federation/repos`, `src/components/FederationBridgePanel.tsx` |
