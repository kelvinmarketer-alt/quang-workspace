// Chữ tên đường giá ngang (Vùng KL lớn, Đỉnh bảo vệ, AI vào…) vẽ bằng một lớp riêng, sát mép phải khung giá.
// Để thư viện tự vẽ thì kéo biểu đồ trên máy yếu bị khựng (đo 30/12: 19 khung trễ trên 150, vẽ riêng còn 3).
const H = 15, FONT = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export class LineTitles {
  constructor() {
    this.items = []; this.series = null; this.req = null; this.w = new Map();
    const paint = (ctx, size) => {
      if (!this.series || !this.items.length) return;
      const at = [];
      for (const it of this.items) { const y = this.series.priceToCoordinate(it.price); if (y != null && y > -H && y < size.height + H) at.push({ ...it, y }); }
      if (!at.length) return;
      at.sort((a, b) => a.y - b.y);
      ctx.save(); ctx.font = FONT; ctx.textBaseline = "middle";
      let last = -Infinity;
      for (const it of at) {
        const y = Math.max(it.y, last + H); last = y; // hai đường sát nhau → đẩy nhãn dưới xuống, khỏi đè chữ
        let w = this.w.get(it.title);
        if (w == null) { w = Math.ceil(ctx.measureText(it.title).width) + 10; this.w.set(it.title, w); }
        ctx.fillStyle = it.color; ctx.fillRect(size.width - w - 2, Math.round(y - H / 2), w, H - 1);
        ctx.fillStyle = "#0b0c0f"; ctx.fillText(it.title, size.width - w + 3, Math.round(y));
      }
      ctx.restore();
    };
    const view = { zOrder: () => "top", renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => paint(context, mediaSize)) }) };
    this.views = [view];
  }
  attached({ series, requestUpdate }) { this.series = series; this.req = requestUpdate; }
  detached() { this.series = null; this.req = null; }
  paneViews() { return this.views; }
  set(items) { this.items = items; this.req?.(); }
}

// Tên tầng phụ (RSI, MACD, CVD…) ghi ở góc trên bên trái tầng, như TradingView — cũng tự vẽ cho nhẹ.
export class PaneName {
  constructor(text, color) {
    this.text = text; this.color = color; this.req = null;
    const last = () => this.host?.chart?.panes?.().length - 1 === this.host?.series?.getPane?.().paneIndex?.();
    const paint = (ctx, h) => { ctx.save(); ctx.font = FONT; ctx.textBaseline = "top"; ctx.fillStyle = this.color; ctx.fillText(this.text, h < 64 && last() ? 48 : 6, 4); /* tầng thấp ở đáy: né logo TradingView */ ctx.restore(); };
    const view = { zOrder: () => "top", renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => paint(context, mediaSize.height)) }) };
    this.views = [view];
  }
  attached(host) { this.host = host; this.req = host.requestUpdate; }
  detached() { this.host = this.req = null; }
  paneViews() { return this.views; }
  set(text) { if (text !== this.text) { this.text = text; this.req?.(); } }
}
// gắn tên vào đường đầu tiên của tầng (gỡ đường là gỡ luôn tên)
export const nameSeries = (series, text, color) => { const p = new PaneName(text, color); series.attachPrimitive?.(p); return p; };
