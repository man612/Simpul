// Build owns the anchor array and immutable id/warning priority fields.
// A rebuild replaces the array; async model loads only update geometry.
export function createAnchorOrder() {
  let source = null;
  let length = 0;
  let selection;
  let ordered = [];
  let sorts = 0;
  return {
    get(anchors, selected) {
      if (source !== anchors || length !== anchors.length || selection !== selected) {
        source = anchors;
        length = anchors.length;
        selection = selected;
        ordered = anchors
          .slice()
          .sort(
            (a, b) =>
              Number(b.id === selected) - Number(a.id === selected) ||
              Number(b.warning) - Number(a.warning) ||
              a.id.localeCompare(b.id),
          );
        sorts++;
      }
      return ordered;
    },
    clear() {
      source = null;
      ordered = [];
    },
    get sorts() {
      return sorts;
    },
  };
}
