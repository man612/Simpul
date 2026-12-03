export const fileHashPattern = /^[a-f0-9]{64}$/;
export const base64PrefixPattern = /^data:[^,]*;base64,$/i;

export function fileSlots(record) {
  const slots = [];
  if (record.kind === 'floor') slots.push({ field: 'background' });
  if (record.kind === 'floor' || record.kind === 'device') slots.push({ field: 'modelGLB' });
  if (Array.isArray(record.attachments)) {
    record.attachments.forEach((entry, index) => {
      if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) slots.push({ field: 'url', index });
    });
  }
  return slots;
}

export function fileOwner(record, index) {
  return index === undefined ? record : record.attachments[index];
}
