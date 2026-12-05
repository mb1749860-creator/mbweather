import MODEL from './data/wmm.json';

// World Magnetic Model 2025 (NOAA/BGS, public domain coefficients). Computes declination at the surface.
const A = 6378.137, F = 1 / 298.257223563, RE = 6371.2;
const E2 = F * (2 - F);

export function magVar(latDeg: number, lonDeg: number, date = new Date()): { decl: number; incl: number } {
    const rad = Math.PI / 180;
    const lat = latDeg * rad, lon = lonDeg * rad;
    const rc = A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
    const p = rc * Math.cos(lat), z = rc * (1 - E2) * Math.sin(lat);
    const r = Math.hypot(p, z);
    const phiG = Math.asin(z / r); // geocentric latitude
    const th = Math.PI / 2 - phiG;
    const N = MODEL.n;
    const yr = date.getUTCFullYear() + (date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / (365.25 * 86400000);
    const dt = yr - MODEL.epoch;
    const idx = (n: number, m: number) => (n * (n + 1)) / 2 + m;
    const g: number[] = [], h: number[] = [];
    for (let n = 1; n <= N; n++) for (let m = 0; m <= n; m++) {
        const i = idx(n, m);
        g[i] = MODEL.g[i] + (n <= MODEL.ns ? dt * MODEL.dg[i] : 0);
        h[i] = MODEL.h[i] + (n <= MODEL.ns ? dt * MODEL.dh[i] : 0);
    }
    const st = Math.sin(th), ct = Math.cos(th);
    const P: number[][] = [], dP: number[][] = [];
    for (let n = 0; n <= N; n++) { P[n] = []; dP[n] = []; }
    P[0][0] = 1; dP[0][0] = 0;
    for (let n = 1; n <= N; n++) for (let m = 0; m <= n; m++) {
        if (n === m) {
            const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
            P[n][n] = k * st * P[n - 1][n - 1];
            dP[n][n] = k * (st * dP[n - 1][n - 1] + ct * P[n - 1][n - 1]);
        } else {
            const k = Math.sqrt(n * n - m * m);
            const k2 = n - 1 >= m ? Math.sqrt((n - 1) ** 2 - m * m) : 0;
            const p2 = n - 2 >= m ? P[n - 2][m] : 0, d2 = n - 2 >= m ? dP[n - 2][m] : 0;
            P[n][m] = ((2 * n - 1) * ct * P[n - 1][m] - k2 * p2) / k;
            dP[n][m] = ((2 * n - 1) * (ct * dP[n - 1][m] - st * P[n - 1][m]) - k2 * d2) / k;
        }
    }
    let br = 0, bt = 0, bp = 0;
    for (let n = 1; n <= N; n++) {
        const rp = Math.pow(RE / r, n + 2);
        for (let m = 0; m <= n; m++) {
            const i = idx(n, m);
            const c = g[i] * Math.cos(m * lon) + h[i] * Math.sin(m * lon);
            const s = g[i] * Math.sin(m * lon) - h[i] * Math.cos(m * lon);
            br += rp * (n + 1) * c * P[n][m];
            bt -= rp * c * dP[n][m];
            bp += (rp * m * s * P[n][m]) / st;
        }
    }
    const psi = phiG - lat;
    const x0 = -bt, y = bp, z0 = -br;
    const x = x0 * Math.cos(psi) - z0 * Math.sin(psi);
    const zz = x0 * Math.sin(psi) + z0 * Math.cos(psi);
    return { decl: Math.atan2(y, x) / rad, incl: Math.atan2(zz, Math.hypot(x, y)) / rad };
}
