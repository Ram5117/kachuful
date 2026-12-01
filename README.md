# Kachuful (Judgement / Oh Hell) — Multiplayer Web App

A mobile-first, real-time multiplayer card game web app with no login and no ads. Friends create a private room, share a 5-character room code, and play together in the browser with an authoritative Node.js + Socket.IO server.

## Folder Structure

```text
kachuful/
├── package.json                 # npm workspaces root
├── tsconfig.base.json           # Shared strict TypeScript configuration
├── packages/
│   ├── shared/                  # @kachuful/shared — types, Socket.IO event schema, sanitization
│   └── engine/                  # @kachuful/engine — pure game rules, state machine & Vitest tests
└── apps/
    ├── server/                  # @kachuful/server — Express + Socket.IO + RoomStore + RoomManager
    └── client/                  # @kachuful/client — React + Vite + Tailwind + Zustand UI
```

## Socket.IO Event & Message Schema

### Client → Server (with `AckResponse<T>`)
- `room:create` `{ playerName }` → `SessionCredentials`
- `room:join` `{ roomCode, playerName }` → `SessionCredentials`
- `room:rejoin` `{ roomCode, playerId, sessionToken }` → `SessionCredentials`
- `room:leave` `()` → `void`
- `room:updateSettings` `{ settings: Partial<RoomSettings> }` → `void`
- `room:toggleReady` `{ ready }` → `void`
- `room:startGame` `()` → `void`
- `room:playAgain` `()` → `void`
- `room:kick` `{ targetPlayerId }` → `void`
- `room:skipDisconnected` `{ targetPlayerId }` → `void`
- `game:bid` `{ bid }` → `void`
- `game:chooseTrump` `{ suit }` → `void`
- `game:playCard` `{ cardId }` → `void`
- `chat:send` `{ text }` → `void`
- `chat:reaction` `{ emoji }` → `void`

### Server → Client
- `room:state` `ClientRoomState` (sanitized per player; `myHand` & `legalCardIds` only for the recipient)
- `game:cardsDealt` `{ roundNumber, cards }`
- `chat:message` `ChatMessage`
- `chat:reaction` `{ id, playerId, playerName, emoji, timestamp }`
- `room:kicked` `{ reason }`

## Local Development

```bash
cd kachuful
npm install
npm run build -w @kachuful/shared
npm run build -w @kachuful/engine
npm run dev
```

- Client dev server: `http://localhost:5173` (proxies `/socket.io` and `/health` to `:3001`)
- Server: `http://localhost:3001`

### Run Tests & Typechecks

```bash
npm test
npm run typecheck
npm run build
```

## Production Deployment (Render / Railway / Fly.io)

The server serves the built Vite client from `apps/client/dist` on a single HTTP + WebSocket port (`PORT`, default `3001`), so you can deploy as one unified Node service.

- **Build command:** `npm install && npm run build`
- **Start command:** `npm run start`
- **Health check path:** `/health`
- **Environment variables:**
  - `PORT` (provided automatically by Render/Railway/Fly.io)
  - `CLIENT_ORIGIN` (optional; set if hosting client separately on Vercel/Netlify, and set `VITE_SERVER_URL` in client build)
