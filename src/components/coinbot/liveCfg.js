import { TFS } from "../../lib/paperBot.js";

// Danh sách cặp / khung bot thật đang chạy (cfgSummary bot gửi lên) + cặp còn lệnh dù đã bị xoá khỏi danh sách
export function liveCfg(st) {
  const c = st?.cfgSummary || {}, act = Object.values(st?.active || {});
  const coins = [...new Set([...(Array.isArray(c.coins) ? c.coins : []), ...act.map((a) => a?.coin).filter(Boolean)])];
  const tfs = [...new Set([...(Array.isArray(c.tfs) ? c.tfs : []), ...act.map((a) => a?.tf)])].filter((t) => TFS[t]);
  return { coins, tfs: tfs.length ? tfs : ["4h"], cfgVer: c.cfgVer, sw: c.sw, rr: c.rr, offStreams: Array.isArray(c.offStreams) ? c.offStreams : [] };
}
