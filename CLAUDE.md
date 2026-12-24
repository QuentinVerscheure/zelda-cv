# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Zelda-CV is a personal resume/portfolio site styled as a playable Game Boy "Link's Awakening" game. A player walks around a world map and enters "houses" to view CV content, portfolio, contact form, guestbook, etc. It has a real-time multiplayer layer (WebSocket) showing other visitors moving on the map, and a JWT-authenticated guestbook.

The repo is split into two independently-run projects:
- `front/` — Angular 22 app that embeds a Phaser 3 game
- `back/` — Spring Boot 4.1 (Java 21) REST + WebSocket API
- 

## Commands

### Frontend (`front/`)
Run all commands from inside `front/`.
- `npm start` / `ng serve` — dev server at http://localhost:4200 (talks to backend at `http://localhost:8080/api`, see `src/environments/environment.ts`); the multiplayer WebSocket `/ws` is proxied to the backend by `proxy.conf.json`
- `ng build` — production build into `dist/` (only needed if you changed code outside `assets/`, since dev server serves `assets/` directly)
- `ng build --configuration=production` — the build used for deployment
- `npm test -- --watch=false` — Vitest unit tests (jsdom, no browser), `*.spec.ts` next to the code they test

### Backend (`back/`)
Run all commands from inside `back/`.
- `./mvnw spring-boot:run` — dev server at http://localhost:8080
- `./mvnw test` — run the test suite: unit tests plus `ApiIntegrationTest`, which starts the whole app against a throwaway MySQL via Testcontainers (**Docker must be running**)
- `./mvnw clean package -DskipTests` — build the deployable jar (`target/Zelda-cv-1.0.0.jar`)
- `java -jar target/Zelda-cv-1.0.0.jar --spring.profiles.active=prod` — run with the `prod` profile (`application-prod.properties`, gitignored, holds real DB/JWT/CORS secrets)
- Swagger UI: http://localhost:8080/swagger-ui/index.html (also exposed in production through the frontend nginx). No authentication: guestbook writes are authorized by the per-message password (see below).

The backend needs a MySQL database (`spring.datasource.url` in `application.properties`). The schema is owned by Flyway migrations in `back/src/main/resources/db/migration/`, applied automatically at startup (`ddl-auto=validate`: Hibernate only checks entities match). Schema changes = a new `V<n>__*.sql` migration, never edit an applied one.

## Architecture

### Frontend: Angular hosting a Phaser game, scenes as Angular services

The Angular app is mostly a thin shell (`AppComponent`: router outlet + `MenuComponent` + `ContactFormComponent` + `CommentFormComponent`) around a single `CoreComponent` (`front/src/app/game/core/core.component.ts`) that owns the `Phaser.Game` instance.

Key architectural pattern: **every Phaser Scene is an `@Injectable` Angular service that extends `Phaser.Scene`** (e.g. `SceneWorldService`, `SceneCVService`, `SceneContactService`, one per "house" under `front/src/app/game/scenes/<house>/`). This lets scenes use Angular DI to pull in shared core services instead of Phaser's own scene-data plumbing. `CoreComponent` injects all scene services and registers them in the `Phaser.Types.Core.GameConfig.scene` array when it builds the game.

Shared game logic lives in `front/src/app/game/core/`:
- `movement.service.ts`, `collision.service.ts`, `player.service.ts`, `npc.service.ts`, `scale-of-the-game.service.ts` — reusable per-scene behavior (movement/collision/player sprite/NPCs are the same across every house scene)
- `change-scene.service.ts` — bridges Angular routing and Phaser scene switching. Angular routes are `game/:scene` (see `app-routing.module.ts`); this service maps the URL segment (`cv`, `portfolio`, `contact`, ...) to a Phaser scene key, stops all running scenes, and starts the target one on every `NavigationEnd`. Transitions triggered *inside* the game (walking into a house's collision box) go through `changeSceneFromCollisionBox()` instead, carrying landing coordinates directly — the URL is not used for that path because it needs positional data.
- `houses-data.service.ts` — preloads all YAML content (`assets/texts/*.yaml`) once at game start (in `CoreComponent.ngOnInit`) before scenes' `preload()`/`create()` run, to avoid async-loading races with Phaser's lifecycle.

Content is data-driven via YAML files in `front/src/assets/texts/` (`cv_data.yaml`, `link_data.yaml`, `portfolio_data.yaml`, `various_data.yaml`) plus `front/src/assets/config.json` for menu name/CV filename/contact email/debug mode. NPC dialogue text lives in per-NPC JSON files under `front/src/assets/game/`. This is the intended customization surface documented in `README.md` for anyone forking the project for their own resume.

Guestbook ownership (no user accounts): `comment.service.ts` + `comment-password.service.ts`. On creation the browser generates a random password, sends it with `POST /api/comments` and stores it in a cookie `gb_pw_<id>` for 7 days; owner controls (trash, drag, click = edit in the Angular form `comment-form`) are enabled only after `POST /api/comments/{id}/verify` confirms it. Text limits (pseudo 20, message 250 chars) come from the fixed 131x44 message box and are duplicated in `comment-rules.ts` and `CommentRules.java` — keep them in sync. Achievements are client-side only (cookie, `achievement-storage.service.ts`).

Dark mode: `services/theme.service.ts` (signal, localStorage, `data-theme` on `<html>`) + pixel switch `components/theme-toggle/` in the menu. Images with a night variant exist as `<name>_dark.png` next to the original (same size, atlases reuse the original `.json`); scenes load them with `theme.textureKey(key)` / `theme.assetUrl(url)` so each theme has its own Phaser texture key, and a theme switch restarts the running scene keeping the player's position (`ChangeSceneService.restartActiveScenes`). Python scripts that generated the images: `tools/dark-mode/` (see its README).

Real world map: walking on the boat of the island (`sceneWorld`, hitbox `boat`) starts `SceneRealWorldService` (`game/scenes/realWorld/`, key `sceneRealWorld`, URL `game/realworld`). It only displays images generated beforehand by `tools/real-world/` from OpenStreetMap data (see its README): ground chunks, building pieces drawn in front of the player and faded when the player is behind them, foliage on top, and a collision grid in `map.json` (`front/src/assets/game/realworld/<district>/`). Shop names are not drawn in the images: `map.json` lists them (`labels`) and the scene writes the nearest ones in the game font. `RealWorldTravelService` links the scene to the menu section "Voyager" (places of the district, way back to the island). Several districts: `tools/real-world/destinations.json` → `generate.py` (or the GitHub workflow `real-world.yml`) → one folder per district plus `realworld/destinations.json`; the scene follows the URL `game/realworld?district=<id>&lat=&lon=` (`ChangeSceneService`), one multiplayer room per district. Trial of the next version (`game/scenes/realWorld/live/` + `scene-real-world-live.service.ts`, scene `sceneRealWorldLive`, URL `game/realworld?live=1&lat=&lon=`): the browser draws the world itself as the player walks. The world is one Web Mercator picture (`world-grid.ts`, same numbers as the backend `MapGrid`): blocks of about 500 m (one answer of the map data API) cut into 4 x 4 tiles of about 125 m. `map.worker.ts` (Web Worker, `tsconfig.worker.json`) gets the raw data of a block from `GET /api/map/blocks/x/y`, else from Overpass / the OpenStreetMap API directly (nothing is sent back to the site), and draws tiles with `map-renderer.ts` (render.py ported to TypeScript on plain arrays; look in `map-style.ts`, sprites in `sprites.generated.ts` exported by `tools/real-world/export_sprites.py`). Neighbour tiles must meet without a seam: every pattern uses world pixels, a building is painted whole then cut, each tile is drawn with a margin (the spec checks it pixel for pixel). The scene keeps the tiles around the screen; a tile not drawn yet is a hatched square the player cannot enter, with a message when the player is against it (slow) or when the services do not answer (retry). Rule: nothing is drawn that the map data does not describe. The OpenStreetMap credit displayed in the scene is required by the data licence.

Multiplayer: `websocket-player.service.ts` sends the local player's position/scene over a WebSocket and `player-sync.service.ts` renders the other players' sprites received from the backend broadcast.

Map/scene assets (tilesets, collision maps, atlases) are authored externally with Tiled and GIMP — see the "To create or edit a scene with Tiled" section of `README.md`. Editable source files (`.tiled-project`, `.tiled-session`, `.xcf`, `.tmx`) live in `front/divers/`; exported JSON/PNG game assets used at runtime live in `front/src/assets/game/`.

### Backend: layered Spring Boot app

Standard `controller → service (+ Impl) → repository → model` layering under `back/src/main/java/zeldaCV/`: `comment` (guestbook) plus a `mailControler` for the contact form. DTOs and mapping live in `dto/` and `converter/` (mappers), not in the entities.

- No Spring Security / no accounts. Guestbook edits/deletes are authorized by a per-message password: `CommentServiceImpl` stores its SHA-256 hash (`util/CommentPassword`) and enforces a 7-day edit window (`util/CommentRules`). The password hash must never be exposed (responses use `CommentDTO`, which has no password field).
- Anti-abuse: bean validation on DTOs (`@Valid`) and an in-memory per-IP rate limit (`ratelimit/RateLimitInterceptor`, limits in `app.rate-limit.*`) on guestbook writes and the contact mail. The client IP comes from `X-Forwarded-For`, resolved by Tomcat (`server.forward-headers-strategy=native`, trusting private/loopback proxies only): the chain is VPS host nginx → frontend container nginx (`front/nginx.conf`) → backend.
- CORS is configured in `config/WebConfig.java`, origin driven by `app.cors.allowed-origin` (wildcard in dev, locked to the production domain in the `prod` profile).
- Usage statistics (anonymous, no cookie/identifier): `StatsController` → `StatsService` → `UsageStatRepository` (plain SQL on table `usage_stat`, daily counters only, no entity). The frontend `stats.service.ts` sends each event once per page load (`visit`, `scene`, `action`, `referrer`, `device`, `duration`); categories and name format are duplicated in `StatRules.java` — keep them in sync. Never store an IP or a per-visitor identifier there: the legal basis (no consent banner) relies on it. Reading (`GET /api/stats`, Angular page `/stats`) needs `app.stats.token` (`STATS_TOKEN` env var, GitHub secret in production).
- Real world map data: `MapController` → `MapBlockService` → `MapBlockRepository` (plain SQL on table `map_block`) + `OpenStreetMapClient`. The world is a grid of blocks of about 500 m (`util/MapGrid`, Web Mercator, to keep in step with the frontend); the blocks around the places of `resources/map-places.json` (from `tools/real-world/destinations.json`) are declared at startup, and a scheduled task downloads one per hour from Overpass (fallback: OpenStreetMap API), stores the whole raw JSON answer gzip-compressed, then refreshes the oldest after two years (`app.map.*`). A failed or abnormally small answer never replaces what is stored. `GET /api/map/blocks/{x}/{y}` serves a stored block (404 otherwise: the browser will ask the public API itself), `GET /api/map/status` the progress. Rule: nothing coming from a visitor is stored there.
- WebSocket multiplayer: `websocket/PlayerPositionWebSocketHandler` keeps an in-memory `ConcurrentHashMap` of the latest position per session, and on a fixed 200ms `@Scheduled` tick broadcasts up to ~50 other players in the *same scene* back to each connected client (`TopPlayersDTO`). State is in-memory only — restarting the backend clears all live positions (fine, since it's just visual presence, not persisted data).
- Mail: contact form submissions go through `MailService`/`JavaMailSenderConfig` (SMTP settings via env vars, see `application.properties`).

### Configuration/secrets

`back/src/main/resources/application-prod.properties` (gitignored) holds real DB credentials and the production CORS origin — never commit real values here; `application.properties` in the repo only has local/dev placeholders. Frontend API base URL is set per-build via `front/src/environments/environment*.ts`.
