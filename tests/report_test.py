import datetime as dt
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("report", Path(__file__).resolve().parents[1] / "scripts/cloudflare_analytics_report.py")
report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(report)

class MetricsTest(unittest.TestCase):
    def test_zero_and_missing_are_not_page_loads(self):
        self.assertEqual(report.visits({"count": 8, "sum": {"visits": 0}}), 0)
        self.assertIsNone(report.visits({"count": 8}))
        self.assertEqual(report.page_loads({"count": 8}), 8)

    def test_report_separates_metrics_and_unknown_conversion(self):
        now = dt.datetime.now(dt.timezone.utc)
        data = {"data": {"viewer": {"accounts": [{"current": [{"count": 8, "sum": {"visits": 0}}]}]}}}
        text = report.build_report(data, now - dt.timedelta(days=7), now)
        self.assertIn("sum.visits）：0", text)
        self.assertIn("页面加载（count）：8", text)
        self.assertIn("不能按 0%", text)
        self.assertNotIn("访问 / 页面加载：", text)

if __name__ == "__main__":
    unittest.main()
