import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = path.resolve(
  __dirname,
  '../target/wasm32-unknown-unknown/release/snowrider3d_engine.wasm'
);

test('snowrider3d_engine.wasm compiles, exposes 15-float zone/trick telemetry, and runs cleanly', async () => {
  const bytes = await fs.readFile(wasmPath);
  assert.equal(bytes[0], 0x00);
  assert.equal(bytes[1], 0x61);
  assert.equal(bytes[2], 0x73);
  assert.equal(bytes[3], 0x6d);

  const { instance } = await WebAssembly.instantiate(bytes, {});
  const wasm = instance.exports as {
    memory: WebAssembly.Memory;
    reset(seed: number): void;
    step(dt: number, steer: number, jump: number, relaxed: number): number;
    state_ptr(): number;
    render_items_len(): number;
  };

  wasm.reset(101);
  for (let i = 0; i < 20; i++) {
    wasm.step(1 / 60, i < 10 ? 0.5 : -0.5, i === 5 ? 1 : 0, 0);
  }

  const state = new Float32Array(wasm.memory.buffer, wasm.state_ptr(), 15);
  assert.ok(state[4] > 10, `expected distance > 10, got ${state[4]}`);
  assert.equal(Math.round(state[8]), 0, 'sled should still be playing in opening chute');
  assert.equal(Math.round(state[13]), 0, 'zone_id should start at 0 (Morning Slopes)');
  assert.ok(wasm.render_items_len() > 0, 'projected 3D items should be populated');
});
