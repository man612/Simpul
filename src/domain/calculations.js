import { num } from './numbers.js';

// Pure calculations. Units and legacy rounding/coercion are unchanged.
// P2-05 owns future formula and validation improvements, not this refactor.
/**
 * @param {string} tool
 * @param {{ ip: string, [key: string]: string | number | undefined }} values
 */
export function calculateTool(tool, values) {
  /** @param {string} key */
  const n = key => num(values[key]);
  switch (tool) {
    case 'kabel': {
      const total = n('count') * (n('length') + n('slack')) * (1 + n('reserve') / 100);
      const boxes = n('roll') ? Math.ceil(total / n('roll')) : 0;
      return { kind: tool, totalMeters: total, boxes, cost: boxes * n('price') };
    }
    case 'cctv':
      return {
        kind: tool,
        storageTB: (n('count') * n('bitrate') * 3600 * n('hours') * n('days')) / 8e6,
        bandwidthMbps: n('count') * n('bitrate'),
      };
    case 'poe':
      return { kind: tool, watts: n('count') * n('watts') * (1 + n('reserve') / 100) };
    case 'ohm':
      return {
        kind: tool,
        watts: n('voltage') * n('current'),
        ohms: n('current') ? n('voltage') / n('current') : null,
      };
    case 'ups':
      return { kind: tool, hours: n('watts') ? (n('capacity') * 0.8) / n('watts') : null };
    case 'drop':
      return {
        kind: tool,
        volts: n('current') * n('resistance'),
        percent: n('voltage') ? ((n('current') * n('resistance')) / n('voltage')) * 100 : null,
      };
    case 'subnet': {
      const octets = values.ip.split('.').map(Number);
      const prefix = Number(values.prefix);
      if (
        octets.length !== 4 ||
        !octets.every(x => Number.isInteger(x) && x >= 0 && x <= 255) ||
        !Number.isInteger(prefix) ||
        prefix < 0 || prefix > 32
      ) {
        return { kind: tool, valid: false };
      }
      const ip = octets.reduce((x, y) => ((x << 8) | y) >>> 0, 0);
      const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
      const network = (ip & mask) >>> 0;
      const broadcast = (network | ~mask) >>> 0;
      /** @param {number} x */
      const show = x => [24, 16, 8, 0].map(s => (x >>> s) & 255).join('.');
      return {
        kind: tool, valid: true, prefix,
        network: show(network), mask: show(mask), broadcast: show(broadcast),
        addresses: 2 ** (32 - prefix),
      };
    }
    default:
      return null;
  }
}
