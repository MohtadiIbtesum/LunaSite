from math import cos, radians, sin


def disk_state(elevation, angular_radius, horizon):
    if horizon is None:
        return None
    offset = elevation - horizon
    if offset <= -angular_radius:
        return "obstructed"
    if offset >= angular_radius:
        return "full"
    return "center_visible" if offset > 0 else "partial"


def windows(seconds, margins):
    """Find positive-margin windows with linearly interpolated crossing times."""
    if any(value is None for value in margins):
        return None
    intervals = []
    active = seconds[0] if margins[0] > 0 else None
    for a, b, left, right in zip(seconds, seconds[1:], margins, margins[1:]):
        if (left > 0) == (right > 0):
            continue
        crossing = a + (b - a) * left / (left - right)
        if right > 0:
            active = crossing
        else:
            if crossing > active:
                intervals.append((active, crossing))
            active = None
    if active is not None and seconds[-1] > active:
        intervals.append((active, seconds[-1]))
    return intervals


def intersection(first, second):
    if first is None or second is None:
        return None
    combined = []
    i = j = 0
    while i < len(first) and j < len(second):
        a, b = first[i]
        c, d = second[j]
        if max(a, c) < min(b, d):
            combined.append((max(a, c), min(b, d)))
        if b < d:
            i += 1
        else:
            j += 1
    return combined


def summarize(intervals, limit=None):
    if intervals is None:
        return None
    if limit is not None:
        intervals = [(a, min(b, limit)) for a, b in intervals if a < limit]
    hours = [(b - a) / 3600 for a, b in intervals]
    return {
        "total_hours": sum(hours),
        "longest_hours": max(hours, default=0.0),
        "initial_hours": hours[0] if intervals and intervals[0][0] == 0 else 0.0,
    }


def panel_incidence(azimuth, elevation, panel):
    az, el = map(radians, (azimuth, elevation))
    if panel == "tracking":
        return 1.0
    if panel == "vertical":
        return max(0.0, cos(az) * cos(el))
    if panel == "polar_tilt":
        tilt = radians(75)
        return max(0.0, sin(tilt) * cos(az) * cos(el) + cos(tilt) * sin(el))
    return max(0.0, sin(el))
