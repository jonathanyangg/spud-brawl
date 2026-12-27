// Snapshot v1 runs over a reliable, ordered WebSocket. Each message contains one
// or more rows. The low nibble addresses a room slot. The first row for a slot
// always carries its peer ID and complete non-pose fields. Reset on reconnect.
export const META = 16, EVENTS = 32, FULL = 64, POSE_BYTES = 18;
const decoder = new TextDecoder();

export function snapshotReader(onPeer) {
  const slots = [];
  return data => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let i = 0;
    function json() {
      const size = view.getUint16(i, true);
      i += 2;
      const text = decoder.decode(new Uint8Array(view.buffer, view.byteOffset + i, size));
      i += size;
      return JSON.parse(text);
    }
    while (i < view.byteLength) {
      const flags = view.getUint8(i++), slot = flags & 15;
      const team = view.getInt8(i++);
      if (flags & FULL) {
        const [id, presence] = json();
        slots[slot] = undefined;
        onPeer(id, presence, team);
        continue;
      }
      const x = view.getInt16(i, true), y = view.getInt16(i + 2, true), z = view.getInt16(i + 4, true);
      const yaw = view.getInt32(i + 6, true), pitch = view.getInt16(i + 10, true);
      const crouch = view.getInt16(i + 12, true), slide = view.getInt16(i + 14, true);
      i += POSE_BYTES - 2;
      if (flags & META) slots[slot] = json();
      const [id, fields] = slots[slot];
      const ev = flags & EVENTS ? json() : [];
      onPeer(id, { ...fields, p: [x / 100, y / 100, z / 100], yw: yaw / 100, pt: pitch / 100,
        cr: crouch / 100, sl: slide / 100, ev }, team);
    }
  };
}
