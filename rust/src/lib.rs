pub mod projection;
pub mod sled;
pub mod world;

use core::ptr::{addr_of, addr_of_mut};
use sled::SledEngine;

static mut ENGINE: Option<SledEngine> = None;

fn with_engine_mut<R>(f: impl FnOnce(&mut SledEngine) -> R) -> R {
    unsafe {
        let slot = &mut *addr_of_mut!(ENGINE);
        let engine = slot.get_or_insert_with(SledEngine::new);
        f(engine)
    }
}

fn with_engine<R>(f: impl FnOnce(&SledEngine) -> R) -> R {
    unsafe {
        let slot = &mut *addr_of_mut!(ENGINE);
        if slot.is_none() {
            *slot = Some(SledEngine::new());
        }
        let engine_opt = &*addr_of!(ENGINE);
        f(engine_opt.as_ref().unwrap())
    }
}

#[no_mangle]
pub extern "C" fn reset(seed: u32) {
    with_engine_mut(|e| e.reset(seed));
}

#[no_mangle]
pub extern "C" fn step(dt: f32, steer: f32, jump: u32, relaxed: u32) -> u32 {
    with_engine_mut(|e| e.step(dt, steer, jump != 0, relaxed != 0))
}

#[no_mangle]
pub extern "C" fn state_ptr() -> *const f32 {
    with_engine(|e| e.state_buf.as_ptr())
}

#[no_mangle]
pub extern "C" fn render_items_ptr() -> *const f32 {
    with_engine(|e| e.render_items_buf.as_ptr())
}

#[no_mangle]
pub extern "C" fn render_items_len() -> u32 {
    with_engine(|e| e.render_items_buf.len() as u32)
}

#[no_mangle]
pub extern "C" fn track_edges_ptr() -> *const f32 {
    with_engine(|e| e.track_edges_buf.as_ptr())
}

#[no_mangle]
pub extern "C" fn sled_screen_ptr() -> *const f32 {
    with_engine(|e| e.sled_screen_buf.as_ptr())
}

#[no_mangle]
pub extern "C" fn particles_ptr() -> *const f32 {
    with_engine(|e| e.particles_buf.as_ptr())
}

#[no_mangle]
pub extern "C" fn particles_len() -> u32 {
    with_engine(|e| e.particles_buf.len() as u32)
}
