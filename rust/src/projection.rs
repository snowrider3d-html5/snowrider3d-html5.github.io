pub const TRACK_HALF_WIDTH: f32 = 9.0;
pub const LOGICAL_W: f32 = 960.0;
pub const LOGICAL_H: f32 = 540.0;

#[derive(Clone, Copy)]
pub struct ProjectedPoint {
    pub sx: f32,
    pub sy: f32,
    pub scale: f32,
}

pub fn project_point(
    x: f32,
    y: f32,
    z: f32,
    cam_x: f32,
    cam_y: f32,
    canvas_w: f32,
    canvas_h: f32,
) -> ProjectedPoint {
    let depth = z.max(0.8);
    let fov = 420.0;
    let scale = fov / depth;
    let horizon = canvas_h * 0.36;
    ProjectedPoint {
        sx: canvas_w * 0.5 + (x - cam_x) * scale,
        sy: horizon + (cam_y - y) * scale,
        scale,
    }
}
