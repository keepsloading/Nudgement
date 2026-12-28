import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from perspectives import OpenAICompatible, ProviderChain, ProviderFailure, ProviderUnavailable, analyze_article


ARTICLE = {
    "url": "https://news.example/story",
    "title": "Parliament approves the clean energy bill",
    "language": "en",
    "article_text": "The bill passed after lawmakers argued that renewable energy would lower costs. Opponents said the transition could disrupt jobs. " * 10,
}


class MockProvider:
    def __init__(self, responses):
        self.responses = iter(responses)
        self.calls = []

    def complete_json(self, system, user):
        self.calls.append((system, user))
        return next(self.responses)


class FailingProvider:
    def complete_json(self, _system, _user):
        raise ProviderFailure("upstream_unavailable")


class RecoveringProvider:
    def __init__(self):
        self.calls = 0

    def complete_json(self, _system, _user):
        self.calls += 1
        if self.calls == 1:
            raise ProviderFailure("upstream_unavailable")
        return {"ok": True}


class PerspectivesTests(unittest.TestCase):
    def test_reuses_only_a_selected_existing_proposition(self):
        provider = MockProvider([{"issue": "A different wording", "matched_issue_index": 0,
                                  "position": "supports", "evidence": "would lower costs"}])
        result = analyze_article({**ARTICLE, "known_issues": ["The clean energy bill lowers costs"]}, provider)
        self.assertEqual(result["issue"], "The clean energy bill lowers costs")
        self.assertIn("known_issues", provider.calls[0][1])

    def test_invalid_match_does_not_replace_proposition(self):
        provider = MockProvider([{"issue": "A specific claim", "matched_issue_index": 99,
                                  "position": "unclear", "evidence": ""}])
        result = analyze_article({**ARTICLE, "known_issues": ["Another claim"]}, provider)
        self.assertEqual(result["issue"], "A specific claim")

    def test_default_analysis_never_searches(self):
        provider = MockProvider([{"issue": "The bill should pass", "position": "supports", "evidence": "would lower costs", "search_query": "clean energy bill"}])
        def unexpected_search(_query):
            self.fail("Search must be explicitly requested")
        result = analyze_article(ARTICLE, provider, unexpected_search)
        self.assertEqual(result["related_status"], "not_requested")
        self.assertEqual(result["search_query"], "clean energy bill")
        self.assertEqual(result["current"]["position"], "supports")
        self.assertEqual(len(provider.calls), 1)

    def test_returns_only_opposing_candidate_with_grounded_link_and_evidence(self):
        provider = MockProvider([
            {"issue": "whether the clean energy bill should pass", "position": "supports", "evidence": "would lower costs", "search_query": '"clean energy bill" parliament'},
            {"items": [
                {"id": "0", "position": "opposes", "evidence": "bill will raise household costs"},
                {"id": "1", "position": "supports", "evidence": "bill will lower household costs"},
            ]},
        ])
        search_calls = []

        def searcher(query):
            search_calls.append(query)
            return [
                {"id": "0", "url": "https://paper.example/a", "title": "Opposition says bill will raise household costs", "publisher": "paper.example"},
                {"id": "1", "url": "https://paper.example/b", "title": "Bill will lower household costs", "publisher": "paper.example"},
            ]

        result = analyze_article(ARTICLE, provider, searcher, lambda url: (
            ("The bill will raise household costs according to the opposition. " * 10)
            if url.endswith("/a") else ("The bill will lower household costs according to parliament. " * 10)
        ), include_related=True)
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["current"], {"position": "supports", "evidence": "would lower costs"})
        self.assertEqual(len(result["alternatives"]), 1)
        self.assertEqual(result["alternatives"][0]["url"], "https://paper.example/a")
        self.assertEqual(result["alternatives"][0]["position"], "opposes")
        self.assertEqual(search_calls, ['"clean energy bill" parliament'])

    def test_unverifiable_evidence_downgrades_current_position(self):
        provider = MockProvider([{"issue": "energy policy", "position": "supports", "evidence": "invented quote", "search_query": "energy policy"}])
        result = analyze_article(ARTICLE, provider, lambda _query: [])
        self.assertEqual(result["current"]["position"], "unclear")
        self.assertEqual(result["alternatives"], [])

    def test_search_failure_preserves_current_position(self):
        provider = MockProvider([{"issue": "energy policy", "position": "supports", "evidence": "renewable energy would lower costs", "search_query": "energy policy"}])

        def failing_search(_query):
            raise ProviderFailure("provider_rate_limited")

        result = analyze_article(ARTICLE, provider, failing_search, include_related=True)
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["current"]["position"], "supports")
        self.assertEqual(result["related_status"], "unavailable")
        self.assertEqual(result["alternatives"], [])

    def test_invalid_url_rejected(self):
        payload = {**ARTICLE, "url": "file:///etc/passwd"}
        with self.assertRaisesRegex(ValueError, "invalid_url"):
            analyze_article(payload, MockProvider([]), lambda _query: [])

    def test_short_extraction_is_rejected(self):
        payload = {**ARTICLE, "article_text": "A short access notice."}
        with self.assertRaisesRegex(ValueError, "insufficient_text"):
            analyze_article(payload, MockProvider([]), lambda _query: [])

    def test_provider_missing_is_unavailable(self):
        with patch.dict(os.environ, {"NUDGEMENT_LLM_PROVIDER": "gemini"}, clear=True):
            with self.assertRaises(ProviderUnavailable):
                analyze_article(ARTICLE, None, lambda _query: [])

    def test_provider_configuration_selects_gemini_and_groq(self):
        with patch.dict(os.environ, {"NUDGEMENT_LLM_PROVIDER": "gemini", "GEMINI_API_KEY": "test-gemini"}, clear=True):
            provider = OpenAICompatible.from_env()
            self.assertEqual(provider.base_url, "https://generativelanguage.googleapis.com/v1beta/openai")
            self.assertEqual(provider.model, "gemini-3.5-flash-lite")
            self.assertEqual(provider.api_key, "test-gemini")
        with patch.dict(os.environ, {"NUDGEMENT_LLM_PROVIDER": "groq", "GROQ_API_KEY": "test-groq"}, clear=True):
            provider = OpenAICompatible.from_env()
            self.assertEqual(provider.base_url, "https://api.groq.com/openai/v1")
            self.assertEqual(provider.model, "openai/gpt-oss-20b")
            self.assertEqual(provider.api_key, "test-groq")

    def test_provider_chain_tries_groq_after_gemini_failure(self):
        fallback = MockProvider([{"ok": True}])
        chain = ProviderChain([FailingProvider(), fallback])
        with patch("perspectives.time.sleep"):
            self.assertEqual(chain.complete_json("system", "user"), {"ok": True})
        self.assertEqual(len(fallback.calls), 1)

    def test_provider_chain_retries_transient_failure_once_before_fallback(self):
        primary = RecoveringProvider()
        fallback = MockProvider([{"other": True}])
        with patch("perspectives.time.sleep"):
            result = ProviderChain([primary, fallback]).complete_json("system", "user")
        self.assertEqual(result, {"ok": True})
        self.assertEqual(primary.calls, 2)
        self.assertEqual(fallback.calls, [])

    def test_provider_chain_orders_both_configured_keys_by_preference(self):
        env = {
            "NUDGEMENT_LLM_PROVIDER": "gemini",
            "GEMINI_API_KEY": "test-gemini",
            "GROQ_API_KEY": "test-groq",
        }
        with patch.dict(os.environ, env, clear=True):
            chain = ProviderChain.from_env()
        self.assertEqual([provider.model for provider in chain.providers], ["gemini-3.5-flash-lite", "openai/gpt-oss-20b"])

    def test_provider_accepts_single_object_wrapped_in_json_array(self):
        response = {"choices": [{"message": {"content": '[{"ok":true}]'}}]}
        with patch("perspectives._json_request", return_value=response):
            result = OpenAICompatible("https://provider.example/v1", "test-key", "test-model").complete_json("system", "user")
        self.assertEqual(result, {"ok": True})

    def test_malformed_model_result_fails_closed(self):
        provider = MockProvider([{"issue": "energy policy", "position": "supports", "evidence": "lower costs", "search_query": "energy"}, {"items": "oops"}])
        # A malformed alternatives payload produces no links, rather than fabricated ones.
        result = analyze_article(ARTICLE, provider, lambda _query: [{"id": "0", "url": "https://paper.example/a", "title": "bill will raise costs", "publisher": "paper.example"}], lambda _url: "The article text about bill will raise costs. " * 20, include_related=True)
        self.assertEqual(result["alternatives"], [])


if __name__ == "__main__":
    unittest.main()
