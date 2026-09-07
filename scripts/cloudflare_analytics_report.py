#!/usr/bin/env python3
"""Generate a weekly Cloudflare Web Analytics report for AGI Radar.

The script reads credentials from ~/.codex/secrets/agi-radar-cloudflare.env by
default. It never prints the token.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request
import urllib.parse
from pathlib import Path
from typing import Any


DEFAULT_ENV = Path.home() / ".codex" / "secrets" / "agi-radar-cloudflare.env"
GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql"
DEFAULT_REPORT_DIR = Path("reports") / "analytics"


QUERY = """
query(
  $accountTag: string!,
  $siteTag: string!,
  $start: Time!,
  $end: Time!,
  $prevStart: Time!
) {
  viewer {
    accounts(filter: {accountTag: $accountTag}) {
      current: rumPageloadEventsAdaptiveGroups(
        limit: 1,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end}
      ) { count sum { visits } }
      previous: rumPageloadEventsAdaptiveGroups(
        limit: 1,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $prevStart, datetime_lt: $start}
      ) { count sum { visits } }
      daily: rumPageloadEventsAdaptiveGroups(
        limit: 10,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end},
        orderBy: [date_ASC]
      ) { count sum { visits } dimensions { date } }
      referrers: rumPageloadEventsAdaptiveGroups(
        limit: 10,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end},
        orderBy: [sum_visits_DESC]
      ) { count sum { visits } dimensions { refererHost refererScheme } }
      countries: rumPageloadEventsAdaptiveGroups(
        limit: 10,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end},
        orderBy: [sum_visits_DESC]
      ) { count sum { visits } dimensions { countryName } }
      devices: rumPageloadEventsAdaptiveGroups(
        limit: 10,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end},
        orderBy: [sum_visits_DESC]
      ) { count sum { visits } dimensions { deviceType } }
      browsers: rumPageloadEventsAdaptiveGroups(
        limit: 10,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end},
        orderBy: [sum_visits_DESC]
      ) { count sum { visits } dimensions { userAgentBrowser } }
      pages: rumPageloadEventsAdaptiveGroups(
        limit: 10,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end},
        orderBy: [sum_visits_DESC]
      ) { count sum { visits } dimensions { requestHost requestPath } }
      perf: rumPerformanceEventsAdaptiveGroups(
        limit: 1,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end}
      ) {
        count
        avg { pageLoadTime responseTime requestTime firstContentfulPaint }
        quantiles {
          pageLoadTimeP50 pageLoadTimeP75 pageLoadTimeP90
          responseTimeP50 requestTimeP50 firstContentfulPaintP50
        }
        sum { visits }
      }
      vitals: rumWebVitalsEventsAdaptiveGroups(
        limit: 1,
        filter: {siteTag: $siteTag, bot: 0, datetime_geq: $start, datetime_lt: $end}
      ) {
        count
        quantiles {
          largestContentfulPaintP50 largestContentfulPaintP75
          firstContentfulPaintP50 firstContentfulPaintP75
          cumulativeLayoutShiftP50 cumulativeLayoutShiftP75
          interactionToNextPaintP50 interactionToNextPaintP75
          timeToFirstByteP50 timeToFirstByteP75
        }
        sum { visits }
      }
    }
  }
}
"""


def load_env(path: Path) -> dict[str, str]:
    if not path.exists():
        raise SystemExit(f"Missing credentials file: {path}")
    values: dict[str, str] = {}
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    required = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_SITE_TAG"]
    missing = [key for key in required if not values.get(key)]
    if missing:
        raise SystemExit(f"Missing required env values: {', '.join(missing)}")
    return values


def gql(token: str, query: str, variables: dict[str, Any]) -> dict[str, Any]:
    payload = json.dumps({"query": query, "variables": variables}).encode("utf-8")
    request = urllib.request.Request(
        GRAPHQL_URL,
        data=payload,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        raise SystemExit(f"Cloudflare API HTTP {error.code}: {body}") from error
    errors = result.get("errors")
    if errors:
        raise SystemExit("Cloudflare GraphQL errors: " + json.dumps(errors, ensure_ascii=False))
    return result


def visits(row: dict[str, Any] | None) -> int | None:
    if not row:
        return 0
    summed = row.get("sum") or {}
    value = summed.get("visits")
    return int(value) if value is not None else None


def page_loads(row: dict[str, Any] | None) -> int | None:
    if not row:
        return 0
    value = row.get("count")
    return int(value) if value is not None else None


def metric_text(value: int | None) -> str:
    return str(value) if value is not None else "暂无数据"


def microseconds_to_seconds(value: Any) -> float | None:
    if value is None:
        return None
    return round(float(value) / 1_000_000, 2)


def seconds_text(value: Any) -> str:
    seconds = microseconds_to_seconds(value)
    if seconds is None:
        return "暂无数据"
    return f"{seconds}s"


def pct_change(current: int | None, previous: int | None) -> str:
    if current is None or previous is None:
        return "指标缺失，无法比较"
    if previous <= 0:
        return "暂无上周期基线"
    delta = current - previous
    pct = delta / previous * 100
    sign = "+" if delta >= 0 else ""
    return f"{sign}{delta} ({sign}{pct:.1f}%)"


def list_rows(rows: list[dict[str, Any]], label_fn) -> list[str]:
    output = []
    for row in rows:
        label = label_fn(row.get("dimensions") or {})
        if not label:
            label = "direct / unknown"
        output.append(f"- {label}: {metric_text(visits(row))} 次访问 / {metric_text(page_loads(row))} 次页面加载")
    return output or ["- 暂无数据"]


def build_report(data: dict[str, Any], start: dt.datetime, end: dt.datetime) -> str:
    account = ((data.get("data") or {}).get("viewer") or {}).get("accounts") or []
    if not account:
        raise SystemExit("No account returned. Check token scope and account id.")
    a = account[0]

    current = visits((a.get("current") or [None])[0])
    previous = visits((a.get("previous") or [None])[0])
    current_pages = page_loads((a.get("current") or [None])[0])
    previous_pages = page_loads((a.get("previous") or [None])[0])
    vitals = ((a.get("vitals") or [{}])[0]).get("quantiles") or {}
    perf = ((a.get("perf") or [{}])[0]).get("quantiles") or {}
    fcp = vitals.get("firstContentfulPaintP50")
    if fcp is None:
        fcp = perf.get("firstContentfulPaintP50")
    cls = vitals.get("cumulativeLayoutShiftP50")

    lines = [
        "# AGI Radar Weekly Analytics",
        "",
        f"统计周期：{start.strftime('%Y-%m-%d %H:%M UTC')} 到 {end.strftime('%Y-%m-%d %H:%M UTC')}",
        "",
        "## 总览",
        "",
        f"- 访问次数（sum.visits）：{metric_text(current)}；环比：{pct_change(current, previous)}",
        f"- 页面加载（count）：{metric_text(current_pages)}；环比：{pct_change(current_pages, previous_pages)}",
        "",
        "## 统计口径",
        "",
        "- 数据来自 Cloudflare Web Analytics 的 RUM 事件，并已过滤 Cloudflare 标记的 bot。",
        "- 访问次数不等于独立访客人数，页面加载也不等于真人数量。0 表示未记录到事件，不证明没有人打开网站。",
        "- 浏览器拦截、脚本失败与隐私设置可能漏报。样本不足时不推断宣传因果。",
        "- Cloudflare Web Analytics 不支持 UTM 参数或自定义事件；来源域名不等于宣传渠道归因。",
        "- https://developers.cloudflare.com/web-analytics/faq/",
        "- 它会包含真实用户访问，也会包含我们自己打开普通线上链接时产生的测试访问。",
        "- 使用 /test.html 或带 internal_test=1、test、utm_source=internal_test 参数的链接时，页面不会加载 Cloudflare 统计脚本。",
        "- 直接调用 Cloudflare API、运行本地脚本、打开本地 file:// 或 localhost 页面不会计入访问量。",
        "",
        "## 每日访问",
        "",
        *list_rows(a.get("daily") or [], lambda d: d.get("date")),
        "",
        "## 来源",
        "",
        "Cloudflare RUM 分组为估算值；小样本时以趋势判断为主。",
        "",
        *list_rows(
            a.get("referrers") or [],
            lambda d: d.get("refererHost") or ("direct / unknown" if d.get("refererScheme") == "unknown" else ""),
        ),
        "",
        "## 国家 / 地区",
        "",
        *list_rows(a.get("countries") or [], lambda d: d.get("countryName")),
        "",
        "## 设备",
        "",
        *list_rows(a.get("devices") or [], lambda d: d.get("deviceType")),
        "",
        "## 浏览器",
        "",
        *list_rows(a.get("browsers") or [], lambda d: d.get("userAgentBrowser")),
        "",
        "## 页面",
        "",
        *list_rows(
            a.get("pages") or [],
            lambda d: f"{d.get('requestHost', '')}{d.get('requestPath', '')}".strip(),
        ),
        "",
        "## 性能",
        "",
        f"- FCP P50：{seconds_text(fcp)}",
        f"- LCP P50：{seconds_text(vitals.get('largestContentfulPaintP50'))}",
        f"- TTFB P50：{seconds_text(vitals.get('timeToFirstByteP50'))}",
        f"- INP P50：{seconds_text(vitals.get('interactionToNextPaintP50'))}",
        f"- CLS P50：{cls if cls is not None else '暂无数据'}",
        f"- Page Load P50：{seconds_text(perf.get('pageLoadTimeP50'))}",
        f"- Page Load P90：{seconds_text(perf.get('pageLoadTimeP90'))}",
        "",
        "## 建议",
        "",
        "- UTM 链接需配合已启用的本站操作采集；仅加参数不会出现在 Cloudflare Web Analytics 周报中。",
        "- 如果微信来源继续增长，优先复查移动端首屏、投票入口和分享卡片文案。",
        "- 性能异常时先优化缩略图与懒加载，保留用户下载的高清头像原图。",
        "- 如果国家 / 地区长期集中在少数地区，推广复盘时不要过度解释小样本。",
    ]
    lines.extend(funnel_lines(data.get("funnel")))
    return "\n".join(lines)


def funnel_lines(funnel: dict | None) -> list[str]:
    lines = ["", "## 行为与转化路径", ""]
    if not funnel or "rows" not in funnel:
        return lines + ["- 本站操作采集尚未配置或本次读取不可用；没有可核验的转化率，不能按 0% 处理。"]
    lines += ["- 单位：一次页面打开，不是独立用户；同页同类行为只计首次。分母是本期采集到的页面打开。",
              "- 问卷打开不等于提交成功；下载点击不等于保存成功。问卷完成数须独立核验。"]
    if not funnel["rows"]:
        return lines + ["- 本期未采集到行为事件；转化率无有效分母。"]
    for row in funnel["rows"]:
        total = row["page_views"]
        rate = f"{row['survey_open'] / total:.1%}" if total else "暂无有效分母"
        lines.append(f"- {row['source']} / {row['campaign']}：页面打开 {total}；头像预览 {row['avatar_open']}；来源打开 {row['source_open']}；下载点击 {row['download_click']}；复制成功 {row['copy_success']}；问卷打开 {row['survey_open']}（{rate}）；先看头像再打开问卷 {row['avatar_then_survey']}。")
    return lines


def load_funnel(env: dict[str, str], start: dt.datetime, end: dt.datetime) -> dict | None:
    endpoint = env.get("RADAR_ACTIONS_REPORT_URL")
    token = env.get("RADAR_ACTIONS_REPORT_TOKEN")
    if not endpoint or not token:
        return None
    parsed = urllib.parse.urlsplit(endpoint)
    if parsed.scheme != "https" or parsed.username or parsed.password or parsed.path != "/report":
        return None

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    query = urllib.parse.urlencode({"start": start.isoformat(), "end": end.isoformat()})
    url = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, query, ""))
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=15) as response:
            data = json.load(response)
        return data if data.get("unit") == "page_view_not_unique_person" else None
    except (urllib.error.URLError, ValueError, TimeoutError):
        return None


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate AGI Radar Cloudflare analytics report.")
    parser.add_argument("--env-file", type=Path, default=DEFAULT_ENV)
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--end", help="UTC end time, ISO format. Defaults to now.")
    parser.add_argument("--json", action="store_true", help="Print raw API data as JSON.")
    parser.add_argument("--output", type=Path, help="Write the report to a Markdown or JSON file.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_REPORT_DIR,
        help="Directory used by --write-default. Defaults to reports/analytics.",
    )
    parser.add_argument(
        "--write-default",
        action="store_true",
        help="Write Markdown to reports/analytics/YYYY-MM-DD.md based on the report end date.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    env = load_env(args.env_file)
    if args.end:
        end = dt.datetime.fromisoformat(args.end.replace("Z", "+00:00")).astimezone(dt.timezone.utc)
    else:
        end = dt.datetime.now(dt.timezone.utc)
    start = end - dt.timedelta(days=args.days)
    prev_start = start - dt.timedelta(days=args.days)
    variables = {
        "accountTag": env["CLOUDFLARE_ACCOUNT_ID"],
        "siteTag": env["CLOUDFLARE_SITE_TAG"],
        "start": start.isoformat().replace("+00:00", "Z"),
        "end": end.isoformat().replace("+00:00", "Z"),
        "prevStart": prev_start.isoformat().replace("+00:00", "Z"),
    }
    result = gql(env["CLOUDFLARE_API_TOKEN"], QUERY, variables)
    result["funnel"] = load_funnel(env, start, end)
    if args.json:
        output = json.dumps({"range": variables, "result": result}, ensure_ascii=False, indent=2)
    else:
        output = build_report(result, start, end)
    if args.write_default and not args.output:
        args.output = args.output_dir / f"{end.date().isoformat()}.md"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(output + "\n", encoding="utf-8")
        print(f"Wrote {args.output}")
    else:
        print(output)
    return 0


if __name__ == "__main__":
    sys.exit(main())
