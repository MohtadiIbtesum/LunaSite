"""Render the locally recomputed Horizons error comparison as an SVG."""
from pathlib import Path
from xml.sax.saxutils import escape

from backend.app.validation import reference_comparison


def main():
    report = reference_comparison()
    ceiling = max(*report["max"].values(), 1e-7)
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="820" height="365" viewBox="0 0 820 365">',
           '<rect width="820" height="365" fill="#0d1723"/>',
           '<g font-family="system-ui" fill="#ecf3fb">',
           '<text x="24" y="32" font-size="20">Absolute errors against JPL Horizons</text>']
    for index, row in enumerate(report["rows"]):
        y = 58 + index * 42
        label = escape(f'{row["site"]} · {row["body"]}')
        svg.append(f'<text x="24" y="{y + 16}" font-size="13">{label}</text>')
        for offset, key, color in ((0, "az", "#65d9e9"), (13, "el", "#f4be57")):
            value = row[key + "_error"]
            width = 440 * value / ceiling
            bar_y = y + offset
            svg.extend([f'<rect x="200" y="{bar_y}" width="{width:.2f}" height="9" fill="{color}"/>',
                        f'<text x="{208 + width:.2f}" y="{bar_y + 8}" font-size="9">{value:.8f}°</text>'])
    svg.extend(['<text x="24" y="335" fill="#65d9e9">Azimuth</text>',
                '<text x="120" y="335" fill="#f4be57">Elevation</text>', '</g></svg>'])
    Path("notebooks/horizons-errors.svg").write_text("\n".join(svg) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
