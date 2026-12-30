import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import ReplayTrainer from "../src/components/ReplayTrainer.jsx";
import RuleBacktest from "../src/components/RuleBacktest.jsx";
import { CHART_TF } from "../src/lib/ta.js";

// Bấm Backtest lúc biểu đồ đang ở bất kỳ khung nào cũng phải mở được (30m, 2H, 1 tháng… từng làm sập trang)
describe("backtest mở được ở mọi khung biểu đồ", () => {
  for (const tf of Object.keys(CHART_TF)) {
    it(tf, () => {
      const props = { sym: "BTC", tf, market: "futures", fx: false };
      expect(() => renderToString(createElement(ReplayTrainer, props))).not.toThrow();
      expect(() => renderToString(createElement(RuleBacktest, props))).not.toThrow();
    });
  }
});
