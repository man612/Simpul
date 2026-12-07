import { fmt, money } from '../../model.js';

// Keep existing display and saved-note strings independent of numeric formulas.
export function formatToolResult(result) {
  if (!result) return '';
  switch (result.kind) {
    case 'kabel':
      return fmt(result.totalMeters) + ' m · ' + result.boxes + ' box · ' + money(result.cost);
    case 'cctv':
      return fmt(result.storageTB) + ' TB · ' + fmt(result.bandwidthMbps) + ' Mbps';
    case 'poe':
      return fmt(result.watts) + ' W';
    case 'ohm':
      return fmt(result.watts) + ' W · ' + (result.ohms === null ? '—' : fmt(result.ohms)) + ' Ω';
    case 'ups':
      return result.hours === null ? '—' : fmt(result.hours) + ' jam (asumsi 80%)';
    case 'drop':
      return fmt(result.volts) + ' V · ' + (result.percent === null ? '—' : fmt(result.percent)) + '%';
    case 'subnet':
      if (!result.valid) return 'IP/prefix tidak valid';
      return result.network + ' /' + result.prefix + ' · Mask ' + result.mask
        + ' · Akhir ' + result.broadcast + ' · ' + fmt(result.addresses) + ' alamat';
    default:
      return '';
  }
}
