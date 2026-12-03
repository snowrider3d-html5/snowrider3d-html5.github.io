# Snow Rider 3D HTML5 (Rust + WebAssembly)

Zero-dependency **Rust → WebAssembly (`wasm32-unknown-unknown`)** 3D-perspective downhill sledding game with a strict TypeScript HTML5 Canvas host.

## Features
- **Full Rust 3D Engine (`rust/src/*.rs`):** Perspective projection (`projection.rs`), deterministic obstacle/gift/chasm generator & snow particles (`world.rs`), painter-sorted rendering buffers & near-miss physics (`sled.rs`).
- **Gameplay & Accessibility:** Pines, boulders, snowmen, rolling snowballs, rolling logs, ice chasms, cyan boost ramps, 4 unlockable sleds, Gamepad API support, and Relaxed Cruise (72% speed).
- **Clean Open-Source Build:** No hardcoded Amazon affiliate tags in source; `AMAZON_AFFILIATE_TAG` is injected strictly at build time.

## Local Build & Test
```bash
rustup target add wasm32-unknown-unknown
npm ci
npm run typecheck
npm test
npm run build
```
