import json
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import httpx
import main
from fastapi.testclient import TestClient


class DualVerificationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(main.app)

    def test_missing_gemini_environment_variable_is_not_configured(self) -> None:
        with patch.dict(os.environ), patch.object(main, "load_dotenv") as load_dotenv:
            os.environ.pop("GEMINI_API_KEY", None)
            api_key = main._load_gemini_api_key()

        self.assertEqual(api_key, "")
        load_dotenv.assert_called_once_with(
            Path(main.__file__).resolve().with_name(".env"),
            override=False,
        )

    def test_present_gemini_environment_variable_is_loaded(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-gemini-key"}), patch.object(
            main,
            "load_dotenv",
        ) as load_dotenv:
            api_key = main._load_gemini_api_key()

        self.assertEqual(api_key, "mocked-gemini-key")
        load_dotenv.assert_called_once_with(
            Path(main.__file__).resolve().with_name(".env"),
            override=False,
        )

    def test_ollama_answer_is_reviewed_and_corrected_by_gemini(self) -> None:
        review = main.GeminiReview(
            feedback="The draft missed an important qualification.",
            corrected_answer="Corrected final answer.",
        )
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_ollama",
            new=AsyncMock(return_value="Original Ollama answer."),
        ) as ollama, patch.object(
            main,
            "_review_with_gemini",
            return_value=review,
        ) as gemini:
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "reply": "Corrected final answer.",
                "original_reply": "Original Ollama answer.",
                "verification_status": "verified",
                "verification_feedback": "The draft missed an important qualification.",
                "providers_used": ["ollama", "gemini"],
                "model": main.OLLAMA_MODEL,
                "provider": "ollama",
            },
        )
        ollama.assert_awaited_once()
        gemini.assert_called_once_with("Question", "Original Ollama answer.")

    def test_missing_gemini_key_returns_ollama_answer_unverified(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", ""), patch.object(
            main,
            "_generate_with_ollama",
            new=AsyncMock(return_value="Original Ollama answer."),
        ), patch.object(main, "_review_with_gemini") as gemini:
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["reply"], "Original Ollama answer.")
        self.assertEqual(body["original_reply"], "Original Ollama answer.")
        self.assertEqual(body["verification_status"], "not_verified")
        self.assertIn("Not verified by Gemini", body["verification_feedback"])
        self.assertEqual(body["providers_used"], ["ollama"])
        gemini.assert_not_called()

    def test_gemini_failure_returns_ollama_answer_unverified(self) -> None:
        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_ollama",
            new=AsyncMock(return_value="Original Ollama answer."),
        ), patch.object(
            main,
            "_review_with_gemini",
            side_effect=main.ProviderError(
                "request failed",
                error_type="APIError",
                error_message="Mocked review failure.",
            ),
        ):
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["reply"], "Original Ollama answer.")
        self.assertEqual(body["verification_status"], "not_verified")
        self.assertIn("Not verified by Gemini", body["verification_feedback"])
        self.assertEqual(body["providers_used"], ["ollama"])

    def test_gemini_api_error_is_logged_safely_and_falls_back_to_ollama(self) -> None:
        api_key = "mocked-secret-key"
        fake_client = Mock()
        fake_client.models.generate_content.side_effect = main.genai_errors.APIError(
            401,
            {"status": "UNAUTHENTICATED", "message": f"Credential rejected: {api_key}"},
        )

        with patch.object(main, "GEMINI_API_KEY", api_key), patch.object(
            main,
            "_generate_with_ollama",
            new=AsyncMock(return_value="Original Ollama answer."),
        ), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ), self.assertLogs("knowflow.ai", level="WARNING") as captured:
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["reply"], "Original Ollama answer.")
        log_output = "\n".join(captured.output)
        self.assertIn("authentication error", log_output)
        self.assertIn("APIError", log_output)
        self.assertIn("Credential rejected", log_output)
        self.assertNotIn(api_key, log_output)
        fake_client.models.generate_content.assert_called_once()

    def test_temporary_gemini_error_retries_and_then_succeeds(self) -> None:
        fake_client = Mock()
        fake_client.models.generate_content.side_effect = [
            main.genai_errors.APIError(
                503,
                {"status": "UNAVAILABLE", "message": "This model is currently experiencing high demand."},
            ),
            SimpleNamespace(
                text=json.dumps(
                    {
                        "feedback": "Reviewed successfully.",
                        "corrected_answer": "Reviewed answer.",
                    }
                )
            ),
        ]

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ), patch.object(main.time, "sleep") as sleep:
            review = main._review_with_gemini("Question", "Ollama answer")

        self.assertEqual(review.corrected_answer, "Reviewed answer.")
        self.assertEqual(fake_client.models.generate_content.call_count, 2)
        sleep.assert_called_once_with(main.GEMINI_RETRY_BASE_DELAY_SECONDS)

    def test_exhausted_gemini_retries_fall_back_to_ollama(self) -> None:
        fake_client = Mock()
        temporary_error = main.genai_errors.APIError(
            503,
            {"status": "UNAVAILABLE", "message": "This model is currently experiencing high demand."},
        )
        fake_client.models.generate_content.side_effect = [
            temporary_error,
            temporary_error,
            temporary_error,
        ]

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "_generate_with_ollama",
            new=AsyncMock(return_value="Original Ollama answer."),
        ), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ), patch.object(main.time, "sleep") as sleep:
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["reply"], "Original Ollama answer.")
        self.assertEqual(body["original_reply"], "Original Ollama answer.")
        self.assertEqual(body["verification_status"], "not_verified")
        self.assertEqual(body["providers_used"], ["ollama"])
        self.assertEqual(fake_client.models.generate_content.call_count, 3)
        self.assertEqual(
            [call.args[0] for call in sleep.call_args_list],
            [
                main.GEMINI_RETRY_BASE_DELAY_SECONDS,
                main.GEMINI_RETRY_BASE_DELAY_SECONDS * 2,
            ],
        )

    def test_gemini_error_categories_are_distinguished(self) -> None:
        cases = (
            (main.genai_errors.APIError(401, {"status": "UNAUTHENTICATED"}), "authentication error"),
            (main.genai_errors.APIError(400, {"message": "API key not valid"}), "authentication error"),
            (main.genai_errors.APIError(429, {"message": "Invalid API key"}), "authentication error"),
            (main.genai_errors.APIError(403, {"status": "PERMISSION_DENIED"}), "permission error"),
            (main.genai_errors.APIError(404, {"status": "NOT_FOUND"}), "invalid model"),
            (main.genai_errors.APIError(429, {"status": "RESOURCE_EXHAUSTED"}), "quota exceeded"),
            (httpx.ConnectError("connection refused"), "network error"),
            (httpx.TimeoutException("request timed out"), "timed out"),
        )

        for error, expected_reason in cases:
            with self.subTest(reason=expected_reason):
                self.assertEqual(main._classify_gemini_error(error), expected_reason)
                if expected_reason in {
                    "authentication error",
                    "permission error",
                    "invalid model",
                }:
                    self.assertFalse(main._is_retryable_gemini_error(error))

    def test_ollama_failure_does_not_use_gemini_as_generator(self) -> None:
        with patch.object(
            main,
            "_generate_with_ollama",
            new=AsyncMock(side_effect=main.ProviderError("request timed out")),
        ), patch.object(main, "_review_with_gemini") as gemini:
            response = self.client.post("/chat", json={"message": "Question"})

        self.assertEqual(response.status_code, 503)
        self.assertIn("Ollama", response.json()["detail"])
        gemini.assert_not_called()

    def test_gemini_sdk_receives_question_and_ollama_answer(self) -> None:
        fake_client = Mock()
        fake_client.models.generate_content.return_value = SimpleNamespace(
            text=json.dumps(
                {
                    "feedback": "The answer is accurate.",
                    "corrected_answer": "Reviewed answer.",
                }
            )
        )

        with patch.object(main, "GEMINI_API_KEY", "test-key"), patch.object(
            main,
            "GEMINI_MODEL",
            "gemini-3.8-flash",
        ), patch.object(
            main.genai,
            "Client",
            return_value=fake_client,
        ) as create_client:
            review = main._review_with_gemini(
                "Original question",
                "Ollama draft",
            )

        self.assertEqual(review.feedback, "The answer is accurate.")
        self.assertEqual(review.corrected_answer, "Reviewed answer.")
        self.assertEqual(create_client.call_args.kwargs["api_key"], "test-key")
        options = create_client.call_args.kwargs["http_options"]
        self.assertEqual(options.timeout, int(main.GEMINI_TIMEOUT_SECONDS * 1000))
        request = fake_client.models.generate_content.call_args.kwargs
        self.assertEqual(request["model"], "gemini-3.8-flash")
        self.assertEqual(request["config"].response_mime_type, "application/json")
        self.assertIn("Original question", request["contents"])
        self.assertIn("Ollama draft", request["contents"])
        fake_client.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
