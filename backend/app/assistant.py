"""Convert planning questions into bounded calls to the scientific engine."""
from datetime import timedelta
import json
import os
import re
from typing import Literal, Protocol
from urllib.request import Request, urlopen

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError

from .geometry import distance_km
from .resilience import ResilienceRequest, slip_proof
from .scenarios import CATALOG, Scenario, run_scenario, utc


class Clarify(ValueError):
    pass


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=600)
    scenario: Scenario
    allow_ai: bool = False


class ToolCall(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    kind: Literal["slip", "search"]
    site_id: str | None = None
    landing_utc: AwareDatetime | None = None
    delay_days: int = Field(0, ge=-30, le=30)
    radius_km: float = Field(150, ge=1, le=500)
    sunlight_h: float = Field(8, ge=0, le=336)
    earth_h: float = Field(6, ge=0, le=336)


class Narrative(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=600)
    fields: list[str] = Field(min_length=1, max_length=12)


class LanguageProvider(Protocol):
    def ask(self, instruction: str, data: dict) -> str: ...


class Anthropic:
    def __init__(self, key, model):
        self.key, self.model = key, model

    def ask(self, instruction, data):
        request = Request("https://api.anthropic.com/v1/messages", headers={
            "x-api-key": self.key, "anthropic-version": "2023-06-01", "content-type": "application/json",
        }, data=json.dumps({
            "model": self.model, "max_tokens": 450, "system": instruction,
            "messages": [{"role": "user", "content": json.dumps(data, ensure_ascii=False)}],
        }).encode())
        with urlopen(request, timeout=18) as response:
            answer = json.load(response)
        return "".join(block["text"] for block in answer["content"] if block.get("type") == "text")


def provider():
    key, model = os.getenv("ANTHROPIC_API_KEY"), os.getenv("LUNASITE_ANTHROPIC_MODEL")
    return Anthropic(key, model) if key and model else None


def parse_local(text):
    text = text.casefold()
    match = re.search(r"(?:slipp?ed|slip|delay(?:ed)?|shift(?:ed)?)(?:\s+(?:by|of))?\s+([+-]?\d+)\s+days?\b", text)
    if match:
        return ToolCall(kind="slip", delay_days=int(match[1]))
    if not re.search(r"\b(find|search|near|recommend)\b", text):
        raise Clarify("Ask for a shift in days or a site near a named catalog location with sunlight and Earth-contact requirements.")
    preferred = sorted(CATALOG, key=lambda site: len(site["name"]), reverse=True)
    site = next((site for site in preferred if site["name"].casefold() in text), None)
    if "near" in text and site is None:
        raise Clarify("Name a location in the site catalog, such as Shackleton or Malapert Massif.")
    sunlight = re.search(r"(\d+(?:\.\d+)?)\s*(?:h|hours?)\s*(?:of\s+)?(?:sunlight|sun)\b", text)
    earth = re.search(r"(\d+(?:\.\d+)?)\s*(?:h|hours?)\s*(?:of\s+)?(?:earth|contact|dte)\b", text)
    radius = re.search(r"(\d+(?:\.\d+)?)\s*km\b", text)
    return ToolCall(kind="search", site_id=site["id"] if site else None,
                    sunlight_h=float(sunlight[1]) if sunlight else 8.0,
                    earth_h=float(earth[1]) if earth else 6.0,
                    radius_km=float(radius[1]) if radius else 150.0)


def plan_call(question, language=None):
    try:
        if language:
            response = language.ask(
                "Parse the request into a single JSON object conforming to the schema. Use an existing catalog ID or null. "
                "Omit absent fields. Search is restricted to catalog points. Return JSON only. "
                "Never propose results. If ambiguous, return {}.",
                {"question": question, "schema": ToolCall.model_json_schema(),
                 "sites": {site["id"]: site["name"] for site in CATALOG}},
            )
            return ToolCall.model_validate_json(response)
        return parse_local(question)
    except (ValidationError, OSError, KeyError, TypeError) as error:
        raise Clarify("Provide a valid site, a delay within thirty days, and explicit hour thresholds if needed.") from error


def compute_plan(base, call):
    center = next((site for site in CATALOG if site["id"] == call.site_id), None)
    if call.site_id is not None and center is None:
        raise Clarify("Choose a site available in the catalog.")
    date = call.landing_utc or base.landing_utc
    date += timedelta(days=call.delay_days)
    if not 1900 <= date.year <= 2100:
        raise Clarify("Choose a landing date from 1900 through 2100.")
    root = base.model_copy(update={"landing_utc": date})
    if center:
        root = root.model_copy(update={field: center[field] for field in ("latitude_deg", "longitude_deg", "elevation_m")})

    def row(name, site, distance, duration):
        scenario = site.model_copy(update={"duration_hours": duration})
        result = run_scenario(scenario)
        complete = result["terrain_coverage"] == "complete"
        groups = result["metrics"]["terrain" if complete else "geometric"]
        return {"site": name, "landing_utc": utc(scenario.landing_utc), "distance_km": round(distance, 2),
                "duration_h": duration, "sunlight_h": round(groups["sun"]["window"]["total_hours"], 2),
                "earth_h": round(groups["earth"]["window"]["total_hours"], 2),
                "basis": "terrain" if complete else "reference sphere",
                "verdict": result["verdict"]["status"], "reason": result["verdict"]["limiting_factor"]}

    def nearby(candidates, duration):
        output = []
        for candidate in candidates:
            lat, lon = candidate["latitude_deg"], candidate["longitude_deg"]
            distance = distance_km(root.latitude_deg, root.longitude_deg, lat, lon)
            if distance > call.radius_km:
                continue
            target = root.model_copy(update={"latitude_deg": lat, "longitude_deg": lon, "elevation_m": candidate["elevation_m"]})
            report = row(candidate["name"], target, distance, duration)
            if report["basis"] == "terrain":
                output.append((report, target))
        return output

    if call.kind == "slip":
        name = center["name"] if center else "Selected coordinates"
        original = row(name, root.model_copy(update={"landing_utc": date - timedelta(days=call.delay_days)}), 0, 24)
        shifted = row(name, root, 0, 24)
        alternatives = [
            report for report, _ in nearby((site for site in CATALOG if site["status"] == "candidate"), 24)
            if report["verdict"] in ("PASS", "MARGINAL") and report["distance_km"] > 0
        ]
        alternatives.sort(key=lambda item: (item["verdict"] != "PASS", -item["sunlight_h"] - item["earth_h"], item["distance_km"]))
        return {"kind": "slip", "delay_days": call.delay_days, "rows": [original, shifted, *alternatives[:3]]}

    duration = 24 if max(call.sunlight_h, call.earth_h) <= 24 else 336
    eligible = [candidate for candidate in CATALOG if candidate["latitude_deg"] <= -80]
    matches = []
    for report, scenario in nearby(eligible, duration):
        if report["sunlight_h"] >= call.sunlight_h and report["earth_h"] >= call.earth_h:
            if 1900 <= (date - timedelta(days=30)).year and (date + timedelta(days=30)).year <= 2100:
                score = slip_proof(ResilienceRequest(scenario=scenario))["score"]
                report["slip_proof_percent"] = round(score, 2) if score is not None else None
            matches.append(report)
    matches.sort(key=lambda item: (-(item.get("slip_proof_percent") or 0), item["distance_km"]))
    return {"kind": "search", "requirements": {"sunlight_h": call.sunlight_h, "earth_h": call.earth_h,
            "radius_km": call.radius_km, "duration_h": duration}, "rows": matches[:5], "match_count": len(matches)}


# Provider prose may refer to named result fields. Numeric statements are rendered
# exclusively from the result cards, including when the provider tries number words.
NUMBER_WORDS = re.compile(
    r"\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|"
    r"seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|"
    r"billion|half|quarter|double|twice|triple|dozen|couple)\b", re.IGNORECASE,
)


def valid_narrative(narrative, facts):
    if any(character.isnumeric() for character in narrative.text) or NUMBER_WORDS.search(narrative.text):
        return False
    fields = set(facts)
    if facts["rows"]:
        fields.update(facts["rows"][0])
    return all(field in fields for field in narrative.fields)


def explain(facts, language=None):
    if facts["kind"] == "slip":
        original, shifted = facts["rows"][:2]
        fallback = ("The first two cards compare the same location at the nominal and shifted landing times. "
                    f"The verdict changes from {original['verdict']} to {shifted['verdict']}."
                    if original["verdict"] != shifted["verdict"] else
                    f"The nominal and shifted landings both return {shifted['verdict']}. Inspect the computed visibility in the cards.")
        fields = ["verdict", "sunlight_h", "earth_h"]
    else:
        fallback = ("These catalog sites meet the requested visibility thresholds. The cards show computed totals and their horizon basis."
                    if facts["rows"] else "No catalog sites with complete terrain coverage met the requested thresholds.")
        fields = ["requirements", "match_count"]
    if language:
        try:
            response = language.ask(
                "Explain the computed result. Return JSON with text and fields, a list of exact field names from the result. "
                "Use no numbers, dates, number words, or quantities in text. Numeric cards render all numbers directly. "
                "Only describe the supplied result. Do not invent values, events, or guarantees.", facts)
            narrative = Narrative.model_validate_json(response)
            if valid_narrative(narrative, facts):
                return {**narrative.model_dump(), "mode": "anthropic"}
        except (OSError, ValidationError, KeyError, TypeError):
            pass
    return {"text": fallback, "fields": fields, "mode": "deterministic"}


def answer(question):
    language = provider() if question.allow_ai else None
    call = plan_call(question.question, language)
    result = compute_plan(question.scenario, call)
    return {"result": result, "explanation": explain(result, language)}
