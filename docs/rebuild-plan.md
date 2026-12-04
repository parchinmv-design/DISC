# D.I.S.C. rebuild — 18 October 2026

## Design and scope

The user explicitly authorizes a full rewrite and delegates implementation/design decisions. Preserve the observation/reflexion/dialogue product and existing SQLite data. Deliver a Russian-first React + TypeScript app with accessible responsive navigation, real URL routes, a light editorial feed, a dark left navigation, restrained violet accents, readable typography and reduced-motion-aware transitions. No new external deployment or messages. Work in the existing checkout on a dedicated branch so the running local preview remains straightforward.

## Architecture

Keep client/ and server/, add shared/types.ts as the HTTP contract. Client uses React, React Router, lucide-react, Vite and strict TypeScript. Server uses strict TypeScript, Express, SQLite and Socket.IO. SQLite schema remains compatible; foreign keys enabled and all DB calls awaitable. Tokens expire; development uses a local persisted random secret, production requires configured secret. Socket connections authenticate and private events are confined to user rooms. API errors are Russian and typed. Use same-origin /api and socket transport through Vite proxy.

## Interfaces

Contract in shared/types.ts. Existing endpoint paths retained. GET objects/search accepts q, tag, sort (created_at/reflexion_count/reactions), order, limit, offset; GET objects?tag may use same filtering. All observation responses include parsed tags/artifacts, reactions, my_reaction, timestamps and author. GET daily-prompt public. POST react with a valid repeated type toggles off; null explicitly clears. Private message reads require auth and accepted dialogue. Guests may receive public socket events only; private events require token.

## Implementation and verification

1. Server worker: regression tests first for route precedence, tags, guest prompt, auth validation, reactions, accepted dialogues and socket isolation; implement server TS, migration/seed support, run tests and typecheck. Own server/ only.
2. UI worker: implement typed auth, detail, create, profile and chat screens using the shared contract and central client/api.ts + context. Own client/src/pages/* and client/src/components/AuthModal.tsx only. Central context exports useApp() -> user, authenticate(AuthResponse), logout(), requireAuth():boolean, notify(message,kind?), socket. UI primitives from components/ui.tsx. Keep named/default conventions in worker brief.
3. Coordinator: root scripts/config, typed API/context/primitives, shell/navigation/feed, visual design, CSS, documentation, dependency install and integration. Add focused tests for auth/API handling where material.
4. Review: independent reviewer inspects server auth/socket security, runtime bugs, type/build/test results. Address significant findings.
5. Browser: verify guest feed, auth, create/detail/reflexion, profile, chat and mobile navigation with screenshots; fix issues and rerun relevant checks. Deliver working local preview, screenshot and honest validation limits.

## Acceptance

- Existing feature set remains available through working navigation and URL routes.
- Original data preserved; demo content is explicitly seeded through a script, not silently mixed into an existing database.
- Strict typechecks, production builds, regression tests pass.
- No guest reload loop, string tags, swallowed random/search routes, undefined locale or guest profile null crash.
- No global private-message broadcast; unauthorized requests rejected.
- Loading, error, empty and disabled states; labels, keyboard support, focus, reduced motion and mobile navigation.
- No claim of zero bugs or production certification; report what was actually checked.
