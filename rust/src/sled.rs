use crate::projection::{project_point, LOGICAL_H, LOGICAL_W, TRACK_HALF_WIDTH};
use crate::world::{spawn_item, ItemKind, Lcg, SnowParticles, WorldItem};

pub const EVENT_JUMP: u32 = 1 << 0;
pub const EVENT_RAMP: u32 = 1 << 1;
pub const EVENT_GIFT: u32 = 1 << 2;
pub const EVENT_NEARMISS: u32 = 1 << 3;
pub const EVENT_CRASH: u32 = 1 << 4;
pub const EVENT_TRICK: u32 = 1 << 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SledStatus {
    Playing = 0,
    Crashed = 1,
}

pub struct SledEngine {
    pub rng: Lcg,
    pub player_x: f32,
    pub player_y: f32,
    pub vy: f32,
    pub steer_vx: f32,
    pub speed: f32,
    pub distance: f32,
    pub score: i32,
    pub gifts: u32,
    pub near_misses: u32,
    pub air_tricks: u32,
    pub status: SledStatus,
    pub grounded: bool,
    pub air_time: f32,
    pub items: Vec<WorldItem>,
    pub next_id: u32,
    pub particles: SnowParticles,
    // Packed export buffers
    pub state_buf: [f32; 15],
    pub render_items_buf: Vec<f32>,
    pub track_edges_buf: [f32; 8],
    pub sled_screen_buf: [f32; 5],
    pub particles_buf: Vec<f32>,
}

impl SledEngine {
    pub fn new() -> Self {
        let mut engine = Self {
            rng: Lcg::new(101),
            player_x: 0.0,
            player_y: 0.0,
            vy: 0.0,
            steer_vx: 0.0,
            speed: 36.0,
            distance: 0.0,
            score: 0,
            gifts: 0,
            near_misses: 0,
            air_tricks: 0,
            status: SledStatus::Playing,
            grounded: true,
            air_time: 0.0,
            items: Vec::with_capacity(80),
            next_id: 1,
            particles: SnowParticles::new(),
            state_buf: [0.0; 15],
            render_items_buf: Vec::with_capacity(640),
            track_edges_buf: [0.0; 8],
            sled_screen_buf: [0.0; 5],
            particles_buf: Vec::with_capacity(224),
        };
        engine.reset(101);
        engine
    }

    pub fn current_zone(&self) -> u8 {
        if self.distance >= 900.0 {
            3
        } else if self.distance >= 550.0 {
            2
        } else if self.distance >= 250.0 {
            1
        } else {
            0
        }
    }

    fn push_spawn(&mut self, target: &mut Vec<WorldItem>, z: f32) {
        let id = self.next_id;
        self.next_id += 1;
        let item = spawn_item(&mut self.rng, id, z, self.distance);
        let ramp_x = item.x;
        let is_ramp = item.kind == ItemKind::SnowRamp;
        target.push(item);

        // Reward ramp jumps with an aligned pair of aerial gifts
        if is_ramp {
            for offset in [4.8_f32, 8.8_f32] {
                let gid = self.next_id;
                self.next_id += 1;
                target.push(WorldItem::from_kind(gid, ItemKind::Gift, ramp_x, z + offset, 0.0));
            }
        }
    }

    pub fn reset(&mut self, seed: u32) {
        self.rng = Lcg::new(seed);
        self.player_x = 0.0;
        self.player_y = 0.0;
        self.vy = 0.0;
        self.steer_vx = 0.0;
        self.speed = 36.0;
        self.distance = 0.0;
        self.score = 0;
        self.gifts = 0;
        self.near_misses = 0;
        self.air_tricks = 0;
        self.status = SledStatus::Playing;
        self.grounded = true;
        self.air_time = 0.0;
        self.next_id = 1;
        self.items.clear();
        self.particles.clear();

        let mut initial = Vec::with_capacity(40);
        let mut z = 18.0;
        while z <= 96.0 {
            self.push_spawn(&mut initial, z);
            z += 4.5;
        }
        self.items = initial;
        self.sync_buffers();
    }

    pub fn step(&mut self, raw_dt: f32, steer_input: f32, want_jump: bool, relaxed_mode: bool) -> u32 {
        let clamped_dt = raw_dt.clamp(0.0, 0.05);
        self.particles.step(clamped_dt);

        if self.status != SledStatus::Playing {
            self.sync_buffers();
            return 0;
        }

        let speed_scale = if relaxed_mode { 0.72 } else { 1.0 };
        let effective_speed = (self.speed + (self.distance * 0.009).min(26.0)) * speed_scale;
        let dz = effective_speed * clamped_dt;
        self.distance += dz;

        let target_vx = steer_input.clamp(-1.0, 1.0) * 14.8;
        self.steer_vx += (target_vx - self.steer_vx) * (1.0 - (-10.0 * clamped_dt).exp());
        self.player_x = (self.player_x + self.steer_vx * clamped_dt)
            .clamp(-TRACK_HALF_WIDTH + 0.8, TRACK_HALF_WIDTH - 0.8);

        let mut events: u32 = 0;

        if want_jump && self.grounded {
            self.vy = 11.6;
            self.grounded = false;
            self.air_time = 0.0;
            events |= EVENT_JUMP;
        }

        if !self.grounded {
            self.air_time += clamped_dt;
            self.player_y += self.vy * clamped_dt;
            self.vy -= 28.0 * clamped_dt;
            if self.player_y <= 0.0 {
                self.player_y = 0.0;
                self.vy = 0.0;
                self.grounded = true;
                let cam_x = self.player_x * 0.72;
                let landing = project_point(self.player_x, 0.0, 3.2, cam_x, 2.3, LOGICAL_W, LOGICAL_H);
                self.particles.spawn_burst(landing.sx, landing.sy, 10, 130.0, 0.0);
            }
        } else if self.steer_vx.abs() > 4.2 && (self.distance as i32) % 2 == 0 {
            let cam_x = self.player_x * 0.72;
            let trail = project_point(self.player_x, 0.0, 3.2, cam_x, 2.3, LOGICAL_W, LOGICAL_H);
            self.particles.spawn_burst(trail.sx, trail.sy + 2.0, 2, 55.0, 0.0);
        }

        let player_z = 3.2;
        let mut furthest_z = 0.0_f32;
        let mut kept: Vec<WorldItem> = Vec::with_capacity(self.items.len() + 10);
        let items_snapshot = core::mem::take(&mut self.items);

        for mut item in items_snapshot {
            item.z -= dz;
            if item.vx != 0.0 {
                item.x += item.vx * clamped_dt;
                item.phase += clamped_dt * 6.0;
                if item.x.abs() > TRACK_HALF_WIDTH - 1.0 {
                    item.vx *= -1.0;
                    item.x = item.x.clamp(-TRACK_HALF_WIDTH + 1.0, TRACK_HALF_WIDTH - 1.0);
                }
            }

            if item.z < 1.2 {
                continue;
            }
            if item.z > furthest_z {
                furthest_z = item.z;
            }

            if (item.z - player_z).abs() < 1.05 {
                let dx = (item.x - self.player_x).abs();
                let hit_w = item.half_w + 0.58;

                if dx < hit_w {
                    match item.kind {
                        ItemKind::Gift => {
                            self.gifts += 1;
                            self.score += 25;
                            let cam_x = self.player_x * 0.72;
                            let cam_y = 2.3 + self.player_y * 0.35;
                            let gp = project_point(item.x, 0.6, item.z, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
                            self.particles.spawn_burst(gp.sx, gp.sy, 14, 180.0, 1.0);
                            events |= EVENT_GIFT;
                            continue;
                        }
                        ItemKind::SnowRamp => {
                            if self.player_y < 1.2 {
                                self.vy = 15.2;
                                self.grounded = false;
                                self.air_time = 0.0;
                                events |= EVENT_RAMP;
                            }
                        }
                        ItemKind::IceChasm => {
                            if self.player_y < 0.45 {
                                self.status = SledStatus::Crashed;
                                events |= EVENT_CRASH;
                            } else if !item.near_missed {
                                item.near_missed = true;
                                self.air_tricks += 1;
                                self.score += 15;
                                events |= EVENT_TRICK;
                            }
                        }
                        ItemKind::Boulder | ItemKind::RollingSnowball | ItemKind::RollingLog => {
                            if self.player_y < item.height * 0.92 {
                                self.status = SledStatus::Crashed;
                                events |= EVENT_CRASH;
                            } else if !item.near_missed {
                                item.near_missed = true;
                                self.air_tricks += 1;
                                self.score += 15;
                                events |= EVENT_TRICK;
                            }
                        }
                        ItemKind::Tree | ItemKind::Snowman => {
                            if self.player_y < item.height {
                                self.status = SledStatus::Crashed;
                                events |= EVENT_CRASH;
                            }
                        }
                    }
                } else if !item.near_missed
                    && dx < hit_w + 0.95
                    && !matches!(item.kind, ItemKind::Gift | ItemKind::SnowRamp)
                {
                    item.near_missed = true;
                    self.near_misses += 1;
                    self.score += 10;
                    events |= EVENT_NEARMISS;
                }
            }

            kept.push(item);
        }

        while furthest_z < 96.0 {
            let gap = if relaxed_mode { 5.4 } else { 4.2 };
            furthest_z += gap + self.rng.next_f32() * 2.2;
            self.push_spawn(&mut kept, furthest_z);
        }

        self.items = kept;
        let dist_score = (self.distance * 0.8) as i32;
        self.score = self.score.max(
            dist_score
                + (self.gifts as i32) * 25
                + (self.near_misses as i32) * 10
                + (self.air_tricks as i32) * 15,
        );

        self.sync_buffers();
        events
    }

    pub fn sync_buffers(&mut self) {
        let cam_x = self.player_x * 0.72;
        let cam_y = 2.3 + self.player_y * 0.35;

        self.state_buf = [
            self.player_x,
            self.player_y,
            self.steer_vx,
            self.speed,
            self.distance,
            self.score as f32,
            self.gifts as f32,
            self.near_misses as f32,
            (self.status as u8) as f32,
            cam_x,
            cam_y,
            if self.grounded { 1.0 } else { 0.0 },
            self.air_time,
            self.current_zone() as f32,
            self.air_tricks as f32,
        ];

        self.items
            .sort_by(|a, b| b.z.partial_cmp(&a.z).unwrap_or(core::cmp::Ordering::Equal));

        self.render_items_buf.clear();
        for item in self.items.iter() {
            let base = project_point(item.x, 0.0, item.z, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
            let top = project_point(item.x, item.height, item.z, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
            let half_w_px = (item.half_w * base.scale).max(2.0);
            self.render_items_buf.extend_from_slice(&[
                (item.kind as u8) as f32,
                base.sx,
                base.sy,
                top.sy,
                half_w_px,
                item.z,
                item.phase,
                base.scale,
            ]);
        }

        let lf = project_point(-TRACK_HALF_WIDTH - 1.2, 0.0, 95.0, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
        let ln = project_point(-TRACK_HALF_WIDTH - 1.2, 0.0, 2.2, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
        let rf = project_point(TRACK_HALF_WIDTH + 1.2, 0.0, 95.0, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
        let rn = project_point(TRACK_HALF_WIDTH + 1.2, 0.0, 2.2, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
        self.track_edges_buf = [lf.sx, lf.sy, ln.sx, ln.sy, rf.sx, rf.sy, rn.sx, rn.sy];

        let shadow = project_point(self.player_x, 0.0, 3.2, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
        let sled = project_point(self.player_x, self.player_y, 3.2, cam_x, cam_y, LOGICAL_W, LOGICAL_H);
        self.sled_screen_buf = [shadow.sx, shadow.sy, sled.sx, sled.sy, sled.scale];

        self.particles.write_flat(&mut self.particles_buf);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn perspective_projection_shrinks_distant_z_objects() {
        let near = project_point(0.0, 0.0, 10.0, 0.0, 2.3, LOGICAL_W, LOGICAL_H);
        let far = project_point(0.0, 0.0, 60.0, 0.0, 2.3, LOGICAL_W, LOGICAL_H);
        assert!(near.scale > far.scale);
        assert!(near.sy > far.sy);
    }

    #[test]
    fn jumping_over_boulder_awards_air_trick_while_grounded_crashes() {
        let mut s1 = SledEngine::new();
        s1.items = vec![WorldItem::from_kind(1, ItemKind::Boulder, 0.0, 3.5, 0.0)];
        let ev1 = s1.step(0.02, 0.0, false, false);
        assert_ne!(ev1 & EVENT_CRASH, 0);
        assert_eq!(s1.status, SledStatus::Crashed);

        let mut s2 = SledEngine::new();
        s2.player_y = 1.4;
        s2.grounded = false;
        s2.items = vec![WorldItem::from_kind(2, ItemKind::Boulder, 0.0, 3.5, 0.0)];
        let ev2 = s2.step(0.02, 0.0, false, false);
        assert_eq!(s2.status, SledStatus::Playing);
        assert_ne!(ev2 & EVENT_TRICK, 0);
        assert_eq!(s2.air_tricks, 1);
    }

    #[test]
    fn jumping_clears_ice_chasm_while_grounded_falls() {
        let mut grounded = SledEngine::new();
        grounded.items = vec![WorldItem::from_kind(1, ItemKind::IceChasm, 0.0, 3.5, 0.0)];
        grounded.step(0.02, 0.0, false, false);
        assert_eq!(grounded.status, SledStatus::Crashed);

        let mut airborne = SledEngine::new();
        airborne.player_y = 0.8;
        airborne.grounded = false;
        airborne.items = vec![WorldItem::from_kind(2, ItemKind::IceChasm, 0.0, 3.5, 0.0)];
        let ev = airborne.step(0.02, 0.0, false, false);
        assert_eq!(airborne.status, SledStatus::Playing);
        assert_ne!(ev & EVENT_TRICK, 0);
    }

    #[test]
    fn snow_ramp_launches_sled_and_zone_progresses_with_distance() {
        let mut engine = SledEngine::new();
        assert_eq!(engine.current_zone(), 0);
        engine.distance = 600.0;
        assert_eq!(engine.current_zone(), 2);
        engine.distance = 950.0;
        assert_eq!(engine.current_zone(), 3);

        engine.items = vec![WorldItem::from_kind(1, ItemKind::SnowRamp, 0.0, 3.5, 0.0)];
        let ev = engine.step(0.02, 0.0, false, false);
        assert_ne!(ev & EVENT_RAMP, 0);
        assert!(!engine.grounded);
        assert!(engine.vy > 12.0);
    }

    #[test]
    fn gift_collection_adds_bonus_points_and_count() {
        let mut engine = SledEngine::new();
        engine.items = vec![WorldItem::from_kind(1, ItemKind::Gift, 0.0, 3.5, 0.0)];
        let ev = engine.step(0.02, 0.0, false, false);
        assert_ne!(ev & EVENT_GIFT, 0);
        assert_eq!(engine.gifts, 1);
        assert!(engine.score >= 25);
    }

    #[test]
    fn rolling_snowball_moves_laterally_across_slope() {
        let mut engine = SledEngine::new();
        engine.items = vec![WorldItem::from_kind(1, ItemKind::RollingSnowball, 0.0, 30.0, 3.4)];
        for _ in 0..5 {
            engine.step(0.02, 0.0, false, false);
        }
        let found = engine.items.iter().find(|i| i.id == 1).unwrap();
        assert!(found.x > 0.25);
    }
}
