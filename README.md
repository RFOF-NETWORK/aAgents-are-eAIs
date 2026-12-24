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
| `v1.3` | **Session-spezifische Backend-URLs & persistente History:** Jede neue Session erzeugt nun automatisch eine eigene erreichbare Gateway-URL (`/api/session-gateway/:sessionId/*` sowie `/serverless/api/session-gateway/:sessionId/*`). Alle bisherigen Links werden serverseitig (`backend_url_history.json` / Redis) und im Browser (`localStorage`) in einer kompakten History zum Kopieren und erneuten Aktivieren gespeichert. | `core/sessionStore.ts`, `core/router.ts`, `/api/sessions`, `/api/sessions/urls`, `/api/session-gateway/:sessionId/*`, `src/lib/dualClient.ts`, `src/components/LandingGateView.tsx` |
| `v1.4` | **Globale Block-Historien-Fusion & Versiegelte System-Masken:** Fusioniert Live-Server, Global-Snapshot und importierte Browser-/Backup-Historien ohne erfundene Zwischenblöcke (inkl. transparenter Lückenanzeige) und kapselt `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `SESSION_SECRET` sowie die Cluster-Accounts (`@RFOF-NETWORK`, `@Satoramy`, `@Satoramys`, `aAgent`) hinter selbst generierten, AES-256-GCM versiegelten Masken-IDs. | `core/systemSealedVault.ts`, `core/chainFusion.ts`, `/api/chain/fusion`, `/api/chain/fusion/import`, `/api/chain/fusion/rotate-masks`, `src/components/ChainFusionPanel.tsx` |
| `v1.5` | **24/7 Dual-Intervall Backup-Garantie (alle 2 Min & alle 6 Std):** Sichert automatisch beim Start, alle 2 Minuten (atomarer Checkpoint) und alle 6 Stunden (rollierendes Voll-Backup, bis zu 28 Sicherungen / 7 Tage) alle wiederherstellbaren Snapshot- und Live-Blöcke verlustfrei im Fusions-Archiv inkl. Redis-Metadaten-Spiegel und Status-Endpunkt. | `core/chainBackupScheduler.ts`, `server.ts`, `/api/chain/backups`, `/api/chain/backups/run`, `src/components/ChainFusionPanel.tsx` |
| `v1.6` | **Zentrum Öko-Link-Netzknoten (Mesh-Extensions):** Jeder Login und jedes neu erzeugte Session-Gateway registriert sich automatisch als verbundener Extension-Knoten am zentralen Öko-Link-Hub (`eco_link_hub.json` + Redis-Spiegel) und pulst autonom 24/7 mit allen anderen Einstiegen. | `core/ecoLinkHub.ts`, `server.ts`, `/api/hub/extensions`, `/api/hub/extensions/register`, `src/App.tsx`, `src/components/ChainFusionPanel.tsx` |
| `v1.7` | **Live wachsende Gesamthöhe (Snapshot + neue Live-Blöcke):** Korrigiert den eingefrorenen `Math.max`-Deckel in der Fusions-Anzeige, sodass jeder neu geminte autonome Block (#6..#N) die Gesamthöhe und das Zeitdiagramm sichtbar alle 12–18 Sekunden erhöht — ohne Foundation-Blöcke `#0..#5` doppelt zu zählen. | `core/chainFusion.ts`, `/api/ecosystem/stats`, `/api/chain/fusion`, `src/components/ChainFusionPanel.tsx` |
| `v1.8` | **24/7 Live-Speicherung (alle 2 Sekunden):** Ergänzt die 2-Minuten- und 6-Stunden-Sicherung um eine dritte, nicht-überlappende atomare Live-Speicherung alle 2 Sekunden (`live_2s_latest.json`) inkl. sofortiger Übernahme neu geminter Blöcke ins persistente Fusions-Archiv und Live-Zähler im UI. | `core/chainBackupScheduler.ts`, `/api/chain/backups`, `src/components/ChainFusionPanel.tsx` |
| `v1.9` | **Kohärenter Zeit- & Agent-Planungs-Sync (Live-Node ↔ GitHub Pages):** Gemeinsames deterministisches UTC-Epochen-Protokoll (`shared/epochSync.ts`), das Live-Server, Serverless, Browser-Mirror und Repo-Page auf denselben Zeit-Slot-Plan abgleicht und über `/api/chain/sync-epoch` ehrlich Verifizierungs-Höhe, Epochen-Plan, Drift und Erreichbarkeit der Shared-App-URL ausweist. | `shared/epochSync.ts`, `/api/chain/sync-epoch`, `/serverless/api/chain/sync-epoch`, `src/components/ChainFusionPanel.tsx` |
| `v2.0` | **Vollständige Gateway-History für GitHub Pages & aAgent System-Extension:** Hinterlegt alle 27 bisher erzeugten Session-Gateway-URLs dauerhaft (append-only, Cap 500) in `shared/sessionGatewayArchive.ts` (auch offline auf GitHub Pages), registriert `ext.gateways.aagent.ai.agent` als feste System-Extension im Öko-Link-Hub und speist den verifizierten Bestand direkt in `aAgent` (`/api/aagent/gateways`, `/api/aagent/chat`) ein — ohne Roh-Secrets offenzulegen. | `shared/sessionGatewayArchive.ts`, `core/sessionStore.ts`, `core/ecoLinkHub.ts`, `server/agent.ts`, `/api/aagent/gateways`, `src/lib/dualClient.ts`, `src/components/ChainFusionPanel.tsx` |
| `v2.1` | **Unbegrenztes Endlos-Archiv ohne Limit (Segmentierte JSONL-Speicherung + Pagination):** Entfernt das 500er-Limit vollständig zugunsten monatlich segmentierter Append-Only-JSONL-Dateien (`gateway_segments/gateways_YYYY-MM.jsonl`) plus dauerhaftem Snapshot-Manifest (`snapshots_history.jsonl`). Server-RAM, Redis und Browser bleiben schlank über ein festes Hot-Window und seitenweises Laden (`offset`/`limit`), während beliebig viele Links & Snapshots verlustfrei gespeichert werden. | `core/gatewayArchive.ts`, `core/sessionStore.ts`, `core/chainBackupScheduler.ts`, `/api/aagent/gateways`, `src/components/ChainFusionPanel.tsx` |
| `v2.2` | **GitHub-Pages Offline-Fallback & Live 1s UTC-Epochen-Ticker:** Verhindert, dass `ChainFusionPanel` bei nicht erreichbarer Shared-App-URL leer verschwindet; zeigt den eingebetteten Snapshot, alle hinterlegten Gateway-Links (`ext.gateways.aagent.ai.agent`) und einen sekündlich tickenden UTC-Epochen-Slot direkt im Browser an. | `src/components/ChainFusionPanel.tsx` |
