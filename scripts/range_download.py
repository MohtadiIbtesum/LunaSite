"""Read and verify consecutive ranges from a large HTTP object."""
from concurrent.futures import ThreadPoolExecutor
import time
from urllib.request import Request, urlopen

CHUNK = 2 * 1024 * 1024


def fetch_ranges(url, output, size, user_agent):
    def read_range(start):
        end = min(start + CHUNK, size) - 1
        expected = f"bytes {start}-{end}/{size}"
        request = Request(url, headers={"User-Agent": user_agent, "Range": f"bytes={start}-{end}"})
        for attempt in range(3):
            try:
                with urlopen(request, timeout=25) as response:
                    if response.status != 206 or response.headers.get("Content-Range") != expected:
                        raise ValueError(f"Expected Content-Range {expected}")
                    data = response.read(CHUNK + 1)
                if len(data) != end - start + 1:
                    raise ValueError("Range response had unexpected length")
                return data
            except (OSError, ValueError):
                if attempt == 2:
                    raise
                time.sleep(2 ** attempt)

    starts = list(range(0, size, CHUNK))
    with ThreadPoolExecutor(max_workers=8) as pool:
        for index in range(0, len(starts), 8):
            for data in pool.map(read_range, starts[index:index + 8]):
                output.write(data)
