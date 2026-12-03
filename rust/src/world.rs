use crate::projection::TRACK_HALF_WIDTH;

pub const MAX_PARTICLES: usize = 56;

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum ItemKind {
    Tree = 0,
    Boulder = 1,
    Snowman = 2,
    RollingSnowball = 3,
    SnowRamp = 4,
    Gift = 5,
    IceChasm = 6,
    RollingLog = 7,
}

#[derive(Clone, Copy)]
pub struct WorldItem {
    pub id: u32,
    pub kind: ItemKind,
    pub x: f32,
    pub z: f32,
    pub vx: f32,
    pub half_w: f32,
    pub height: f32,
    pub phase: f32,
    pub near_missed: bool,
}

impl WorldItem {
    pub fn from_kind(id: u32, kind: ItemKind, x: f32, z: f32, vx: f32) -> Self {
        let (half_w, height) = match kind {
            ItemKind::Tree => (1.15, 3.8),
            ItemKind::Boulder => (1.25, 1.05),
            ItemKind::Snowman => (1.05, 2.7),
            ItemKind::RollingSnowball => (1.15, 1.25),
            ItemKind::SnowRamp => (1.85, 0.72),
            ItemKind::Gift => (0.95, 1.05),
            ItemKind::IceChasm => (2.5, 0.25),
            ItemKind::RollingLog => (2.1, 0.85),
        };
        Self {
            id,
            kind,
            x,
            z,
            vx,
            half_w,
            height,
            phase: 0.0,
            near_missed: false,
        }
    }
}

pub struct Lcg {
    state: u32,
}

impl Lcg {
    pub fn new(seed: u32) -> Self {
        Self {
            state: seed.max(1),
        }
    }

    pub fn next_f32(&mut self) -> f32 {
        self.state = self.state.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.state as f32) / (u32::MAX as f32)
    }

    pub fn range(&mut self, min: f32, max: f32) -> f32 {
        min + self.next_f32() * (max - min)
    }
}

pub fn spawn_item(rng: &mut Lcg, id: u32, z: f32, distance: f32) -> WorldItem {
    let r = rng.next_f32();
    let mut kind = if r < 0.24 {
        ItemKind::Tree
    } else if r < 0.40 {
        ItemKind::Boulder
    } else if r < 0.52 {
        ItemKind::Snowman
    } else if r < 0.65 {
        ItemKind::RollingSnowball
    } else if r < 0.76 {
        ItemKind::SnowRamp
    } else if r < 0.88 {
        ItemKind::Gift
    } else if distance > 120.0 && r < 0.94 {
        ItemKind::IceChasm
    } else {
        ItemKind::RollingLog
    };

    if kind == ItemKind::IceChasm && distance <= 120.0 {
        kind = ItemKind::Boulder;
    }

    let x = rng.range(-TRACK_HALF_WIDTH + 1.4, TRACK_HALF_WIDTH - 1.4);
    let vx = match kind {
        ItemKind::RollingSnowball => {
            if rng.next_f32() > 0.5 {
                3.4
            } else {
                -3.4
            }
        }
        ItemKind::RollingLog => {
            if rng.next_f32() > 0.5 {
                1.6
            } else {
                -1.6
            }
        }
        _ => 0.0,
    };

    WorldItem::from_kind(id, kind, x, z, vx)
}

#[derive(Clone, Copy, Default)]
pub struct SnowParticle {
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub life: f32,
    pub max_life: f32,
    pub kind: f32,
}

pub struct SnowParticles {
    items: [SnowParticle; MAX_PARTICLES],
    cursor: usize,
    seed: u32,
}

impl SnowParticles {
    pub fn new() -> Self {
        Self {
            items: [SnowParticle::default(); MAX_PARTICLES],
            cursor: 0,
            seed: 0x517cc1b7,
        }
    }

    pub fn clear(&mut self) {
        for p in self.items.iter_mut() {
            p.life = 0.0;
        }
    }

    fn next_rand(&mut self) -> f32 {
        self.seed = self.seed.wrapping_mul(1664525).wrapping_add(1013904223);
        ((self.seed >> 8) as f32) / 16_777_216.0
    }

    pub fn spawn_burst(&mut self, sx: f32, sy: f32, count: usize, spread: f32, kind: f32) {
        for _ in 0..count {
            let vx = (self.next_rand() - 0.5) * spread * 2.0;
            let vy = -self.next_rand() * spread * 1.15 - 20.0;
            let max_life = 0.32 + self.next_rand() * 0.28;
            let slot = &mut self.items[self.cursor];
            slot.x = sx;
            slot.y = sy;
            slot.vx = vx;
            slot.vy = vy;
            slot.max_life = max_life;
            slot.life = max_life;
            slot.kind = kind;
            self.cursor = (self.cursor + 1) % MAX_PARTICLES;
        }
    }

    pub fn step(&mut self, dt: f32) {
        for p in self.items.iter_mut() {
            if p.life <= 0.0 {
                continue;
            }
            p.life = (p.life - dt).max(0.0);
            p.vy += 320.0 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        }
    }

    pub fn write_flat(&self, out: &mut Vec<f32>) {
        out.clear();
        for p in self.items.iter() {
            if p.life > 0.0 {
                let norm = (p.life / p.max_life.max(0.01)).clamp(0.0, 1.0);
                out.push(p.x);
                out.push(p.y);
                out.push(norm);
                out.push(p.kind);
            }
        }
    }
}
