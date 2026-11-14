from backend.app.assistant import Clarify, Narrative, explain, parse_local, plan_call, valid_narrative
import pytest


def test_parse_common_offline_queries():
    assert parse_local("Our launch slipped 10 days. What are our options?").delay_days == 10
    query = parse_local("Find a site near Shackleton with at least 100 h of sunlight and 6 h of Earth contact.")
    assert (query.site_id, query.sunlight_h, query.earth_h) == ("shackleton", 100, 6)
    with pytest.raises(Clarify):
        parse_local("Find a site near Atlantis")


def test_language_rejects_numbers_and_unknown_fields():
    result = {"kind": "search", "requirements": {}, "rows": [], "match_count": 0}
    for text in ("It lasts 999 hours.", "It lasts ninety hours.", "It lasts ⅔ of the day."):
        assert not valid_narrative(Narrative(text=text, fields=["match_count"]), result)
    assert not valid_narrative(Narrative(text="See the report.", fields=["invented"]), result)
    assert valid_narrative(Narrative(text="The search did not find a match.", fields=["match_count"]), result)

    class Provider:
        def ask(self, *_):
            return '{"text":"It lasts 999 hours.","fields":["match_count"]}'

    assert explain(result, Provider())["mode"] == "deterministic"
    with pytest.raises(Clarify):
        plan_call("invalid", Provider())
