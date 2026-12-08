// Conservative comparison of immutable JSON record inputs. New arrays or
// shallow copies alone do not require rebuilding a scene. Nested changes
// must replace references; do not mutate workspace records in place.
function sameRecord(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && Object.is(a[key], b[key]));
}

function sameRecords(a, b) {
  return a === b || (a.length === b.length && a.every((record, i) => sameRecord(record, b[i])));
}

export function sameSceneInputs(previous, next) {
  return !!previous && sameRecord(previous.floor, next.floor) &&
    sameRecords(previous.rooms, next.rooms) &&
    sameRecords(previous.devices, next.devices) &&
    sameRecords(previous.cables, next.cables);
}
