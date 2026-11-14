from .metrics import intersection, summarize, windows


def environmental_metrics(seconds, samples, terrain_margins, geometric_margins):
    def report(body, margins):
        visible = windows(seconds, margins)
        peak = max(samples, key=lambda sample: sample[body]["elevation_deg"])
        low = min(sample[body]["elevation_deg"] for sample in samples)
        result = {
            "maximum_elevation_deg": peak[body]["elevation_deg"],
            "maximum_elevation_utc": peak["utc"],
            "minimum_elevation_deg": low,
            "mean_visible_elevation_deg": None,
            "shadow_intervals": None,
            "shadow_hours": None,
        }
        if visible is None:
            return result

        # Integrate linearly interpolated elevation only over visible segments.
        index = 0
        integral = 0.0
        duration = 0.0
        for start, end in visible:
            while seconds[index + 1] <= start:
                index += 1
            while index < len(seconds) - 1 and seconds[index] < end:
                a, b = seconds[index:index + 2]
                left, right = max(a, start), min(b, end)
                elevation = samples[index][body]["elevation_deg"]
                delta = samples[index + 1][body]["elevation_deg"] - elevation
                integral += (right - left) * (elevation + delta * ((left + right) / 2 - a) / (b - a))
                duration += right - left
                if end < b:
                    break
                index += 1
        if duration:
            result["mean_visible_elevation_deg"] = integral / duration
        if body == "sun":
            shadow = windows(seconds, [-margin for margin in margins])
            result.update(shadow_intervals=len(shadow), shadow_hours=summarize(shadow)["total_hours"])
        return result

    return {
        basis: {body: report(body, margins[body]) for body in ("sun", "earth")}
        for basis, margins in (("terrain", terrain_margins), ("geometric", geometric_margins))
    }


def event_windows(seconds, margins):
    intervals = {body: windows(seconds, margins[body]) for body in ("sun", "earth")}
    intervals["golden"] = intersection(intervals["sun"], intervals["earth"])
    return intervals
