// Preserve the firing snapshot when another aim update arrives before draw.
// Only the rendered actor uses this state. Simulation and hit tests keep
// their existing interpolated yaw.
export function faceRemoteShot(e) {
  const u = e.mesh.userData;
  u.shotYaw = e.tyaw;
  u.shotPitch = e.pitch;
  u.shotWeapon = e.weapon;
}

const delta = (a, b) => Math.atan2(Math.sin(b-a), Math.cos(b-a));

export function poseFacing(e, dt) {
  const u = e.mesh.userData;
  const active = e.remote && e.weapon === u.shotWeapon && e.alive && !e.drop && !e.seated && !e.knock;
  const firing = !!active && u.shotYaw != null;
  if (firing) {
    u.renderYaw = u.shotYaw;
  } else if (!active || !dt) {
    u.renderYaw = null;
  } else if (u.renderYaw != null) {
    // Ease from the displayed shot, even when the next turn crosses ±π.
    u.renderYaw += delta(u.renderYaw, e.tyaw) * Math.min(1, dt * 16);
    if (Math.abs(delta(u.renderYaw, e.yaw)) < .0001) u.renderYaw = null;
  }
  u.firePitch = firing ? u.shotPitch : null;
  u.shotYaw = null;
  return firing;
}
