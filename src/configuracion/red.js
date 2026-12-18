// Direcciones de este computador en la red local (Wi-Fi o cable).
import os from 'node:os';

export function direccionesLocales() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((d) => d.family === 'IPv4' && !d.internal && !d.address.startsWith('169.254.')) // 169.254: sin red
    .map((d) => d.address);
}
